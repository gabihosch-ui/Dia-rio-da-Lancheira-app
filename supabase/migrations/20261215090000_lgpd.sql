-- =============================================================================
-- Migração 10 — LGPD e segurança antes da publicação (não destrutiva)
--
-- 1. Versão dos termos aceita (prova do aceite) e função aceitar_termos().
-- 2. exportar_meus_dados(): cópia dos dados da própria pessoa (LGPD art. 18, II e V).
-- 3. Prazos de guarda: private.limpar_registros_antigos() + agendamento diário
--    (pg_cron, só se a extensão existir no servidor).
-- 4. Verificação em duas etapas (MFA) da equipe: chave "seguranca.mfa_equipe".
--    Ligada, papéis de equipe só valem com sessão aal2 (código do aplicativo autenticador).
--
-- Nada é apagado por esta migração. A limpeza só remove registros de controle
-- antigos quando a rotina rodar (prazos em docs/LGPD.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Aceite dos termos com versão
-- -----------------------------------------------------------------------------
alter table public.perfis_privados
  add column if not exists versao_termos text
  check (versao_termos is null or versao_termos ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
comment on column public.perfis_privados.versao_termos is
  'Versão (data) dos Termos de uso e da Política de privacidade aceita pela pessoa. Gravada só por aceitar_termos().';

create or replace function public.aceitar_termos(p_versao text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_em  timestamptz := now();
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using errcode = '42501';
  end if;
  if p_versao is null or p_versao !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'dados_invalidos: versão dos termos' using errcode = '22023';
  end if;
  update public.perfis_privados
     set aceitou_termos_em = v_em, versao_termos = p_versao
   where id = v_uid;
  perform private.registrar_auditoria('termos_aceitos', 'perfis_privados', v_uid::text,
    jsonb_build_object('versao', p_versao));
  return v_em;
end;
$$;
revoke all on function public.aceitar_termos(text) from public, anon;
grant execute on function public.aceitar_termos(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Exportação dos dados da própria pessoa
-- Identidade sempre por auth.uid(); nenhum parâmetro de usuário.
-- Não inclui dados de outras pessoas (ex.: quem denunciou a pessoa, quem a bloqueou)
-- nem colunas internas de moderação.
-- -----------------------------------------------------------------------------
create or replace function public.exportar_meus_dados()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'gerado_em', now(),
    'aviso', 'Cópia dos seus dados no Diário da Lancheira (LGPD, art. 18). Guarde este arquivo em local seguro.',
    'conta', (
      select jsonb_build_object('id', u.id, 'email', u.email, 'criada_em', u.created_at)
      from auth.users u where u.id = v_uid
    ),
    'perfil_privado', (
      select jsonb_build_object('nome_completo', p.nome_completo, 'preferencias', p.preferencias,
        'aceitou_termos_em', p.aceitou_termos_em, 'versao_termos', p.versao_termos, 'criado_em', p.criado_em)
      from public.perfis_privados p where p.id = v_uid
    ),
    'perfil_publico', (
      select jsonb_build_object('nome_publico', p.nome_publico, 'foto_perfil', p.avatar_path,
        'suspenso_ate', p.suspenso_ate, 'criado_em', p.criado_em)
      from public.perfis_publicos p where p.id = v_uid
    ),
    'papeis', coalesce((select jsonb_agg(p.papel order by p.papel) from public.usuario_papeis p where p.usuario_id = v_uid), '[]'),
    'assinatura', (
      select jsonb_build_object('status', a.status, 'loja', a.loja, 'produto', a.produto_id,
        'acesso_ate', a.acesso_ate, 'renovacao_automatica', a.renovacao_automatica,
        'cancelada_em', a.cancelada_em, 'reembolsada_em', a.reembolsada_em, 'primeira_compra_em', a.primeira_compra_em)
      from public.assinaturas a where a.usuario_id = v_uid
    ),
    'acessos', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', d.tipo, 'valido_de', d.valido_de, 'valido_ate', d.valido_ate,
        'revogado_em', d.revogado_em) order by d.criado_em)
      from public.direitos_acesso d where d.usuario_id = v_uid), '[]'),
    'receitas_favoritas', coalesce((
      select jsonb_agg(jsonb_build_object('receita', r.titulo, 'desde', f.criado_em) order by f.criado_em)
      from public.receitas_favoritas f join public.receitas r on r.id = f.receita_id
      where f.usuario_id = v_uid), '[]'),
    'planejamentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'titulo', pl.titulo, 'semana_inicio', pl.semana_inicio, 'status', pl.status, 'criado_em', pl.criado_em,
        'receitas', coalesce((select jsonb_agg(r.titulo order by pr.ordem)
                              from public.planejamento_receitas pr join public.receitas r on r.id = pr.receita_id
                              where pr.planejamento_id = pl.id), '[]'),
        'itens_por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', di.dia, 'tipo', di.tipo,
                                     'item', coalesce(r.titulo, ia.nome, di.texto)) order by di.dia, di.ordem)
                                   from public.planejamento_dia_itens di
                                   left join public.receitas r on r.id = di.receita_id
                                   left join public.itens_acompanhamento ia on ia.id = di.item_id
                                   where di.planejamento_id = pl.id), '[]'),
        'tenho_em_casa', coalesce((select jsonb_agg(pd.ingrediente_chave)
                                   from public.planejamento_despensa pd where pd.planejamento_id = pl.id), '[]')
      ) order by pl.criado_em)
      from public.planejamentos pl where pl.usuario_id = v_uid), '[]'),
    'publicacoes', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', pb.tipo, 'texto', pb.texto, 'situacao', pb.moderacao,
        'criada_em', pb.criado_em, 'editada_em', pb.editado_em,
        'fotos', coalesce((select jsonb_agg(f.path order by f.posicao) from public.publicacao_fotos f
                           where f.publicacao_id = pb.id), '[]')) order by pb.criado_em)
      from public.publicacoes pb where pb.autor_id = v_uid), '[]'),
    'comentarios', coalesce((
      select jsonb_agg(jsonb_build_object('texto', c.texto, 'situacao', c.moderacao, 'criado_em', c.criado_em)
        order by c.criado_em)
      from public.comentarios c where c.autor_id = v_uid), '[]'),
    'curtidas', (select count(*) from public.curtidas c where c.usuario_id = v_uid),
    'denuncias_feitas', coalesce((
      select jsonb_agg(jsonb_build_object('alvo', d.alvo_tipo, 'motivo', d.motivo, 'detalhes', d.detalhes,
        'situacao', d.status, 'criada_em', d.criado_em) order by d.criado_em)
      from public.denuncias d where d.denunciante_id = v_uid), '[]'),
    'pessoas_bloqueadas', coalesce((
      select jsonb_agg(jsonb_build_object('nome_publico', pp.nome_publico, 'desde', b.criado_em) order by b.criado_em)
      from public.bloqueios b join public.perfis_publicos pp on pp.id = b.bloqueado_id
      where b.bloqueador_id = v_uid), '[]'),
    'notificacoes', coalesce((
      select jsonb_agg(jsonb_build_object('titulo', n.titulo, 'texto', n.corpo, 'lida_em', n.lida_em,
        'criada_em', n.criado_em) order by n.criado_em)
      from public.notificacoes n where n.usuario_id = v_uid), '[]'),
    'aparelhos_com_avisos', coalesce((
      select jsonb_agg(jsonb_build_object('plataforma', d.plataforma, 'desde', d.criado_em) order by d.criado_em)
      from public.dispositivos_push d where d.usuario_id = v_uid), '[]')
  );
end;
$$;
revoke all on function public.exportar_meus_dados() from public, anon;
grant execute on function public.exportar_meus_dados() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Prazos de guarda (proposta; confirmar com o jurídico — docs/LGPD.md)
--    registro_tokens_video  30 dias  (só serve para limitar pedidos de vídeo)
--    notificacoes           1 ano    (avisos dentro do app)
--    eventos_pagamento      5 anos   (comprovação de cobranças e reembolsos)
--    auditoria              5 anos   (segurança e prestação de contas)
-- -----------------------------------------------------------------------------
create or replace function private.limpar_registros_antigos()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tokens int; v_notif int; v_pag int; v_aud int;
begin
  delete from public.registro_tokens_video where criado_em < now() - interval '30 days';
  get diagnostics v_tokens = row_count;
  delete from public.notificacoes where criado_em < now() - interval '1 year';
  get diagnostics v_notif = row_count;
  delete from public.eventos_pagamento where recebido_em < now() - interval '5 years';
  get diagnostics v_pag = row_count;
  delete from public.auditoria where criado_em < now() - interval '5 years';
  get diagnostics v_aud = row_count;

  insert into public.auditoria (ator_id, acao, entidade, entidade_id, detalhes)
  values (null, 'limpeza_retencao', 'sistema', null, jsonb_build_object(
    'registro_tokens_video', v_tokens, 'notificacoes', v_notif, 'eventos_pagamento', v_pag, 'auditoria', v_aud));

  return jsonb_build_object('registro_tokens_video', v_tokens, 'notificacoes', v_notif,
    'eventos_pagamento', v_pag, 'auditoria', v_aud);
end;
$$;
revoke all on function private.limpar_registros_antigos() from public, anon, authenticated;

-- Agenda a limpeza diária (03:30 UTC) quando o pg_cron estiver disponível (Supabase tem).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('lgpd-limpeza-diaria', '30 3 * * *', 'select private.limpar_registros_antigos()');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. MFA obrigatória para a equipe (desligada até a responsável ativar no painel)
-- -----------------------------------------------------------------------------
insert into public.configuracoes_app (chave, grupo, rotulo, ajuda, tipo, valor, publica, ordem) values
  ('seguranca.mfa_equipe', 'Segurança', 'Exigir verificação em duas etapas da equipe',
   'Ligado, admins, editores e moderadores só usam o painel depois de digitar o código do aplicativo autenticador. Cadastre o seu em "Minha segurança" antes de ligar.',
   'booleano', 'false', false, 60)
on conflict (chave) do nothing;

-- Nível da sessão atual: 'aal2' quando a pessoa confirmou o código do autenticador.
create or replace function private.sessao_aal()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1');
$$;
revoke all on function private.sessao_aal() from public, anon;
grant execute on function private.sessao_aal() to authenticated;

create or replace function private.mfa_exigida_equipe()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select valor = 'true'::jsonb from public.configuracoes_app where chave = 'seguranca.mfa_equipe'), false);
$$;
revoke all on function private.mfa_exigida_equipe() from public, anon;
grant execute on function private.mfa_exigida_equipe() to authenticated;

-- Para o painel saber se deve pedir o cadastro do autenticador.
create or replace function public.mfa_exigida_equipe()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.mfa_exigida_equipe();
$$;
revoke all on function public.mfa_exigida_equipe() from public, anon;
grant execute on function public.mfa_exigida_equipe() to authenticated;

-- Ponto único de verificação de papéis (RLS, exigir_admin, exigir_editor, moderação).
-- Com a MFA exigida, o papel só vale em sessão aal2.
create or replace function private.tem_papel(p public.papel_app)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.usuario_papeis
    where usuario_id = (select auth.uid()) and papel = p
  )
  and (not private.mfa_exigida_equipe() or private.sessao_aal() = 'aal2');
$$;

-- Só quem está em sessão aal2 pode LIGAR a exigência (evita trancar o painel sem querer).
create or replace function private.proteger_config_mfa()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.chave = 'seguranca.mfa_equipe' and new.valor = 'true'::jsonb
     and old.valor is distinct from new.valor
     and (select auth.uid()) is not null           -- SQL Editor / servidor: liberado
     and private.sessao_aal() <> 'aal2' then
    raise exception 'mfa_necessaria: cadastre e confirme seu autenticador antes de ligar' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists configuracoes_app_mfa on public.configuracoes_app;
create trigger configuracoes_app_mfa before update on public.configuracoes_app
  for each row execute function private.proteger_config_mfa();
