-- =============================================================================
-- Migração 8 — Assinatura do Clube (R$ 24,90/mês) via RevenueCat
-- NÃO destrutiva: só cria tipos, tabelas, índice e funções novas.
--
-- Fluxo:
--  * O app compra pela App Store / Google Play usando o SDK da RevenueCat,
--    identificando a pessoa pelo id do Supabase (auth.users.id).
--  * A RevenueCat avisa o servidor (Edge Function `revenuecat-webhook`) e o app
--    pede uma sincronização logo após comprar/restaurar (`assinatura-sincronizar`).
--  * Em ambos os casos o SERVIDOR consulta a RevenueCat (chave secreta) e grava
--    aqui o estado oficial. O app nunca decide sozinho se a pessoa assina.
--  * O direito ao conteúdo continua sendo `direitos_acesso` (tipo 'assinatura'),
--    então toda a RLS do Clube (receitas, vídeos, comunidade) já funciona.
-- =============================================================================

create type public.status_assinatura as enum ('ativa', 'em_recuperacao', 'cancelada_ate_fim', 'expirada');
create type public.loja_assinatura as enum ('apple', 'google', 'teste', 'outra');

-- Estado atual da assinatura (uma linha por pessoa; plano único).
create table public.assinaturas (
  usuario_id            uuid primary key references auth.users (id) on delete cascade,
  status                public.status_assinatura not null,
  loja                  public.loja_assinatura not null,
  produto_id            text not null check (char_length(produto_id) between 1 and 200),
  sandbox               boolean not null default false,
  periodo_inicio        timestamptz,
  expira_em             timestamptz,
  carencia_ate          timestamptz,
  acesso_ate            timestamptz not null,
  renovacao_automatica  boolean not null default false,
  problema_pagamento_em timestamptz,
  cancelada_em          timestamptz,
  reembolsada_em        timestamptz,
  gerenciar_url         text check (gerenciar_url is null or (gerenciar_url ~ '^https://' and char_length(gerenciar_url) <= 500)),
  primeira_compra_em    timestamptz,
  sincronizado_em       timestamptz not null default now(),
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);
create index assinaturas_status_idx on public.assinaturas (status, acesso_ate desc);

-- Avisos recebidos da RevenueCat (idempotência e diagnóstico).
-- Guarda só o necessário: sem preço, país ou atributos da pessoa.
create table public.eventos_pagamento (
  id           uuid primary key default gen_random_uuid(),
  provedor     text not null default 'revenuecat' check (provedor in ('revenuecat')),
  evento_id    text not null check (char_length(evento_id) between 1 and 200),
  tipo         text not null check (char_length(tipo) between 1 and 60),
  usuario_id   uuid references auth.users (id) on delete set null,
  produto_id   text check (produto_id is null or char_length(produto_id) <= 200),
  sandbox      boolean,
  ocorrido_em  timestamptz,
  recebido_em  timestamptz not null default now(),
  processado_em timestamptz,
  resultado    text check (resultado is null or resultado in ('sincronizado', 'ignorado', 'erro')),
  detalhe      text check (detalhe is null or char_length(detalhe) <= 500),
  unique (provedor, evento_id)
);
create index eventos_pagamento_recebido_idx on public.eventos_pagamento (recebido_em desc);
create index eventos_pagamento_usuario_idx on public.eventos_pagamento (usuario_id);

-- No máximo um direito do tipo 'assinatura' por pessoa (o servidor o mantém em dia).
-- Até aqui nada gravava esse tipo, então não há linhas que conflitem.
create unique index direitos_acesso_assinatura_unica
  on public.direitos_acesso (usuario_id) where tipo = 'assinatura';

create trigger assinaturas_atualizado_em before update on public.assinaturas
  for each row execute function private.definir_atualizado_em();

-- -----------------------------------------------------------------------------
-- RLS: a pessoa lê só a própria assinatura; admin lê tudo. Ninguém escreve pelo app.
-- -----------------------------------------------------------------------------
alter table public.assinaturas       enable row level security;
alter table public.eventos_pagamento enable row level security;

revoke all on public.assinaturas, public.eventos_pagamento from anon;
revoke insert, update, delete, truncate on public.assinaturas, public.eventos_pagamento from authenticated;

create policy "assinaturas: ver a própria ou admin" on public.assinaturas
  for select to authenticated
  using (usuario_id = (select auth.uid()) or private.tem_papel('admin'));

create policy "eventos de pagamento: só admin" on public.eventos_pagamento
  for select to authenticated
  using (private.tem_papel('admin'));

-- -----------------------------------------------------------------------------
-- Gravação do estado (somente o servidor, com a chave service_role)
-- p_dados = null  -> a pessoa não tem mais o direito 'clube' na RevenueCat
-- p_dados = json  -> estado calculado pela Edge Function a partir da RevenueCat
-- Retorna o status gravado ('nenhuma' se a pessoa nunca assinou).
-- -----------------------------------------------------------------------------
create or replace function public.servico_sincronizar_assinatura(p_usuario uuid, p_dados jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes   public.assinaturas;
  v_status  public.status_assinatura;
  v_acesso  timestamptz;
  v_inicio  timestamptz;
  v_loja    public.loja_assinatura;
begin
  if p_usuario is null or not exists (select 1 from auth.users where id = p_usuario) then
    return 'usuario_inexistente';
  end if;

  select * into v_antes from public.assinaturas where usuario_id = p_usuario for update;

  -- Sem direito na RevenueCat (expirou há tempo, reembolso total, transferência).
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    if v_antes.usuario_id is null then
      return 'nenhuma';
    end if;
    update public.assinaturas
       set status = 'expirada', acesso_ate = least(acesso_ate, now()), renovacao_automatica = false,
           sincronizado_em = now()
     where usuario_id = p_usuario;
    update public.direitos_acesso
       set valido_de = least(valido_de, now() - interval '1 second'), valido_ate = least(valido_ate, now())
     where usuario_id = p_usuario and tipo = 'assinatura';
    v_status := 'expirada';
  else
    v_status := (p_dados->>'status')::public.status_assinatura;
    v_loja   := coalesce(p_dados->>'loja', 'outra')::public.loja_assinatura;
    v_acesso := (p_dados->>'acesso_ate')::timestamptz;
    if v_acesso is null or nullif(p_dados->>'produto_id', '') is null then
      raise exception 'dados_invalidos' using errcode = '22023';
    end if;

    insert into public.assinaturas as a (
      usuario_id, status, loja, produto_id, sandbox, periodo_inicio, expira_em, carencia_ate, acesso_ate,
      renovacao_automatica, problema_pagamento_em, cancelada_em, reembolsada_em, gerenciar_url,
      primeira_compra_em, sincronizado_em)
    values (
      p_usuario, v_status, v_loja, left(p_dados->>'produto_id', 200), coalesce((p_dados->>'sandbox')::boolean, false),
      (p_dados->>'periodo_inicio')::timestamptz, (p_dados->>'expira_em')::timestamptz,
      (p_dados->>'carencia_ate')::timestamptz, v_acesso,
      coalesce((p_dados->>'renovacao_automatica')::boolean, false),
      (p_dados->>'problema_pagamento_em')::timestamptz, (p_dados->>'cancelada_em')::timestamptz,
      (p_dados->>'reembolsada_em')::timestamptz,
      case when p_dados->>'gerenciar_url' ~ '^https://' then left(p_dados->>'gerenciar_url', 500) end,
      (p_dados->>'primeira_compra_em')::timestamptz, now())
    on conflict (usuario_id) do update set
      status = excluded.status, loja = excluded.loja, produto_id = excluded.produto_id, sandbox = excluded.sandbox,
      periodo_inicio = excluded.periodo_inicio, expira_em = excluded.expira_em, carencia_ate = excluded.carencia_ate,
      acesso_ate = excluded.acesso_ate, renovacao_automatica = excluded.renovacao_automatica,
      problema_pagamento_em = excluded.problema_pagamento_em, cancelada_em = excluded.cancelada_em,
      reembolsada_em = excluded.reembolsada_em, gerenciar_url = excluded.gerenciar_url,
      primeira_compra_em = coalesce(a.primeira_compra_em, excluded.primeira_compra_em),
      sincronizado_em = now();

    -- Direito ao conteúdo do Clube: vale até o fim do período (ou da carência).
    v_inicio := least(coalesce((p_dados->>'periodo_inicio')::timestamptz, v_acesso - interval '31 days'),
                      v_acesso - interval '1 second');
    insert into public.direitos_acesso (usuario_id, tipo, valido_de, valido_ate, motivo)
    values (p_usuario, 'assinatura', v_inicio, v_acesso, 'Assinatura do Clube (' || v_loja::text || ')')
    on conflict (usuario_id) where tipo = 'assinatura' do update set
      valido_de = excluded.valido_de, valido_ate = excluded.valido_ate, motivo = excluded.motivo,
      revogado_em = null;
  end if;

  -- Só registra e avisa quando o status MUDA.
  if v_antes.usuario_id is null or v_antes.status is distinct from v_status then
    perform private.registrar_auditoria('assinatura_' || v_status::text, 'assinaturas', p_usuario::text,
      jsonb_build_object('antes', v_antes.status, 'depois', v_status));

    if v_status = 'ativa' and (v_antes.usuario_id is null or v_antes.status = 'expirada') then
      insert into public.notificacoes (usuario_id, tipo, titulo, corpo, dados)
      values (p_usuario, 'assinatura_ativa', 'Bem-vinda ao Clube!',
              'Sua assinatura está ativa. Aproveite todas as receitas e a comunidade.', '{"tela":"assinatura"}');
    elsif v_status = 'em_recuperacao' then
      insert into public.notificacoes (usuario_id, tipo, titulo, corpo, dados)
      values (p_usuario, 'assinatura_pagamento', 'Problema no pagamento da assinatura',
              'A loja não conseguiu renovar sua assinatura. Atualize a forma de pagamento para não perder o acesso.',
              '{"tela":"assinatura"}');
    elsif v_status = 'expirada' and v_antes.usuario_id is not null then
      insert into public.notificacoes (usuario_id, tipo, titulo, corpo, dados)
      values (p_usuario, 'assinatura_expirada', 'Sua assinatura terminou',
              'Assine novamente quando quiser para voltar a ver as receitas exclusivas.', '{"tela":"assinatura"}');
    end if;
  end if;

  return v_status::text;
end;
$$;
revoke all on function public.servico_sincronizar_assinatura(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.servico_sincronizar_assinatura(uuid, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- Painel administrativo (somente admin)
-- -----------------------------------------------------------------------------
create or replace function public.admin_resumo_assinaturas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform private.exigir_admin();
  select jsonb_build_object(
    'ativas',            count(*) filter (where not sandbox and status = 'ativa'),
    'em_recuperacao',    count(*) filter (where not sandbox and status = 'em_recuperacao'),
    'cancelada_ate_fim', count(*) filter (where not sandbox and status = 'cancelada_ate_fim'),
    'expiradas',         count(*) filter (where not sandbox and status = 'expirada'),
    'com_acesso',        count(*) filter (where not sandbox and status <> 'expirada' and acesso_ate > now()),
    'renovam',           count(*) filter (where not sandbox and renovacao_automatica and acesso_ate > now()),
    'teste_sandbox',     count(*) filter (where sandbox),
    'apple',             count(*) filter (where not sandbox and loja = 'apple' and acesso_ate > now()),
    'google',            count(*) filter (where not sandbox and loja = 'google' and acesso_ate > now()),
    'novas_30_dias',     count(*) filter (where not sandbox and primeira_compra_em > now() - interval '30 days'),
    'eventos_com_erro_7_dias', (select count(*) from public.eventos_pagamento e
                                where e.resultado = 'erro' and e.recebido_em > now() - interval '7 days'),
    'ultimo_evento_em',  (select max(e.recebido_em) from public.eventos_pagamento e)
  ) into v
  from public.assinaturas;
  return v;
end;
$$;

create or replace function public.admin_listar_assinaturas(
  p_status public.status_assinatura default null,
  p_busca text default null,
  p_incluir_teste boolean default true
)
returns table (usuario_id uuid, email text, nome_publico text, status public.status_assinatura,
               loja public.loja_assinatura, sandbox boolean, produto_id text, expira_em timestamptz,
               acesso_ate timestamptz, renovacao_automatica boolean, problema_pagamento_em timestamptz,
               primeira_compra_em timestamptz, sincronizado_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_admin();
  return query
    select a.usuario_id, u.email::text, p.nome_publico, a.status, a.loja, a.sandbox, a.produto_id, a.expira_em,
           a.acesso_ate, a.renovacao_automatica, a.problema_pagamento_em, a.primeira_compra_em, a.sincronizado_em
    from public.assinaturas a
    join auth.users u on u.id = a.usuario_id
    left join public.perfis_publicos p on p.id = a.usuario_id
    where (p_status is null or a.status = p_status)
      and (p_incluir_teste or not a.sandbox)
      and (nullif(btrim(p_busca), '') is null
           or u.email ilike '%' || btrim(p_busca) || '%'
           or p.nome_publico ilike '%' || btrim(p_busca) || '%')
    order by a.atualizado_em desc
    limit 300;
end;
$$;

create or replace function public.admin_listar_eventos_pagamento(p_limite int default 100)
returns table (id uuid, evento_id text, tipo text, email text, produto_id text, sandbox boolean,
               ocorrido_em timestamptz, recebido_em timestamptz, resultado text, detalhe text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_admin();
  return query
    select e.id, e.evento_id, e.tipo, u.email::text, e.produto_id, e.sandbox, e.ocorrido_em, e.recebido_em,
           e.resultado, e.detalhe
    from public.eventos_pagamento e
    left join auth.users u on u.id = e.usuario_id
    order by e.recebido_em desc
    limit least(greatest(coalesce(p_limite, 100), 1), 300);
end;
$$;

revoke all on function public.admin_resumo_assinaturas() from public, anon;
revoke all on function public.admin_listar_assinaturas(public.status_assinatura, text, boolean) from public, anon;
revoke all on function public.admin_listar_eventos_pagamento(int) from public, anon;
grant execute on function public.admin_resumo_assinaturas() to authenticated;
grant execute on function public.admin_listar_assinaturas(public.status_assinatura, text, boolean) to authenticated;
grant execute on function public.admin_listar_eventos_pagamento(int) to authenticated;
