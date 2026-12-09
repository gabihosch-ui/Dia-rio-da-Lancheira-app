-- =============================================================================
-- Migração 7 — Comunidade e moderação
--
-- Depende das migrações 1 (identidade), 3 (receitas: tem_acesso_clube,
-- exigir_admin) e 4 (painel). NÃO apaga nem altera dados existentes: só cria
-- tabelas, funções, policies e o bucket privado "comunidade".
--
-- Regras centrais:
--   * Ler o feed: qualquer pessoa logada (vitrine do Clube).
--   * Publicar, comentar e curtir: só quem tem acesso ao Clube (equipe ou
--     direito ativo) e não está suspenso. Decisão do Victor em 09/12/2026.
--   * Toda escrita passa por funções (security definer) que validam, aplicam
--     limites contra abuso e registram o necessário. Sem escrita direta.
--   * Bloqueio esconde conteúdo nos DOIS sentidos e impede interação.
--   * Conteúdo "em_revisao" (3 denúncias) ou "oculta" (moderação) só é visto
--     pelo autor e pela equipe de moderação.
--   * Fotos: enviadas só pela Edge Function "comunidade-foto" (valida tipo,
--     tamanho e conteúdo real, remove metadados, gera o nome). O bucket é
--     privado; a leitura é por URL assinada e segue a visibilidade da publicação.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.tipo_publicacao as enum ('relato', 'pergunta', 'dica', 'minha_receita');
create type public.moderacao_conteudo as enum ('visivel', 'em_revisao', 'oculta');
create type public.motivo_denuncia as enum ('spam', 'ofensivo', 'inadequado', 'perigoso', 'outro');
create type public.status_denuncia as enum ('aberta', 'procedente', 'improcedente');

-- -----------------------------------------------------------------------------
-- Limites contra abuso (ajustáveis por nova migração)
-- -----------------------------------------------------------------------------
create or replace function private.limite_comunidade(p_chave text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_chave
    when 'publicacoes_dia'      then 10
    when 'comentarios_10min'    then 20
    when 'comentarios_dia'      then 100
    when 'curtidas_hora'        then 300
    when 'denuncias_dia'        then 20
    when 'fotos_dia'            then 30
    when 'links_por_texto'      then 2
    when 'denuncias_para_revisao' then 3
    else 0
  end;
$$;

-- -----------------------------------------------------------------------------
-- Papéis e situação da pessoa
-- -----------------------------------------------------------------------------
create or replace function private.pode_moderar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.tem_papel('admin') or private.tem_papel('moderador');
$$;
revoke all on function private.pode_moderar() from public, anon;
grant execute on function private.pode_moderar() to authenticated;

create or replace function private.esta_suspenso(p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis_publicos
    where id = p_usuario and suspenso_ate is not null and suspenso_ate > now()
  );
$$;
revoke all on function private.esta_suspenso(uuid) from public, anon, authenticated;

-- Quem pode publicar, comentar, curtir e enviar fotos de publicação.
create or replace function private.pode_participar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and private.tem_acesso_clube()
    and not private.esta_suspenso((select auth.uid()));
$$;
revoke all on function private.pode_participar() from public, anon;
grant execute on function private.pode_participar() to authenticated;

create or replace function private.exigir_participacao()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  if private.esta_suspenso((select auth.uid())) then
    raise exception 'conta_suspensa' using errcode = '42501';
  end if;
  if not private.tem_acesso_clube() then
    raise exception 'requer_clube' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.exigir_moderador()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not private.pode_moderar() then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Bloqueios
-- -----------------------------------------------------------------------------
create table public.bloqueios (
  bloqueador_id uuid not null references auth.users (id) on delete cascade,
  bloqueado_id  uuid not null references auth.users (id) on delete cascade,
  criado_em     timestamptz not null default now(),
  primary key (bloqueador_id, bloqueado_id),
  check (bloqueador_id <> bloqueado_id)
);
create index bloqueios_bloqueado_idx on public.bloqueios (bloqueado_id);

-- true quando a pessoa logada e p_outro têm bloqueio em qualquer sentido.
create or replace function private.bloqueio_entre(p_outro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bloqueios b
    where (b.bloqueador_id = (select auth.uid()) and b.bloqueado_id = p_outro)
       or (b.bloqueador_id = p_outro and b.bloqueado_id = (select auth.uid()))
  );
$$;
revoke all on function private.bloqueio_entre(uuid) from public, anon;
grant execute on function private.bloqueio_entre(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Fotos enviadas (registro do servidor; o app nunca escreve aqui)
-- -----------------------------------------------------------------------------
create table public.envios_foto (
  path       text primary key check (char_length(path) <= 200),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  finalidade text not null check (finalidade in ('publicacao', 'avatar')),
  bytes      int not null check (bytes > 0),
  largura    int check (largura is null or largura between 1 and 10000),
  altura     int check (altura is null or altura between 1 and 10000),
  usado      boolean not null default false,
  criado_em  timestamptz not null default now(),
  check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png)$'),
  check (split_part(path, '/', 1) = usuario_id::text)
);
create index envios_foto_usuario_idx on public.envios_foto (usuario_id, criado_em desc);

-- -----------------------------------------------------------------------------
-- Publicações, fotos, comentários e curtidas
-- -----------------------------------------------------------------------------
create table public.publicacoes (
  id                uuid primary key default gen_random_uuid(),
  autor_id          uuid not null references auth.users (id) on delete cascade,
  tipo              public.tipo_publicacao not null,
  texto             text not null check (char_length(texto) between 1 and 2000),
  receita_id        uuid references public.receitas (id) on delete set null,
  moderacao         public.moderacao_conteudo not null default 'visivel',
  motivo_moderacao  text check (motivo_moderacao is null or char_length(motivo_moderacao) <= 300),
  moderado_por      uuid references auth.users (id) on delete set null,
  moderado_em       timestamptz,
  total_curtidas    int not null default 0 check (total_curtidas >= 0),
  total_comentarios int not null default 0 check (total_comentarios >= 0),
  editado_em        timestamptz,
  criado_em         timestamptz not null default now()
);
create index publicacoes_feed_idx on public.publicacoes (criado_em desc, id desc);
create index publicacoes_autor_idx on public.publicacoes (autor_id, criado_em desc);
create index publicacoes_moderacao_idx on public.publicacoes (moderacao) where moderacao <> 'visivel';

create table public.publicacao_fotos (
  publicacao_id uuid not null references public.publicacoes (id) on delete cascade,
  path          text not null unique references public.envios_foto (path) on delete cascade,
  posicao       smallint not null check (posicao between 0 and 2),
  largura       int,
  altura        int,
  primary key (publicacao_id, posicao)
);

create table public.comentarios (
  id               uuid primary key default gen_random_uuid(),
  publicacao_id    uuid not null references public.publicacoes (id) on delete cascade,
  autor_id         uuid not null references auth.users (id) on delete cascade,
  texto            text not null check (char_length(texto) between 1 and 1000),
  moderacao        public.moderacao_conteudo not null default 'visivel',
  motivo_moderacao text check (motivo_moderacao is null or char_length(motivo_moderacao) <= 300),
  moderado_por     uuid references auth.users (id) on delete set null,
  moderado_em      timestamptz,
  criado_em        timestamptz not null default now()
);
create index comentarios_publicacao_idx on public.comentarios (publicacao_id, criado_em);
create index comentarios_autor_idx on public.comentarios (autor_id, criado_em desc);

create table public.curtidas (
  publicacao_id uuid not null references public.publicacoes (id) on delete cascade,
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  criado_em     timestamptz not null default now(),
  primary key (publicacao_id, usuario_id)
);
create index curtidas_usuario_idx on public.curtidas (usuario_id, criado_em desc);

-- Contadores mantidos pelo servidor.
create or replace function private.contar_curtidas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.publicacoes set total_curtidas = total_curtidas + 1 where id = new.publicacao_id;
    return new;
  end if;
  update public.publicacoes set total_curtidas = greatest(total_curtidas - 1, 0) where id = old.publicacao_id;
  return old;
end;
$$;
create trigger curtidas_contador after insert or delete on public.curtidas
  for each row execute function private.contar_curtidas();

create or replace function private.contar_comentarios()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.publicacoes set total_comentarios = total_comentarios + 1 where id = new.publicacao_id;
    return new;
  end if;
  update public.publicacoes set total_comentarios = greatest(total_comentarios - 1, 0) where id = old.publicacao_id;
  return old;
end;
$$;
create trigger comentarios_contador after insert or delete on public.comentarios
  for each row execute function private.contar_comentarios();

-- -----------------------------------------------------------------------------
-- Denúncias
-- -----------------------------------------------------------------------------
create table public.denuncias (
  id             uuid primary key default gen_random_uuid(),
  denunciante_id uuid references auth.users (id) on delete set null,
  alvo_tipo      text not null check (alvo_tipo in ('publicacao', 'comentario', 'perfil')),
  publicacao_id  uuid references public.publicacoes (id) on delete cascade,
  comentario_id  uuid references public.comentarios (id) on delete cascade,
  perfil_id      uuid references auth.users (id) on delete cascade,
  motivo         public.motivo_denuncia not null,
  detalhes       text not null default '' check (char_length(detalhes) <= 500),
  status         public.status_denuncia not null default 'aberta',
  resolvida_por  uuid references auth.users (id) on delete set null,
  resolvida_em   timestamptz,
  criado_em      timestamptz not null default now(),
  check (
    (alvo_tipo = 'publicacao' and publicacao_id is not null and comentario_id is null and perfil_id is null)
    or (alvo_tipo = 'comentario' and comentario_id is not null and perfil_id is null)
    or (alvo_tipo = 'perfil' and perfil_id is not null and publicacao_id is null and comentario_id is null)
  )
);
create index denuncias_status_idx on public.denuncias (status, criado_em desc);
create index denuncias_denunciante_idx on public.denuncias (denunciante_id, criado_em desc);
-- Uma denúncia aberta por pessoa e alvo.
create unique index denuncias_unica_aberta_idx on public.denuncias
  (denunciante_id, alvo_tipo, coalesce(comentario_id, publicacao_id, perfil_id))
  where status = 'aberta';

-- -----------------------------------------------------------------------------
-- Aparelhos para notificações push (token do Expo)
-- -----------------------------------------------------------------------------
create table public.dispositivos_push (
  token         text primary key check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$'),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  plataforma    text not null check (plataforma in ('ios', 'android')),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index dispositivos_push_usuario_idx on public.dispositivos_push (usuario_id);

-- -----------------------------------------------------------------------------
-- Utilitários internos
-- -----------------------------------------------------------------------------
create or replace function private.notificar(
  p_usuario uuid, p_tipo text, p_titulo text, p_corpo text, p_dados jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notificacoes (usuario_id, tipo, titulo, corpo, dados)
  values (p_usuario, p_tipo, left(p_titulo, 120), left(coalesce(p_corpo, ''), 500), coalesce(p_dados, '{}'::jsonb));
$$;
revoke all on function private.notificar(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- Texto limpo: sem espaços nas pontas, sem caracteres de controle, poucos links.
create or replace function private.validar_texto(p_texto text, p_min int, p_max int)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(regexp_replace(coalesce(p_texto, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'));
  v_links int;
begin
  if char_length(v) < p_min or char_length(v) > p_max then
    raise exception 'dados_invalidos: o texto deve ter de % a % caracteres', p_min, p_max using errcode = '22023';
  end if;
  select count(*) into v_links from regexp_matches(v, '(https?://|www\.)', 'gi');
  if v_links > private.limite_comunidade('links_por_texto') then
    raise exception 'dados_invalidos: no máximo % links por texto', private.limite_comunidade('links_por_texto')
      using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function private.limite_excedido()
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'limite_excedido' using errcode = 'P0001';
end;
$$;

-- Nome público de quem está logado (para o texto das notificações).
create or replace function private.meu_nome_publico()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select nome_publico from public.perfis_publicos where id = (select auth.uid())), 'Alguém');
$$;

-- Pode ver uma publicação? (mesma regra da policy; usada pelo storage e funções)
create or replace function private.pode_ver_publicacao(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.publicacoes p
    where p.id = p_id
      and (select auth.uid()) is not null
      and (
        p.autor_id = (select auth.uid())
        or private.pode_moderar()
        or (p.moderacao = 'visivel' and not private.bloqueio_entre(p.autor_id))
      )
  );
$$;
revoke all on function private.pode_ver_publicacao(uuid) from public, anon;
grant execute on function private.pode_ver_publicacao(uuid) to authenticated;

-- =============================================================================
-- Permissões e RLS
-- =============================================================================
alter table public.bloqueios         enable row level security;
alter table public.envios_foto       enable row level security;
alter table public.publicacoes       enable row level security;
alter table public.publicacao_fotos  enable row level security;
alter table public.comentarios       enable row level security;
alter table public.curtidas          enable row level security;
alter table public.denuncias         enable row level security;
alter table public.dispositivos_push enable row level security;

revoke all on public.bloqueios, public.envios_foto, public.publicacoes, public.publicacao_fotos,
  public.comentarios, public.curtidas, public.denuncias, public.dispositivos_push from anon;

-- Nenhuma escrita direta pelo app.
revoke insert, update, delete, truncate on public.bloqueios, public.envios_foto, public.publicacoes,
  public.publicacao_fotos, public.comentarios, public.curtidas, public.denuncias, public.dispositivos_push
  from authenticated;
revoke select on public.envios_foto from authenticated;

-- Colunas internas de moderação não vão para o app (moderado_por).
revoke select on public.publicacoes from authenticated;
grant select (id, autor_id, tipo, texto, receita_id, moderacao, motivo_moderacao, total_curtidas, total_comentarios,
  editado_em, criado_em) on public.publicacoes to authenticated;
revoke select on public.comentarios from authenticated;
grant select (id, publicacao_id, autor_id, texto, moderacao, motivo_moderacao, criado_em) on public.comentarios to authenticated;
revoke select on public.denuncias from authenticated;
grant select (id, alvo_tipo, publicacao_id, comentario_id, perfil_id, motivo, status, criado_em) on public.denuncias to authenticated;

create policy "publicações: visíveis, próprias ou equipe de moderação" on public.publicacoes
  for select to authenticated using (
    autor_id = (select auth.uid())
    or (select private.pode_moderar())
    or (moderacao = 'visivel' and not private.bloqueio_entre(autor_id))
  );

create policy "fotos: conforme a publicação" on public.publicacao_fotos
  for select to authenticated using (private.pode_ver_publicacao(publicacao_id));

create policy "comentários: conforme a publicação e a moderação" on public.comentarios
  for select to authenticated using (
    private.pode_ver_publicacao(publicacao_id)
    and (
      autor_id = (select auth.uid())
      or (select private.pode_moderar())
      or (moderacao = 'visivel' and not private.bloqueio_entre(autor_id))
    )
  );

create policy "curtidas: ver as próprias" on public.curtidas
  for select to authenticated using (usuario_id = (select auth.uid()));

create policy "bloqueios: ver os que eu fiz" on public.bloqueios
  for select to authenticated using (bloqueador_id = (select auth.uid()));

create policy "denúncias: ver as próprias" on public.denuncias
  for select to authenticated using (denunciante_id = (select auth.uid()));

create policy "push: ver os próprios aparelhos" on public.dispositivos_push
  for select to authenticated using (usuario_id = (select auth.uid()));

-- =============================================================================
-- Funções do app
-- =============================================================================

-- O que a pessoa logada pode fazer na comunidade (só para a interface).
create or replace function public.minha_situacao_comunidade()
returns table (pode_participar boolean, suspenso_ate timestamptz, pode_moderar boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select private.pode_participar(),
    (select p.suspenso_ate from public.perfis_publicos p
     where p.id = (select auth.uid()) and p.suspenso_ate > now()),
    private.pode_moderar();
$$;

-- Chamada pela Edge Function "comunidade-foto" COMO a pessoa, antes de gravar.
create or replace function public.pode_enviar_foto(p_finalidade text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_finalidade = 'publicacao' then
    perform private.exigir_participacao();
  elsif p_finalidade = 'avatar' then
    if (select auth.uid()) is null then
      raise exception 'permissao_negada' using errcode = '42501';
    end if;
    if private.esta_suspenso((select auth.uid())) then
      raise exception 'conta_suspensa' using errcode = '42501';
    end if;
  else
    raise exception 'dados_invalidos: finalidade' using errcode = '22023';
  end if;
  if (select count(*) from public.envios_foto
      where usuario_id = (select auth.uid()) and criado_em > now() - interval '1 day')
      >= private.limite_comunidade('fotos_dia') then
    perform private.limite_excedido();
  end if;
  return true;
end;
$$;

-- Feed: publicações visíveis, mais recentes primeiro (paginação por data).
-- security invoker: a RLS das tabelas decide o que aparece.
create or replace function public.listar_feed(
  p_tipo public.tipo_publicacao default null,
  p_autor uuid default null,
  p_antes timestamptz default null,
  p_limite int default 20
)
returns table (
  id uuid, autor_id uuid, autor_nome text, autor_avatar text, tipo public.tipo_publicacao, texto text,
  receita_id uuid, moderacao public.moderacao_conteudo, motivo_moderacao text, total_curtidas int,
  total_comentarios int, curtida_por_mim boolean, fotos jsonb, editado_em timestamptz, criado_em timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.autor_id, pp.nome_publico, pp.avatar_path, p.tipo, p.texto, p.receita_id, p.moderacao,
    case when p.autor_id = (select auth.uid()) or private.pode_moderar() then p.motivo_moderacao end,
    p.total_curtidas, p.total_comentarios,
    exists (select 1 from public.curtidas c where c.publicacao_id = p.id and c.usuario_id = (select auth.uid())),
    coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'largura', f.largura, 'altura', f.altura)
                               order by f.posicao)
              from public.publicacao_fotos f where f.publicacao_id = p.id), '[]'::jsonb),
    p.editado_em, p.criado_em
  from public.publicacoes p
  join public.perfis_publicos pp on pp.id = p.autor_id
  where (p_tipo is null or p.tipo = p_tipo)
    and (p_autor is null or p.autor_id = p_autor)
    and (p_antes is null or p.criado_em < p_antes)
    -- No feed geral, conteúdo em revisão/oculto só aparece para o próprio autor.
    and (p.moderacao = 'visivel' or p.autor_id = (select auth.uid()))
  order by p.criado_em desc, p.id desc
  limit least(greatest(coalesce(p_limite, 20), 1), 50);
$$;

create or replace function public.listar_comentarios(p_publicacao uuid)
returns table (id uuid, autor_id uuid, autor_nome text, autor_avatar text, texto text,
               moderacao public.moderacao_conteudo, criado_em timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.autor_id, pp.nome_publico, pp.avatar_path, c.texto, c.moderacao, c.criado_em
  from public.comentarios c
  join public.perfis_publicos pp on pp.id = c.autor_id
  where c.publicacao_id = p_publicacao
    and (c.moderacao = 'visivel' or c.autor_id = (select auth.uid()))
  order by c.criado_em
  limit 500;
$$;

create or replace function public.obter_perfil_publico(p_id uuid)
returns table (id uuid, nome_publico text, avatar_path text, membro_desde timestamptz, total_publicacoes int,
               bloqueado_por_mim boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select pp.id, pp.nome_publico, pp.avatar_path, pp.criado_em,
    (select count(*)::int from public.publicacoes p where p.autor_id = pp.id and p.moderacao = 'visivel'),
    exists (select 1 from public.bloqueios b where b.bloqueador_id = (select auth.uid()) and b.bloqueado_id = pp.id)
  from public.perfis_publicos pp
  where pp.id = p_id
    and (select auth.uid()) is not null
    -- Quem me bloqueou não aparece para mim.
    and not exists (select 1 from public.bloqueios b where b.bloqueador_id = pp.id and b.bloqueado_id = (select auth.uid()));
$$;

create or replace function public.criar_publicacao(
  p_tipo public.tipo_publicacao, p_texto text, p_fotos text[] default '{}', p_receita_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_texto text;
  v_id uuid;
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_path text;
  v_pos int := 0;
  v_envio public.envios_foto;
begin
  perform private.exigir_participacao();
  v_texto := private.validar_texto(p_texto, 1, 2000);

  if (select count(*) from public.publicacoes where autor_id = v_uid and criado_em > now() - interval '1 day')
      >= private.limite_comunidade('publicacoes_dia') then
    perform private.limite_excedido();
  end if;
  if exists (select 1 from public.publicacoes where autor_id = v_uid and texto = v_texto
             and criado_em > now() - interval '1 day') then
    raise exception 'publicacao_repetida' using errcode = '22023';
  end if;
  if cardinality(v_fotos) > 3 then
    raise exception 'dados_invalidos: no máximo 3 fotos' using errcode = '22023';
  end if;
  if p_receita_id is not null and not exists (
      select 1 from public.receitas where id = p_receita_id and status = 'publicada') then
    raise exception 'dados_invalidos: receita' using errcode = '22023';
  end if;

  insert into public.publicacoes (autor_id, tipo, texto, receita_id)
  values (v_uid, p_tipo, v_texto, p_receita_id)
  returning id into v_id;

  foreach v_path in array v_fotos loop
    select * into v_envio from public.envios_foto
    where path = v_path and usuario_id = v_uid and finalidade = 'publicacao' and not usado
    for update;
    if not found then
      raise exception 'foto_invalida' using errcode = '22023';
    end if;
    update public.envios_foto set usado = true where path = v_path;
    insert into public.publicacao_fotos (publicacao_id, path, posicao, largura, altura)
    values (v_id, v_path, v_pos, v_envio.largura, v_envio.altura);
    v_pos := v_pos + 1;
  end loop;

  return v_id;
end;
$$;

create or replace function public.editar_publicacao(p_id uuid, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_texto text;
begin
  perform private.exigir_participacao();
  v_texto := private.validar_texto(p_texto, 1, 2000);
  update public.publicacoes set texto = v_texto, editado_em = now()
  where id = p_id and autor_id = (select auth.uid());
  if not found then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;
end;
$$;

-- Exclui a própria publicação. Devolve os arquivos para o app apagar do storage.
create or replace function public.excluir_publicacao(p_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paths text[];
begin
  if (select auth.uid()) is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  select coalesce(array_agg(f.path), '{}') into v_paths
  from public.publicacao_fotos f
  join public.publicacoes p on p.id = f.publicacao_id
  where p.id = p_id and p.autor_id = (select auth.uid());

  delete from public.publicacoes where id = p_id and autor_id = (select auth.uid());
  if not found then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;
  -- O registro do envio some junto; o arquivo é apagado pelo app (policy do dono).
  delete from public.envios_foto where path = any (v_paths);
  return v_paths;
end;
$$;

create or replace function public.comentar(p_publicacao uuid, p_texto text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_texto text;
  v_pub public.publicacoes;
  v_id uuid;
begin
  perform private.exigir_participacao();
  v_texto := private.validar_texto(p_texto, 1, 1000);

  select * into v_pub from public.publicacoes where id = p_publicacao;
  if not found or not private.pode_ver_publicacao(p_publicacao)
     or (v_pub.moderacao <> 'visivel' and v_pub.autor_id <> v_uid) then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;

  if (select count(*) from public.comentarios where autor_id = v_uid and criado_em > now() - interval '10 minutes')
      >= private.limite_comunidade('comentarios_10min')
     or (select count(*) from public.comentarios where autor_id = v_uid and criado_em > now() - interval '1 day')
      >= private.limite_comunidade('comentarios_dia') then
    perform private.limite_excedido();
  end if;

  insert into public.comentarios (publicacao_id, autor_id, texto)
  values (p_publicacao, v_uid, v_texto)
  returning id into v_id;

  if v_pub.autor_id <> v_uid then
    perform private.notificar(v_pub.autor_id, 'comunidade_comentario',
      private.meu_nome_publico() || ' comentou sua publicação', left(v_texto, 140),
      jsonb_build_object('publicacao_id', p_publicacao, 'comentario_id', v_id));
  end if;
  return v_id;
end;
$$;

-- Apaga um comentário: o autor do comentário ou o autor da publicação.
create or replace function public.excluir_comentario(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  delete from public.comentarios c
  where c.id = p_id
    and (c.autor_id = (select auth.uid())
         or exists (select 1 from public.publicacoes p where p.id = c.publicacao_id and p.autor_id = (select auth.uid())));
  if not found then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;
end;
$$;

-- Curtir/descurtir. Devolve o total atualizado.
create or replace function public.curtir(p_publicacao uuid, p_curtir boolean)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pub public.publicacoes;
  v_inseriu int;
begin
  perform private.exigir_participacao();
  select * into v_pub from public.publicacoes where id = p_publicacao;
  if not found or not private.pode_ver_publicacao(p_publicacao) or v_pub.moderacao <> 'visivel' then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;

  if p_curtir then
    if (select count(*) from public.curtidas where usuario_id = v_uid and criado_em > now() - interval '1 hour')
        >= private.limite_comunidade('curtidas_hora') then
      perform private.limite_excedido();
    end if;
    insert into public.curtidas (publicacao_id, usuario_id) values (p_publicacao, v_uid)
    on conflict do nothing;
    get diagnostics v_inseriu = row_count;
    -- Avisa o autor só na primeira curtida desta pessoa nesta publicação (sem repetir em curtir/descurtir).
    if v_inseriu > 0 and v_pub.autor_id <> v_uid and not exists (
        select 1 from public.notificacoes n
        where n.usuario_id = v_pub.autor_id and n.tipo = 'comunidade_curtida'
          and n.dados ->> 'publicacao_id' = p_publicacao::text and n.dados ->> 'por' = v_uid::text) then
      perform private.notificar(v_pub.autor_id, 'comunidade_curtida',
        private.meu_nome_publico() || ' curtiu sua publicação', left(v_pub.texto, 140),
        jsonb_build_object('publicacao_id', p_publicacao, 'por', v_uid));
    end if;
  else
    delete from public.curtidas where publicacao_id = p_publicacao and usuario_id = v_uid;
  end if;

  return (select total_curtidas from public.publicacoes where id = p_publicacao);
end;
$$;

-- Denunciar publicação, comentário ou perfil. Qualquer pessoa logada (mesmo sem Clube).
create or replace function public.denunciar(
  p_alvo_tipo text, p_alvo_id uuid, p_motivo public.motivo_denuncia, p_detalhes text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_detalhes text := left(btrim(coalesce(p_detalhes, '')), 500);
  v_pub uuid;
  v_abertas int;
begin
  if v_uid is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  if (select count(*) from public.denuncias where denunciante_id = v_uid and criado_em > now() - interval '1 day')
      >= private.limite_comunidade('denuncias_dia') then
    perform private.limite_excedido();
  end if;

  if p_alvo_tipo = 'publicacao' then
    if not private.pode_ver_publicacao(p_alvo_id) then
      raise exception 'nao_encontrado' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.publicacoes where id = p_alvo_id and autor_id = v_uid) then
      raise exception 'dados_invalidos: não é possível denunciar o próprio conteúdo' using errcode = '22023';
    end if;
    insert into public.denuncias (denunciante_id, alvo_tipo, publicacao_id, motivo, detalhes)
    values (v_uid, 'publicacao', p_alvo_id, p_motivo, v_detalhes)
    on conflict do nothing;
    select count(*) into v_abertas from public.denuncias
    where alvo_tipo = 'publicacao' and publicacao_id = p_alvo_id and status = 'aberta';
    if v_abertas >= private.limite_comunidade('denuncias_para_revisao') then
      update public.publicacoes set moderacao = 'em_revisao' where id = p_alvo_id and moderacao = 'visivel';
    end if;

  elsif p_alvo_tipo = 'comentario' then
    select c.publicacao_id into v_pub from public.comentarios c where c.id = p_alvo_id;
    if v_pub is null or not private.pode_ver_publicacao(v_pub) then
      raise exception 'nao_encontrado' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.comentarios where id = p_alvo_id and autor_id = v_uid) then
      raise exception 'dados_invalidos: não é possível denunciar o próprio conteúdo' using errcode = '22023';
    end if;
    insert into public.denuncias (denunciante_id, alvo_tipo, publicacao_id, comentario_id, motivo, detalhes)
    values (v_uid, 'comentario', v_pub, p_alvo_id, p_motivo, v_detalhes)
    on conflict do nothing;
    select count(*) into v_abertas from public.denuncias
    where alvo_tipo = 'comentario' and comentario_id = p_alvo_id and status = 'aberta';
    if v_abertas >= private.limite_comunidade('denuncias_para_revisao') then
      update public.comentarios set moderacao = 'em_revisao' where id = p_alvo_id and moderacao = 'visivel';
    end if;

  elsif p_alvo_tipo = 'perfil' then
    if p_alvo_id = v_uid or not exists (select 1 from public.perfis_publicos where id = p_alvo_id) then
      raise exception 'dados_invalidos: perfil' using errcode = '22023';
    end if;
    insert into public.denuncias (denunciante_id, alvo_tipo, perfil_id, motivo, detalhes)
    values (v_uid, 'perfil', p_alvo_id, p_motivo, v_detalhes)
    on conflict do nothing;
  else
    raise exception 'dados_invalidos: alvo' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.bloquear(p_usuario uuid, p_bloquear boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  if p_usuario is null or p_usuario = v_uid or not exists (select 1 from public.perfis_publicos where id = p_usuario) then
    raise exception 'dados_invalidos: perfil' using errcode = '22023';
  end if;
  if p_bloquear then
    if (select count(*) from public.bloqueios where bloqueador_id = v_uid) >= 500 then
      perform private.limite_excedido();
    end if;
    insert into public.bloqueios (bloqueador_id, bloqueado_id) values (v_uid, p_usuario) on conflict do nothing;
    -- Bloquear desfaz as curtidas entre as duas pessoas.
    delete from public.curtidas c using public.publicacoes p
    where p.id = c.publicacao_id
      and ((c.usuario_id = v_uid and p.autor_id = p_usuario) or (c.usuario_id = p_usuario and p.autor_id = v_uid));
  else
    delete from public.bloqueios where bloqueador_id = v_uid and bloqueado_id = p_usuario;
  end if;
end;
$$;

create or replace function public.listar_bloqueados()
returns table (id uuid, nome_publico text, avatar_path text, bloqueado_em timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select pp.id, pp.nome_publico, pp.avatar_path, b.criado_em
  from public.bloqueios b join public.perfis_publicos pp on pp.id = b.bloqueado_id
  where b.bloqueador_id = (select auth.uid())
  order by b.criado_em desc;
$$;

-- Foto de perfil: só um arquivo enviado pela própria pessoa (ou nenhum).
create or replace function public.definir_avatar(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  if p_path is not null then
    if private.esta_suspenso(v_uid) then
      raise exception 'conta_suspensa' using errcode = '42501';
    end if;
    update public.envios_foto set usado = true
    where path = p_path and usuario_id = v_uid and finalidade = 'avatar';
    if not found then
      raise exception 'foto_invalida' using errcode = '22023';
    end if;
  end if;
  update public.perfis_publicos set avatar_path = p_path where id = v_uid;
end;
$$;

-- O app não grava mais avatar_path direto (só por definir_avatar, que confere o envio).
revoke update (avatar_path) on public.perfis_publicos from authenticated;

create or replace function public.registrar_dispositivo_push(p_token text, p_plataforma text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  if p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$' or p_plataforma not in ('ios', 'android') then
    raise exception 'dados_invalidos: aparelho' using errcode = '22023';
  end if;
  if (select count(*) from public.dispositivos_push where usuario_id = v_uid and token <> p_token) >= 10 then
    delete from public.dispositivos_push where token = (
      select token from public.dispositivos_push where usuario_id = v_uid order by atualizado_em limit 1);
  end if;
  -- Um aparelho pertence a uma conta por vez (troca de conta no mesmo celular).
  insert into public.dispositivos_push (token, usuario_id, plataforma) values (p_token, v_uid, p_plataforma)
  on conflict (token) do update set usuario_id = excluded.usuario_id, plataforma = excluded.plataforma,
    atualizado_em = now();
end;
$$;

create or replace function public.remover_dispositivo_push(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.dispositivos_push where token = p_token and usuario_id = (select auth.uid());
$$;

create or replace function public.marcar_notificacoes_lidas()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notificacoes set lida_em = now()
  where usuario_id = (select auth.uid()) and lida_em is null;
$$;

-- =============================================================================
-- Funções de moderação (painel): admin ou moderador
-- =============================================================================

-- Fila: um item por alvo denunciado, com as denúncias agrupadas.
create or replace function public.mod_listar_fila(p_status public.status_denuncia default 'aberta', p_limite int default 50)
returns table (
  alvo_tipo text, alvo_id uuid, publicacao_id uuid, autor_id uuid, autor_nome text, autor_suspenso_ate timestamptz,
  texto text, fotos text[], moderacao public.moderacao_conteudo, total_denuncias int, motivos jsonb,
  detalhes text[], primeira_em timestamptz, ultima_em timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_moderador();
  return query
  with d as (
    select d.alvo_tipo, coalesce(d.comentario_id, d.publicacao_id, d.perfil_id) as alvo_id,
      max(d.publicacao_id::text)::uuid as publicacao_id, count(*)::int as total,
      array_agg(d.detalhes) filter (where d.detalhes <> '') as detalhes,
      min(d.criado_em) as primeira, max(d.criado_em) as ultima
    from public.denuncias d
    where d.status = p_status
    group by 1, 2
  )
  select d.alvo_tipo, d.alvo_id, d.publicacao_id,
    coalesce(c.autor_id, p.autor_id, d.alvo_id) as autor_id,
    pp.nome_publico, pp.suspenso_ate,
    case d.alvo_tipo when 'comentario' then c.texto when 'publicacao' then p.texto else null end,
    case when d.alvo_tipo = 'publicacao'
      then (select coalesce(array_agg(f.path order by f.posicao), '{}') from public.publicacao_fotos f where f.publicacao_id = p.id)
      else '{}'::text[] end,
    case d.alvo_tipo when 'comentario' then c.moderacao when 'publicacao' then p.moderacao else null end,
    d.total,
    (select jsonb_object_agg(m.motivo, m.n) from (
       select x.motivo::text as motivo, count(*) as n from public.denuncias x
       where x.status = p_status and x.alvo_tipo = d.alvo_tipo
         and coalesce(x.comentario_id, x.publicacao_id, x.perfil_id) = d.alvo_id
       group by 1) m),
    d.detalhes, d.primeira, d.ultima
  from d
  left join public.publicacoes p on d.alvo_tipo = 'publicacao' and p.id = d.alvo_id
  left join public.comentarios c on d.alvo_tipo = 'comentario' and c.id = d.alvo_id
  left join public.perfis_publicos pp on pp.id = coalesce(c.autor_id, p.autor_id, d.alvo_id)
  order by d.total desc, d.ultima desc
  limit least(greatest(coalesce(p_limite, 50), 1), 200);
end;
$$;

-- Ocultar, restaurar ou colocar em revisão uma publicação ou comentário.
create or replace function public.mod_definir_moderacao(
  p_alvo_tipo text, p_alvo_id uuid, p_moderacao public.moderacao_conteudo, p_motivo text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text := nullif(left(btrim(coalesce(p_motivo, '')), 300), '');
  v_autor uuid;
  v_pub uuid;
begin
  perform private.exigir_moderador();
  if p_alvo_tipo = 'publicacao' then
    update public.publicacoes
    set moderacao = p_moderacao, motivo_moderacao = v_motivo, moderado_por = (select auth.uid()), moderado_em = now()
    where id = p_alvo_id
    returning autor_id, id into v_autor, v_pub;
  elsif p_alvo_tipo = 'comentario' then
    update public.comentarios
    set moderacao = p_moderacao, motivo_moderacao = v_motivo, moderado_por = (select auth.uid()), moderado_em = now()
    where id = p_alvo_id
    returning autor_id, publicacao_id into v_autor, v_pub;
  else
    raise exception 'dados_invalidos: alvo' using errcode = '22023';
  end if;
  if v_autor is null then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;

  perform private.registrar_auditoria('moderacao_' || p_moderacao::text, p_alvo_tipo, p_alvo_id::text,
    jsonb_build_object('motivo', v_motivo));
  if p_moderacao = 'oculta' then
    perform private.notificar(v_autor, 'comunidade_moderacao',
      case p_alvo_tipo when 'publicacao' then 'Sua publicação foi ocultada' else 'Seu comentário foi ocultado' end,
      coalesce('Motivo: ' || v_motivo, 'Ela não segue as regras da comunidade.'),
      jsonb_build_object('publicacao_id', v_pub));
  end if;
end;
$$;

-- Fecha todas as denúncias abertas de um alvo.
create or replace function public.mod_resolver_denuncias(p_alvo_tipo text, p_alvo_id uuid, p_procedente boolean)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total int;
begin
  perform private.exigir_moderador();
  update public.denuncias
  set status = case when p_procedente then 'procedente' else 'improcedente' end::public.status_denuncia,
      resolvida_por = (select auth.uid()), resolvida_em = now()
  where status = 'aberta' and alvo_tipo = p_alvo_tipo
    and coalesce(comentario_id, publicacao_id, perfil_id) = p_alvo_id;
  get diagnostics v_total = row_count;
  if v_total = 0 then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;
  -- Improcedente: o que estava em revisão automática volta a aparecer.
  if not p_procedente then
    if p_alvo_tipo = 'publicacao' then
      update public.publicacoes set moderacao = 'visivel' where id = p_alvo_id and moderacao = 'em_revisao';
    elsif p_alvo_tipo = 'comentario' then
      update public.comentarios set moderacao = 'visivel' where id = p_alvo_id and moderacao = 'em_revisao';
    end if;
  end if;
  perform private.registrar_auditoria(case when p_procedente then 'denuncia_procedente' else 'denuncia_improcedente' end,
    p_alvo_tipo, p_alvo_id::text, jsonb_build_object('denuncias', v_total));
  return v_total;
end;
$$;

-- Suspende (ou libera, com 0 dias) a participação de uma pessoa na comunidade.
create or replace function public.mod_suspender(p_usuario uuid, p_dias int, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text := left(btrim(coalesce(p_motivo, '')), 300);
begin
  perform private.exigir_moderador();
  if p_dias is null or p_dias < 0 or p_dias > 365 then
    raise exception 'dados_invalidos: de 0 a 365 dias' using errcode = '22023';
  end if;
  if p_dias > 0 and char_length(v_motivo) < 3 then
    raise exception 'dados_invalidos: informe o motivo' using errcode = '22023';
  end if;
  if p_usuario = (select auth.uid()) then
    raise exception 'operacao_bloqueada: não é possível suspender a própria conta' using errcode = 'P0001';
  end if;
  -- Equipe não é suspensa por moderador (só admin).
  if exists (select 1 from public.usuario_papeis where usuario_id = p_usuario) and not private.tem_papel('admin') then
    raise exception 'operacao_bloqueada: só um administrador pode suspender alguém da equipe' using errcode = 'P0001';
  end if;

  update public.perfis_publicos
  set suspenso_ate = case when p_dias = 0 then null else now() + make_interval(days => p_dias) end
  where id = p_usuario;
  if not found then
    raise exception 'nao_encontrado' using errcode = 'P0002';
  end if;

  perform private.registrar_auditoria(case when p_dias = 0 then 'suspensao_removida' else 'usuario_suspenso' end,
    'perfis_publicos', p_usuario::text, jsonb_build_object('dias', p_dias, 'motivo', nullif(v_motivo, '')));
  if p_dias > 0 then
    perform private.notificar(p_usuario, 'comunidade_moderacao', 'Sua participação na comunidade foi pausada',
      'Por ' || p_dias || ' dia(s). Motivo: ' || v_motivo, '{}'::jsonb);
  end if;
end;
$$;

create or replace function public.mod_resumo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_moderador();
  return jsonb_build_object(
    'denuncias_abertas', (select count(*) from public.denuncias where status = 'aberta'),
    'em_revisao', (select count(*) from public.publicacoes where moderacao = 'em_revisao')
                  + (select count(*) from public.comentarios where moderacao = 'em_revisao'),
    'publicacoes_7_dias', (select count(*) from public.publicacoes where criado_em > now() - interval '7 days'),
    'suspensos', (select count(*) from public.perfis_publicos where suspenso_ate > now())
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Execução das funções: só usuários logados (cada função confere o resto)
-- -----------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.minha_situacao_comunidade()',
    'public.pode_enviar_foto(text)',
    'public.listar_feed(public.tipo_publicacao, uuid, timestamptz, int)',
    'public.listar_comentarios(uuid)',
    'public.obter_perfil_publico(uuid)',
    'public.criar_publicacao(public.tipo_publicacao, text, text[], uuid)',
    'public.editar_publicacao(uuid, text)',
    'public.excluir_publicacao(uuid)',
    'public.comentar(uuid, text)',
    'public.excluir_comentario(uuid)',
    'public.curtir(uuid, boolean)',
    'public.denunciar(text, uuid, public.motivo_denuncia, text)',
    'public.bloquear(uuid, boolean)',
    'public.listar_bloqueados()',
    'public.definir_avatar(text)',
    'public.registrar_dispositivo_push(text, text)',
    'public.remover_dispositivo_push(text)',
    'public.marcar_notificacoes_lidas()',
    'public.mod_listar_fila(public.status_denuncia, int)',
    'public.mod_definir_moderacao(text, uuid, public.moderacao_conteudo, text)',
    'public.mod_resolver_denuncias(text, uuid, boolean)',
    'public.mod_suspender(uuid, int, text)',
    'public.mod_resumo()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

revoke all on function private.exigir_participacao() from public, anon;
revoke all on function private.exigir_moderador() from public, anon;
revoke all on function private.validar_texto(text, int, int) from public, anon;
revoke all on function private.limite_excedido() from public, anon;
revoke all on function private.meu_nome_publico() from public, anon;
revoke all on function private.limite_comunidade(text) from public, anon;
revoke all on function private.contar_curtidas() from public, anon, authenticated;
revoke all on function private.contar_comentarios() from public, anon, authenticated;

-- =============================================================================
-- Storage: bucket PRIVADO "comunidade"
-- Pastas: <id da pessoa>/<id gerado>.jpg|png. Só a Edge Function grava.
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comunidade', 'comunidade', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Leitura (URL assinada): foto de publicação que a pessoa pode ver, foto de
-- perfil em uso, arquivos próprios, ou equipe de moderação.
create or replace function private.pode_ler_arquivo_comunidade(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and (
    split_part(p_path, '/', 1) = (select auth.uid())::text
    or private.pode_moderar()
    or exists (select 1 from public.perfis_publicos pp where pp.avatar_path = p_path
               and not exists (select 1 from public.bloqueios b
                               where b.bloqueador_id = pp.id and b.bloqueado_id = (select auth.uid())))
    or exists (select 1 from public.publicacao_fotos f where f.path = p_path
               and private.pode_ver_publicacao(f.publicacao_id))
  );
$$;
revoke all on function private.pode_ler_arquivo_comunidade(text) from public, anon;
grant execute on function private.pode_ler_arquivo_comunidade(text) to authenticated;

create policy "comunidade (storage): leitura conforme visibilidade" on storage.objects
  for select to authenticated using (bucket_id = 'comunidade' and private.pode_ler_arquivo_comunidade(name));

-- A pessoa pode apagar os próprios arquivos (ao excluir publicação ou trocar foto).
create policy "comunidade (storage): dono apaga os próprios" on storage.objects
  for delete to authenticated using (
    bucket_id = 'comunidade' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
-- Sem policy de insert/update: o app não grava direto no bucket.
