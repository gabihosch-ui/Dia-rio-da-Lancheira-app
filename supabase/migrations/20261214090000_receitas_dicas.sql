-- Migração 9 — Dicas da receita
--
-- Não destrutiva: só ACRESCENTA a tabela receita_dicas e uma função
-- administrativa para gravá-la. Nada é apagado ou renomeado.
--
-- Contexto: no fim da página da receita, o app mostra um balão amarelo
-- "Dicas" (uma dica por linha). As dicas fazem parte do CONTEÚDO da receita:
-- ficam numa tabela própria, como o congelamento, e só chegam ao app para
-- quem tem direito ao conteúdo (private.pode_ver_conteudo).
-- Depende da migração 3 (receitas, exigir_editor, pode_ver_conteudo, registrar_auditoria).

create table if not exists public.receita_dicas (
  receita_id    uuid primary key references public.receitas (id) on delete cascade,
  texto         text not null check (char_length(btrim(texto)) between 1 and 1500),
  atualizado_em timestamptz not null default now()
);

drop trigger if exists receita_dicas_atualizado_em on public.receita_dicas;
create trigger receita_dicas_atualizado_em before update on public.receita_dicas
  for each row execute function private.definir_atualizado_em();

alter table public.receita_dicas enable row level security;

revoke all on public.receita_dicas from anon;
-- Sem escrita direta pelo app: só pela função administrativa abaixo.
revoke insert, update, delete, truncate on public.receita_dicas from authenticated;
grant select on public.receita_dicas to authenticated;

drop policy if exists "dicas: só com direito ao conteúdo" on public.receita_dicas;
create policy "dicas: só com direito ao conteúdo" on public.receita_dicas
  for select to authenticated using (private.pode_ver_conteudo(receita_id));

-- Grava as dicas (texto livre, uma por linha). Texto vazio apaga as dicas.
create or replace function public.admin_definir_dicas(p_id uuid, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_texto text := btrim(coalesce(p_texto, ''));
begin
  perform private.exigir_editor();
  if char_length(v_texto) > 1500 then
    raise exception 'dados_invalidos: dicas com no máximo 1500 caracteres' using errcode = '22023';
  end if;
  if not exists (select 1 from public.receitas where id = p_id) then
    raise exception 'receita_nao_encontrada' using errcode = 'P0002';
  end if;
  if v_texto = '' then
    delete from public.receita_dicas where receita_id = p_id;
  else
    insert into public.receita_dicas (receita_id, texto) values (p_id, v_texto)
    on conflict (receita_id) do update set texto = excluded.texto;
  end if;
end;
$$;
revoke all on function public.admin_definir_dicas(uuid, text) from public, anon;
grant execute on function public.admin_definir_dicas(uuid, text) to authenticated;
