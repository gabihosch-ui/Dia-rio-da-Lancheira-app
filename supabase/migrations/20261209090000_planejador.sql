-- =============================================================================
-- Migração 5 — Planejador de lancheiras (Fase 4)
--
-- Depende das migrações 1 (identidade), 3 (receitas, tem_acesso_clube,
-- exigir_editor/exigir_admin) e 4 (painel admin).
--
-- Regras centrais:
--   * Cada planejamento pertence a UMA pessoa. A RLS só deixa a dona ler e
--     apagar os próprios; ninguém (nem a equipe) lê planejamentos de outra
--     pessoa pelo app ou pelo painel. O painel vê apenas números agregados.
--   * Gravação somente pelas funções abaixo (security definer), que conferem a
--     dona, validam tudo (limites, receitas publicadas, itens ativos) e gravam
--     o planejamento inteiro numa única transação.
--   * Criar, editar e ativar semanas é benefício do Clube (tem_acesso_clube).
--     Sem acesso, a pessoa continua vendo e apagando o que já tinha.
--   * Regras (mínimo/máximo de receitas) e itens de acompanhamento são
--     configurados pela equipe no painel, com auditoria.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Regras do Planejador (linha única)
-- -----------------------------------------------------------------------------
create table public.regras_planejador (
  id                     boolean primary key default true check (id),
  min_receitas           int not null default 2,
  max_receitas           int not null default 5,
  max_personalizados_dia int not null default 5,
  atualizado_por         uuid references auth.users (id) on delete set null,
  atualizado_em          timestamptz not null default now(),
  check (min_receitas between 1 and 10),
  check (max_receitas between 1 and 10),
  check (min_receitas <= max_receitas),
  check (max_personalizados_dia between 0 and 10)
);
insert into public.regras_planejador (id) values (true);

-- -----------------------------------------------------------------------------
-- Itens de acompanhamento (frutas, proteínas, acompanhamentos) — catálogo da equipe
-- -----------------------------------------------------------------------------
create type public.tipo_item_acompanhamento as enum ('fruta', 'proteina', 'acompanhamento');

create table public.itens_acompanhamento (
  id            uuid primary key default gen_random_uuid(),
  tipo          public.tipo_item_acompanhamento not null,
  nome          text not null check (char_length(btrim(nome)) between 2 and 40),
  emoji         text check (emoji is null or char_length(emoji) <= 8),
  ordem         int not null default 0,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index itens_acompanhamento_nome_idx on public.itens_acompanhamento (tipo, lower(nome));
create trigger itens_acompanhamento_atualizado_em before update on public.itens_acompanhamento
  for each row execute function private.definir_atualizado_em();

insert into public.itens_acompanhamento (tipo, nome, emoji, ordem) values
  ('fruta', 'Morango', '🍓', 10),
  ('fruta', 'Uva', '🍇', 20),
  ('fruta', 'Banana', '🍌', 30),
  ('fruta', 'Maçã', '🍎', 40),
  ('fruta', 'Mexerica', '🍊', 50),
  ('proteina', 'Ovo cozido', '🥚', 10),
  ('proteina', 'Cubinhos de queijo', '🧀', 20),
  ('proteina', 'Iogurte natural', '🥛', 30),
  ('acompanhamento', 'Palitinhos de cenoura', '🥕', 10),
  ('acompanhamento', 'Rodelas de pepino', '🥒', 20),
  ('acompanhamento', 'Mix de sementes', '🌰', 30);

-- -----------------------------------------------------------------------------
-- Planejamentos (privados de cada pessoa)
-- -----------------------------------------------------------------------------
create type public.status_planejamento as enum ('rascunho', 'ativo', 'arquivado');
create type public.dia_semana as enum ('seg', 'ter', 'qua', 'qui', 'sex');

create table public.planejamentos (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titulo        text not null check (char_length(btrim(titulo)) between 1 and 60),
  semana_inicio date not null,
  status        public.status_planejamento not null default 'rascunho',
  etapa_atual   int not null default 1 check (etapa_atual between 1 and 6),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index planejamentos_usuario_idx on public.planejamentos (usuario_id, atualizado_em desc);
create trigger planejamentos_atualizado_em before update on public.planejamentos
  for each row execute function private.definir_atualizado_em();

create table public.planejamento_receitas (
  planejamento_id uuid not null references public.planejamentos (id) on delete cascade,
  receita_id      uuid not null references public.receitas (id) on delete cascade,
  preparo         text check (preparo is null or preparo in ('preparar', 'pronta')),
  ordem           int not null default 0,
  primary key (planejamento_id, receita_id)
);
create index planejamento_receitas_receita_idx on public.planejamento_receitas (receita_id);

-- O que vai em cada dia: receitas da semana, itens do catálogo ou itens escritos pela pessoa.
create table public.planejamento_dia_itens (
  id              uuid primary key default gen_random_uuid(),
  planejamento_id uuid not null references public.planejamentos (id) on delete cascade,
  dia             public.dia_semana not null,
  tipo            text not null check (tipo in ('receita', 'acompanhamento', 'personalizado')),
  receita_id      uuid,
  item_id         uuid references public.itens_acompanhamento (id),
  texto           text check (texto is null or char_length(btrim(texto)) between 1 and 60),
  ordem           int not null default 0,
  foreign key (planejamento_id, receita_id)
    references public.planejamento_receitas (planejamento_id, receita_id) on delete cascade,
  check (
    (tipo = 'receita' and receita_id is not null and item_id is null and texto is null)
    or (tipo = 'acompanhamento' and item_id is not null and receita_id is null and texto is null)
    or (tipo = 'personalizado' and texto is not null and receita_id is null and item_id is null)
  )
);
create index planejamento_dia_itens_plano_idx on public.planejamento_dia_itens (planejamento_id);
create index planejamento_dia_itens_item_idx on public.planejamento_dia_itens (item_id);

-- Ingredientes que a família já tem em casa (chave = nome normalizado do ingrediente).
create table public.planejamento_despensa (
  planejamento_id   uuid not null references public.planejamentos (id) on delete cascade,
  ingrediente_chave text not null check (char_length(ingrediente_chave) between 1 and 130),
  primary key (planejamento_id, ingrediente_chave)
);

-- Dona do planejamento (usado pelas políticas das tabelas filhas).
create or replace function private.eh_dona_planejamento(p_planejamento uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.planejamentos p
    where p.id = p_planejamento and p.usuario_id = (select auth.uid())
  );
$$;
revoke all on function private.eh_dona_planejamento(uuid) from public, anon;
grant execute on function private.eh_dona_planejamento(uuid) to authenticated;

-- =============================================================================
-- Permissões e RLS
-- =============================================================================
alter table public.regras_planejador      enable row level security;
alter table public.itens_acompanhamento   enable row level security;
alter table public.planejamentos          enable row level security;
alter table public.planejamento_receitas  enable row level security;
alter table public.planejamento_dia_itens enable row level security;
alter table public.planejamento_despensa  enable row level security;

revoke all on public.regras_planejador, public.itens_acompanhamento, public.planejamentos,
  public.planejamento_receitas, public.planejamento_dia_itens, public.planejamento_despensa from anon;

-- Sem escrita direta pelo app (exceto apagar o próprio planejamento).
revoke insert, update, delete, truncate on public.regras_planejador, public.itens_acompanhamento,
  public.planejamento_receitas, public.planejamento_dia_itens, public.planejamento_despensa from authenticated;
revoke insert, update, truncate on public.planejamentos from authenticated;

create policy "regras do planejador: leitura" on public.regras_planejador
  for select to authenticated using (true);

create policy "itens de acompanhamento: ativos para todos; todos para a equipe" on public.itens_acompanhamento
  for select to authenticated using (ativo or (select private.pode_editar_receitas()));

create policy "planejamentos: ver os próprios" on public.planejamentos
  for select to authenticated using (usuario_id = (select auth.uid()));
create policy "planejamentos: apagar os próprios" on public.planejamentos
  for delete to authenticated using (usuario_id = (select auth.uid()));

create policy "planejamento_receitas: da dona" on public.planejamento_receitas
  for select to authenticated using ((select private.eh_dona_planejamento(planejamento_id)));
create policy "planejamento_dia_itens: da dona" on public.planejamento_dia_itens
  for select to authenticated using ((select private.eh_dona_planejamento(planejamento_id)));
create policy "planejamento_despensa: da dona" on public.planejamento_despensa
  for select to authenticated using ((select private.eh_dona_planejamento(planejamento_id)));

-- =============================================================================
-- Funções para o app
-- =============================================================================

create or replace function private.exigir_acesso_clube()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  if not private.tem_acesso_clube() then
    raise exception 'sem_acesso_clube: o Planejador é um benefício do Clube' using errcode = '42501';
  end if;
end;
$$;

-- Confere se a semana pode ser ativada (mesmas regras de src/lib/planner.ts).
create or replace function private.validar_planejamento_completo(p_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  r public.regras_planejador;
  v_qtd int;
begin
  select * into r from public.regras_planejador where id;
  select count(*) into v_qtd from public.planejamento_receitas where planejamento_id = p_id;
  if v_qtd < r.min_receitas or v_qtd > r.max_receitas then
    raise exception 'planejamento_incompleto: escolha de % a % receitas', r.min_receitas, r.max_receitas
      using errcode = '22023';
  end if;
  if exists (select 1 from public.planejamento_receitas where planejamento_id = p_id and preparo is null) then
    raise exception 'planejamento_incompleto: indique o preparo de todas as receitas' using errcode = '22023';
  end if;
  if (select count(distinct dia) from public.planejamento_dia_itens
      where planejamento_id = p_id and tipo = 'receita') < 5 then
    raise exception 'planejamento_incompleto: ainda há dia sem receita' using errcode = '22023';
  end if;
end;
$$;

/*
  Cria ou atualiza um planejamento inteiro. Formato de p:
  {
    "id": uuid | null,                 -- null = novo rascunho
    "titulo": text, "semana_inicio": "AAAA-MM-DD", "etapa_atual": 1..6,
    "receitas": [{ "receita_id": uuid, "preparo": "preparar" | "pronta" | null }],
    "dias": { "seg": { "receitas": [uuid], "itens": [uuid], "personalizados": [text] }, ... },
    "despensa": [text]
  }
  Devolve o id do planejamento.
*/
create or replace function public.salvar_planejamento(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.regras_planejador;
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_status public.status_planejamento;
  v_titulo text := btrim(coalesce(p ->> 'titulo', ''));
  v_semana date;
  v_etapa int;
  v_receitas jsonb := coalesce(p -> 'receitas', '[]'::jsonb);
  v_dias jsonb := coalesce(p -> 'dias', '{}'::jsonb);
  v_despensa jsonb := coalesce(p -> 'despensa', '[]'::jsonb);
  v_dia text;
  v_valor jsonb;
  v_qtd int;
  v_ids uuid[];
begin
  perform private.exigir_acesso_clube();
  select * into r from public.regras_planejador where id;

  -- Validação geral ---------------------------------------------------------
  if jsonb_typeof(v_receitas) <> 'array' or jsonb_typeof(v_dias) <> 'object' or jsonb_typeof(v_despensa) <> 'array' then
    raise exception 'dados_invalidos: formato inesperado' using errcode = '22023';
  end if;
  if char_length(v_titulo) not between 1 and 60 then
    raise exception 'dados_invalidos: título de 1 a 60 caracteres' using errcode = '22023';
  end if;
  begin
    v_semana := (p ->> 'semana_inicio')::date;
    v_etapa := coalesce((p ->> 'etapa_atual')::int, 1);
  exception when others then
    raise exception 'dados_invalidos: data ou etapa inválida' using errcode = '22023';
  end;
  if v_semana is null or v_etapa not between 1 and 6 then
    raise exception 'dados_invalidos: data ou etapa inválida' using errcode = '22023';
  end if;

  -- Receitas: sem repetição, dentro do limite, publicadas ----------------------
  select array_agg(distinct (e ->> 'receita_id')::uuid), count(*)
    into v_ids, v_qtd
    from jsonb_array_elements(v_receitas) e;
  if v_qtd > r.max_receitas then
    raise exception 'limite_receitas: no máximo % receitas por semana', r.max_receitas using errcode = '22023';
  end if;
  if v_qtd <> coalesce(cardinality(v_ids), 0) then
    raise exception 'dados_invalidos: receita repetida' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_receitas) e
    where coalesce(e ->> 'preparo', 'preparar') not in ('preparar', 'pronta')
  ) then
    raise exception 'dados_invalidos: preparo inválido' using errcode = '22023';
  end if;

  -- Despensa ----------------------------------------------------------------
  if jsonb_array_length(v_despensa) > 300 or exists (
    select 1 from jsonb_array_elements(v_despensa) e
    where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') not between 1 and 130
  ) then
    raise exception 'dados_invalidos: despensa' using errcode = '22023';
  end if;

  -- Dias --------------------------------------------------------------------
  for v_dia, v_valor in select key, value from jsonb_each(v_dias) loop
    if v_dia not in ('seg', 'ter', 'qua', 'qui', 'sex') or jsonb_typeof(v_valor) <> 'object' then
      raise exception 'dados_invalidos: dia inválido' using errcode = '22023';
    end if;
    if jsonb_typeof(coalesce(v_valor -> 'receitas', '[]')) <> 'array'
       or jsonb_typeof(coalesce(v_valor -> 'itens', '[]')) <> 'array'
       or jsonb_typeof(coalesce(v_valor -> 'personalizados', '[]')) <> 'array' then
      raise exception 'dados_invalidos: dia inválido' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(coalesce(v_valor -> 'receitas', '[]')) x
      where x::uuid <> all (coalesce(v_ids, '{}'))
    ) then
      raise exception 'dados_invalidos: receita do dia fora da semana' using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(v_valor -> 'personalizados', '[]')) > r.max_personalizados_dia
       or exists (
         select 1 from jsonb_array_elements(coalesce(v_valor -> 'personalizados', '[]')) x
         where jsonb_typeof(x) <> 'string' or char_length(btrim(x #>> '{}')) not between 1 and 60
       ) then
      raise exception 'dados_invalidos: itens personalizados (até % por dia, 1 a 60 letras)', r.max_personalizados_dia
        using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(v_valor -> 'itens', '[]')) > 30 then
      raise exception 'dados_invalidos: itens demais no dia' using errcode = '22023';
    end if;
  end loop;

  -- Planejamento: novo ou da própria pessoa e não arquivado -------------------
  if v_id is null then
    if (select count(*) from public.planejamentos where usuario_id = v_uid) >= 200 then
      raise exception 'limite_planejamentos: apague planejamentos antigos para criar novos' using errcode = '22023';
    end if;
    insert into public.planejamentos (usuario_id, titulo, semana_inicio, etapa_atual)
    values (v_uid, v_titulo, v_semana, v_etapa)
    returning id, status into v_id, v_status;
  else
    select status into v_status from public.planejamentos where id = v_id and usuario_id = v_uid for update;
    if v_status is null then
      raise exception 'planejamento_nao_encontrado' using errcode = 'P0002';
    end if;
    if v_status = 'arquivado' then
      raise exception 'operacao_bloqueada: planejamento arquivado é somente leitura' using errcode = '42501';
    end if;
    update public.planejamentos
       set titulo = v_titulo, semana_inicio = v_semana,
           etapa_atual = case when status = 'rascunho' then v_etapa else 6 end
     where id = v_id;
  end if;

  -- Substitui o conteúdo -----------------------------------------------------
  delete from public.planejamento_receitas where planejamento_id = v_id;  -- apaga também os itens de receita dos dias
  delete from public.planejamento_dia_itens where planejamento_id = v_id;
  delete from public.planejamento_despensa where planejamento_id = v_id;

  -- Só receitas publicadas e visíveis (com ou sem acesso ao conteúdo).
  insert into public.planejamento_receitas (planejamento_id, receita_id, preparo, ordem)
  select v_id, (e.value ->> 'receita_id')::uuid, e.value ->> 'preparo', e.ordinality::int
  from jsonb_array_elements(v_receitas) with ordinality e
  where exists (select 1 from public.receitas rc
                where rc.id = (e.value ->> 'receita_id')::uuid and rc.status = 'publicada');
  get diagnostics v_qtd = row_count;
  if v_qtd <> coalesce(cardinality(v_ids), 0) then
    raise exception 'receita_indisponivel: alguma receita não está mais disponível' using errcode = '22023';
  end if;

  for v_dia, v_valor in select key, value from jsonb_each(v_dias) loop
    insert into public.planejamento_dia_itens (planejamento_id, dia, tipo, receita_id, ordem)
    select distinct on (x) v_id, v_dia::public.dia_semana, 'receita', x::uuid, o::int
    from jsonb_array_elements_text(coalesce(v_valor -> 'receitas', '[]')) with ordinality t(x, o);

    insert into public.planejamento_dia_itens (planejamento_id, dia, tipo, item_id, ordem)
    select distinct on (i.id) v_id, v_dia::public.dia_semana, 'acompanhamento', i.id, t.o::int
    from jsonb_array_elements_text(coalesce(v_valor -> 'itens', '[]')) with ordinality t(x, o)
    join public.itens_acompanhamento i on i.id::text = t.x and i.ativo;

    insert into public.planejamento_dia_itens (planejamento_id, dia, tipo, texto, ordem)
    select v_id, v_dia::public.dia_semana, 'personalizado', btrim(x), o::int
    from jsonb_array_elements_text(coalesce(v_valor -> 'personalizados', '[]')) with ordinality t(x, o);
  end loop;

  insert into public.planejamento_despensa (planejamento_id, ingrediente_chave)
  select distinct v_id, x from jsonb_array_elements_text(v_despensa) x;

  -- Semana ativa continua precisando estar completa.
  if v_status = 'ativo' then
    perform private.validar_planejamento_completo(v_id);
  end if;

  update public.planejamentos set atualizado_em = now() where id = v_id;
  return v_id;
end;
$$;

-- Ativar (concluir), arquivar ou reativar uma semana.
create or replace function public.definir_status_planejamento(p_id uuid, p_status public.status_planejamento)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.status_planejamento;
begin
  if (select auth.uid()) is null then
    raise exception 'permissao_negada' using errcode = '42501';
  end if;
  select status into v_atual from public.planejamentos
   where id = p_id and usuario_id = (select auth.uid()) for update;
  if v_atual is null then
    raise exception 'planejamento_nao_encontrado' using errcode = 'P0002';
  end if;
  if p_status = 'rascunho' then
    raise exception 'operacao_bloqueada: não é possível voltar para rascunho' using errcode = '42501';
  end if;
  if p_status = 'ativo' then
    perform private.exigir_acesso_clube();
    perform private.validar_planejamento_completo(p_id);
  end if;
  update public.planejamentos
     set status = p_status, etapa_atual = case when p_status = 'ativo' then 6 else etapa_atual end
   where id = p_id;
end;
$$;

-- Reaproveitar uma semana: cria um rascunho novo com o mesmo conteúdo.
create or replace function public.duplicar_planejamento(p_id uuid, p_titulo text, p_semana_inicio date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_novo uuid;
  v_titulo text := btrim(coalesce(p_titulo, ''));
begin
  perform private.exigir_acesso_clube();
  if not private.eh_dona_planejamento(p_id) then
    raise exception 'planejamento_nao_encontrado' using errcode = 'P0002';
  end if;
  if char_length(v_titulo) not between 1 and 60 or p_semana_inicio is null then
    raise exception 'dados_invalidos: título e data' using errcode = '22023';
  end if;
  if (select count(*) from public.planejamentos where usuario_id = v_uid) >= 200 then
    raise exception 'limite_planejamentos: apague planejamentos antigos para criar novos' using errcode = '22023';
  end if;

  insert into public.planejamentos (usuario_id, titulo, semana_inicio, etapa_atual)
  values (v_uid, v_titulo, p_semana_inicio, 1)
  returning id into v_novo;

  -- Só o que ainda está disponível: receitas publicadas e itens ativos.
  insert into public.planejamento_receitas (planejamento_id, receita_id, preparo, ordem)
  select v_novo, pr.receita_id, pr.preparo, pr.ordem
  from public.planejamento_receitas pr
  join public.receitas rc on rc.id = pr.receita_id and rc.status = 'publicada'
  where pr.planejamento_id = p_id;

  insert into public.planejamento_dia_itens (planejamento_id, dia, tipo, receita_id, item_id, texto, ordem)
  select v_novo, d.dia, d.tipo, d.receita_id, d.item_id, d.texto, d.ordem
  from public.planejamento_dia_itens d
  left join public.itens_acompanhamento i on i.id = d.item_id
  where d.planejamento_id = p_id
    and (d.tipo <> 'receita' or exists (select 1 from public.planejamento_receitas n
                                        where n.planejamento_id = v_novo and n.receita_id = d.receita_id))
    and (d.tipo <> 'acompanhamento' or i.ativo);

  -- A despensa não é copiada: a família confere de novo o que tem em casa.
  -- Continua na etapa 5 se tudo foi copiado; senão, recomeça na etapa 1.
  update public.planejamentos p
     set etapa_atual = case
       when (select count(*) from public.planejamento_receitas where planejamento_id = v_novo)
            = (select count(*) from public.planejamento_receitas where planejamento_id = p_id) then 5
       else 1 end
   where p.id = v_novo;
  return v_novo;
end;
$$;

revoke all on function public.salvar_planejamento(jsonb) from public, anon;
revoke all on function public.definir_status_planejamento(uuid, public.status_planejamento) from public, anon;
revoke all on function public.duplicar_planejamento(uuid, text, date) from public, anon;
revoke all on function private.exigir_acesso_clube() from public, anon;
revoke all on function private.validar_planejamento_completo(uuid) from public, anon;
grant execute on function public.salvar_planejamento(jsonb) to authenticated;
grant execute on function public.definir_status_planejamento(uuid, public.status_planejamento) to authenticated;
grant execute on function public.duplicar_planejamento(uuid, text, date) to authenticated;

-- =============================================================================
-- Funções do painel (equipe)
-- =============================================================================

create or replace function public.admin_salvar_regras_planejador(p_min int, p_max int, p_max_personalizados int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exigir_admin();
  if p_min is null or p_max is null or p_max_personalizados is null
     or p_min not between 1 and 10 or p_max not between 1 and 10 or p_min > p_max
     or p_max_personalizados not between 0 and 10 then
    raise exception 'dados_invalidos: mínimo e máximo de 1 a 10 (mínimo ≤ máximo); itens próprios de 0 a 10'
      using errcode = '22023';
  end if;
  update public.regras_planejador
     set min_receitas = p_min, max_receitas = p_max, max_personalizados_dia = p_max_personalizados,
         atualizado_por = (select auth.uid()), atualizado_em = now()
   where id;
  perform private.registrar_auditoria('regras_planejador_alteradas', 'regras_planejador', null,
    jsonb_build_object('min_receitas', p_min, 'max_receitas', p_max, 'max_personalizados_dia', p_max_personalizados));
end;
$$;

-- Cria (sem id) ou edita um item. p = { id?, tipo, nome, emoji, ordem, ativo }
create or replace function public.admin_salvar_item_acompanhamento(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_nome text := btrim(coalesce(p ->> 'nome', ''));
  v_emoji text := nullif(btrim(coalesce(p ->> 'emoji', '')), '');
  v_tipo public.tipo_item_acompanhamento;
begin
  perform private.exigir_editor();
  begin
    v_tipo := (p ->> 'tipo')::public.tipo_item_acompanhamento;
  exception when others then
    raise exception 'dados_invalidos: tipo' using errcode = '22023';
  end;
  if v_tipo is null or char_length(v_nome) not between 2 and 40
     or (v_emoji is not null and char_length(v_emoji) > 8) then
    raise exception 'dados_invalidos: nome de 2 a 40 caracteres' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.itens_acompanhamento (tipo, nome, emoji, ordem, ativo)
    values (v_tipo, v_nome, v_emoji, coalesce((p ->> 'ordem')::int, 0), coalesce((p ->> 'ativo')::boolean, true))
    returning id into v_id;
    perform private.registrar_auditoria('item_acompanhamento_criado', 'itens_acompanhamento', v_id::text,
      jsonb_build_object('nome', v_nome, 'tipo', v_tipo));
  else
    update public.itens_acompanhamento
       set tipo = v_tipo, nome = v_nome, emoji = v_emoji,
           ordem = coalesce((p ->> 'ordem')::int, ordem), ativo = coalesce((p ->> 'ativo')::boolean, ativo)
     where id = v_id;
    if not found then
      raise exception 'item_nao_encontrado' using errcode = 'P0002';
    end if;
    perform private.registrar_auditoria('item_acompanhamento_alterado', 'itens_acompanhamento', v_id::text,
      jsonb_build_object('nome', v_nome, 'tipo', v_tipo, 'ativo', coalesce((p ->> 'ativo')::boolean, true)));
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'dados_invalidos: já existe um item com este nome' using errcode = '22023';
end;
$$;

-- Números agregados de uso (nunca planejamentos individuais).
create or replace function public.admin_resumo_planejador()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_editor();
  return jsonb_build_object(
    'planejamentos', jsonb_build_object(
      'rascunhos', (select count(*) from public.planejamentos where status = 'rascunho'),
      'ativos', (select count(*) from public.planejamentos where status = 'ativo'),
      'arquivados', (select count(*) from public.planejamentos where status = 'arquivado'),
      'criados_7_dias', (select count(*) from public.planejamentos where criado_em > now() - interval '7 days')
    ),
    'pessoas_usando', (select count(distinct usuario_id) from public.planejamentos),
    'receitas_mais_planejadas', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'titulo', t.titulo, 'vezes', t.vezes) order by t.vezes desc, t.titulo)
      from (
        select rc.id, rc.titulo, count(*) as vezes
        from public.planejamento_receitas pr
        join public.receitas rc on rc.id = pr.receita_id
        group by rc.id, rc.titulo
        order by count(*) desc, rc.titulo
        limit 10
      ) t), '[]'::jsonb),
    'itens_mais_usados', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'emoji', t.emoji, 'vezes', t.vezes) order by t.vezes desc, t.nome)
      from (
        select i.id, i.nome, i.emoji, count(*) as vezes
        from public.planejamento_dia_itens d
        join public.itens_acompanhamento i on i.id = d.item_id
        group by i.id, i.nome, i.emoji
        order by count(*) desc, i.nome
        limit 10
      ) t), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_salvar_regras_planejador(int, int, int) from public, anon;
revoke all on function public.admin_salvar_item_acompanhamento(jsonb) from public, anon;
revoke all on function public.admin_resumo_planejador() from public, anon;
grant execute on function public.admin_salvar_regras_planejador(int, int, int) to authenticated;
grant execute on function public.admin_salvar_item_acompanhamento(jsonb) to authenticated;
grant execute on function public.admin_resumo_planejador() to authenticated;
