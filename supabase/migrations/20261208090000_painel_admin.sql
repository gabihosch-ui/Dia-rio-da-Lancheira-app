-- =============================================================================
-- Migração 4 — Painel administrativo: configurações do app, equipe,
-- notificações da equipe, auditoria legível e resumo.
--
-- Depende das migrações 1 (identidade) e 3 (receitas: exigir_admin etc.).
--
-- Regras centrais:
--   * Configurações: o app só LÊ as chaves marcadas como públicas. Ninguém
--     escreve direto na tabela; só admin, por função que valida o tipo de cada
--     chave e registra auditoria. Chaves novas só entram por migração.
--   * Equipe: só admin concede ou remove papéis. Ninguém remove o próprio papel
--     de admin, e o último admin não pode ser removido (evita ficar sem acesso).
--   * Notificações: só admin envia; ficam em public.notificacoes (a pessoa lê as
--     próprias) e cada envio é registrado em envios_notificacao + auditoria.
--   * E-mails só aparecem para admin, dentro das funções abaixo; nunca na
--     auditoria.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Configurações do app
-- -----------------------------------------------------------------------------
create type public.tipo_configuracao as enum ('texto', 'texto_longo', 'booleano', 'email', 'url');

create table public.configuracoes_app (
  chave          text primary key check (chave ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$' and char_length(chave) <= 80),
  grupo          text not null check (char_length(grupo) between 1 and 40),
  rotulo         text not null check (char_length(rotulo) between 1 and 80),
  ajuda          text not null default '' check (char_length(ajuda) <= 300),
  tipo           public.tipo_configuracao not null,
  valor          jsonb not null,
  publica        boolean not null default true,
  ordem          int not null default 0,
  atualizado_por uuid references auth.users (id) on delete set null,
  atualizado_em  timestamptz not null default now(),
  check (
    (tipo = 'booleano' and jsonb_typeof(valor) = 'boolean')
    or (tipo <> 'booleano' and jsonb_typeof(valor) = 'string')
  )
);
comment on table public.configuracoes_app is
  'Textos, avisos e chaves liga/desliga do app. Leitura pública das chaves "publica"; escrita só via admin_salvar_configuracao.';

insert into public.configuracoes_app (chave, grupo, rotulo, ajuda, tipo, valor, ordem) values
  ('aviso.ativo', 'Aviso no app', 'Mostrar aviso na tela inicial',
   'Exibe uma faixa de aviso para todas as pessoas na tela inicial.', 'booleano', 'false', 10),
  ('aviso.mensagem', 'Aviso no app', 'Mensagem do aviso',
   'Até 200 caracteres. Ex.: novidades da semana, manutenção programada.', 'texto', '""', 11),
  ('inicio.subtitulo', 'Tela inicial', 'Frase abaixo da saudação',
   'Aparece logo abaixo do "Bom dia, Fulana!". Deixe vazio para não mostrar.', 'texto', '"O que vai na lancheira hoje?"', 20),
  ('recursos.comunidade', 'Recursos', 'Comunidade ligada',
   'Desligado, a aba Comunidade some do app.', 'booleano', 'true', 30),
  ('recursos.planejador', 'Recursos', 'Planejador ligado',
   'Desligado, a aba Planejador some do app.', 'booleano', 'true', 31),
  ('recursos.videos', 'Recursos', 'Vídeos das receitas ligados',
   'Desligado, o player de vídeo não aparece nas receitas.', 'booleano', 'true', 32),
  ('contato.email_suporte', 'Contato', 'E-mail de suporte',
   'Mostrado no perfil, em "Fale com a gente".', 'email', '""', 40),
  ('contato.instagram_url', 'Contato', 'Link do Instagram',
   'Endereço completo, começando com https://', 'url', '""', 41),
  ('legal.termos_url', 'Documentos', 'Link dos Termos de Uso',
   'Endereço completo, começando com https://', 'url', '""', 50),
  ('legal.privacidade_url', 'Documentos', 'Link da Política de Privacidade',
   'Endereço completo, começando com https://', 'url', '""', 51);

alter table public.configuracoes_app enable row level security;
revoke all on public.configuracoes_app from anon, authenticated;
grant select (chave, valor) on public.configuracoes_app to anon, authenticated;
create policy "configurações: leitura das públicas" on public.configuracoes_app
  for select to anon, authenticated using (publica);

create or replace function public.admin_listar_configuracoes()
returns table (chave text, grupo text, rotulo text, ajuda text, tipo public.tipo_configuracao, valor jsonb,
               publica boolean, ordem int, atualizado_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_admin();
  return query
    select c.chave, c.grupo, c.rotulo, c.ajuda, c.tipo, c.valor, c.publica, c.ordem, c.atualizado_em
    from public.configuracoes_app c
    order by c.ordem, c.chave;
end;
$$;

create or replace function public.admin_salvar_configuracao(p_chave text, p_valor jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo public.tipo_configuracao;
  v_texto text;
  v_limite int;
begin
  perform private.exigir_admin();
  select tipo into v_tipo from public.configuracoes_app where chave = p_chave;
  if v_tipo is null then
    raise exception 'configuracao_nao_encontrada' using errcode = 'P0002';
  end if;

  if v_tipo = 'booleano' then
    if p_valor is null or jsonb_typeof(p_valor) <> 'boolean' then
      raise exception 'dados_invalidos: valor deve ser verdadeiro ou falso' using errcode = '22023';
    end if;
  else
    if p_valor is null or jsonb_typeof(p_valor) <> 'string' then
      raise exception 'dados_invalidos: valor deve ser texto' using errcode = '22023';
    end if;
    v_texto := btrim(p_valor #>> '{}');
    v_limite := case v_tipo when 'texto_longo' then 1000 when 'texto' then 200 else 300 end;
    if char_length(v_texto) > v_limite then
      raise exception 'dados_invalidos: texto acima de % caracteres', v_limite using errcode = '22023';
    end if;
    if v_tipo = 'email' and v_texto <> '' and v_texto !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'dados_invalidos: e-mail inválido' using errcode = '22023';
    end if;
    if v_tipo = 'url' and v_texto <> '' and v_texto !~ '^https://[^\s]+$' then
      raise exception 'dados_invalidos: o link deve começar com https://' using errcode = '22023';
    end if;
    p_valor := to_jsonb(v_texto);
  end if;

  update public.configuracoes_app
     set valor = p_valor, atualizado_por = (select auth.uid()), atualizado_em = now()
   where chave = p_chave;
  perform private.registrar_auditoria('configuracao_alterada', 'configuracoes_app', p_chave,
    jsonb_build_object('valor', p_valor));
end;
$$;

-- -----------------------------------------------------------------------------
-- Equipe e papéis
-- -----------------------------------------------------------------------------
create or replace function public.admin_listar_equipe()
returns table (usuario_id uuid, email text, nome_publico text, papeis public.papel_app[], desde timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_admin();
  return query
    select p.usuario_id, u.email::text, pp.nome_publico,
           array_agg(p.papel order by p.papel), min(p.concedido_em)
    from public.usuario_papeis p
    join auth.users u on u.id = p.usuario_id
    left join public.perfis_publicos pp on pp.id = p.usuario_id
    group by p.usuario_id, u.email, pp.nome_publico
    order by min(p.concedido_em);
end;
$$;

create or replace function public.admin_definir_papel(p_email text, p_papel public.papel_app, p_ativo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid;
begin
  perform private.exigir_admin();
  if p_papel is null or p_ativo is null then
    raise exception 'dados_invalidos' using errcode = '22023';
  end if;
  select id into v_usuario from auth.users where lower(email) = lower(btrim(p_email));
  if v_usuario is null then
    raise exception 'usuario_nao_encontrado' using errcode = 'P0002';
  end if;

  if p_ativo then
    -- O gatilho grava concedido_por = quem está logado e registra a auditoria.
    insert into public.usuario_papeis (usuario_id, papel) values (v_usuario, p_papel)
    on conflict do nothing;
  else
    if p_papel = 'admin' then
      if v_usuario = (select auth.uid()) then
        raise exception 'operacao_bloqueada: você não pode remover o seu próprio papel de admin' using errcode = '42501';
      end if;
      if (select count(*) from public.usuario_papeis where papel = 'admin') <= 1 then
        raise exception 'operacao_bloqueada: o app precisa de pelo menos um admin' using errcode = '42501';
      end if;
    end if;
    delete from public.usuario_papeis where usuario_id = v_usuario and papel = p_papel;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Notificações enviadas pela equipe
-- -----------------------------------------------------------------------------
create table public.envios_notificacao (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null check (char_length(btrim(titulo)) between 3 and 120),
  corpo          text not null default '' check (char_length(corpo) <= 500),
  destino        text not null check (destino in ('todos', 'pessoa')),
  destinatarios  int not null default 0,
  enviado_por    uuid references auth.users (id) on delete set null,
  criado_em      timestamptz not null default now()
);
create index envios_notificacao_criado_em_idx on public.envios_notificacao (criado_em desc);
alter table public.envios_notificacao enable row level security;
revoke all on public.envios_notificacao from anon, authenticated;
-- Leitura somente pelas funções administrativas.

create or replace function public.admin_enviar_notificacao(p_titulo text, p_corpo text, p_email text default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_titulo text := btrim(coalesce(p_titulo, ''));
  v_corpo text := btrim(coalesce(p_corpo, ''));
  v_usuario uuid;
  v_envio uuid;
  v_total int;
begin
  perform private.exigir_admin();
  if char_length(v_titulo) not between 3 and 120 or char_length(v_corpo) > 500 then
    raise exception 'dados_invalidos: título de 3 a 120 caracteres e mensagem até 500' using errcode = '22023';
  end if;

  if nullif(btrim(p_email), '') is not null then
    select id into v_usuario from auth.users where lower(email) = lower(btrim(p_email));
    if v_usuario is null then
      raise exception 'usuario_nao_encontrado' using errcode = 'P0002';
    end if;
  end if;

  insert into public.envios_notificacao (titulo, corpo, destino, enviado_por)
  values (v_titulo, v_corpo, case when v_usuario is null then 'todos' else 'pessoa' end, (select auth.uid()))
  returning id into v_envio;

  insert into public.notificacoes (usuario_id, tipo, titulo, corpo, dados)
  select u.id, 'aviso_equipe', v_titulo, v_corpo, jsonb_build_object('envio_id', v_envio)
  from auth.users u
  where (v_usuario is null or u.id = v_usuario)
    and u.deleted_at is null;
  get diagnostics v_total = row_count;

  update public.envios_notificacao set destinatarios = v_total where id = v_envio;
  perform private.registrar_auditoria('notificacao_enviada', 'envios_notificacao', v_envio::text,
    jsonb_build_object('destino', case when v_usuario is null then 'todos' else 'pessoa' end, 'destinatarios', v_total));
  return v_total;
end;
$$;

create or replace function public.admin_listar_envios()
returns table (id uuid, titulo text, corpo text, destino text, destinatarios int, enviado_por text, criado_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_admin();
  return query
    select e.id, e.titulo, e.corpo, e.destino, e.destinatarios, u.email::text, e.criado_em
    from public.envios_notificacao e
    left join auth.users u on u.id = e.enviado_por
    order by e.criado_em desc
    limit 100;
end;
$$;

-- -----------------------------------------------------------------------------
-- Auditoria legível (com e-mail de quem fez, só para admin)
-- -----------------------------------------------------------------------------
create or replace function public.admin_listar_auditoria(p_limite int default 50, p_antes_id bigint default null)
returns table (id bigint, ator_email text, acao text, entidade text, entidade_id text, detalhes jsonb,
               criado_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_admin();
  return query
    select a.id, u.email::text, a.acao, a.entidade, a.entidade_id, a.detalhes, a.criado_em
    from public.auditoria a
    left join auth.users u on u.id = a.ator_id
    where p_antes_id is null or a.id < p_antes_id
    order by a.id desc
    limit least(greatest(coalesce(p_limite, 50), 1), 200);
end;
$$;

-- -----------------------------------------------------------------------------
-- Resumo da tela Início do painel
-- Editores veem os números de conteúdo; admins veem também os de pessoas.
-- -----------------------------------------------------------------------------
create or replace function public.admin_resumo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform private.exigir_editor();
  v := jsonb_build_object(
    'receitas', jsonb_build_object(
      'publicadas', (select count(*) from public.receitas where status = 'publicada'),
      'rascunhos', (select count(*) from public.receitas where status = 'rascunho'),
      'despublicadas', (select count(*) from public.receitas where status = 'despublicada'),
      'sem_foto', (select count(*) from public.receitas where status = 'publicada' and capa_path is null)
    ),
    'categorias_ativas', (select count(*) from public.categorias_receita where ativa),
    'favoritos', (select count(*) from public.receitas_favoritas)
  );
  if private.tem_papel('admin') then
    v := v || jsonb_build_object(
      'pessoas', jsonb_build_object(
        'total', (select count(*) from auth.users where deleted_at is null),
        'novas_7_dias', (select count(*) from auth.users where deleted_at is null and created_at > now() - interval '7 days'),
        'equipe', (select count(distinct usuario_id) from public.usuario_papeis),
        'acessos_teste_ativos', (select count(*) from public.direitos_acesso
                                 where revogado_em is null and now() >= valido_de and now() < valido_ate)
      )
    );
  end if;
  return v;
end;
$$;

-- Execução: apenas usuários logados (o papel é verificado dentro de cada função).
revoke all on function public.admin_listar_configuracoes() from public, anon;
revoke all on function public.admin_salvar_configuracao(text, jsonb) from public, anon;
revoke all on function public.admin_listar_equipe() from public, anon;
revoke all on function public.admin_definir_papel(text, public.papel_app, boolean) from public, anon;
revoke all on function public.admin_enviar_notificacao(text, text, text) from public, anon;
revoke all on function public.admin_listar_envios() from public, anon;
revoke all on function public.admin_listar_auditoria(int, bigint) from public, anon;
revoke all on function public.admin_resumo() from public, anon;
grant execute on function public.admin_listar_configuracoes() to authenticated;
grant execute on function public.admin_salvar_configuracao(text, jsonb) to authenticated;
grant execute on function public.admin_listar_equipe() to authenticated;
grant execute on function public.admin_definir_papel(text, public.papel_app, boolean) to authenticated;
grant execute on function public.admin_enviar_notificacao(text, text, text) to authenticated;
grant execute on function public.admin_listar_envios() to authenticated;
grant execute on function public.admin_listar_auditoria(int, bigint) to authenticated;
grant execute on function public.admin_resumo() to authenticated;
