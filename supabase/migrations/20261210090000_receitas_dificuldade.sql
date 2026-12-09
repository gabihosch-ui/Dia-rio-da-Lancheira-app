-- Migração 6 — Dificuldade da receita
--
-- Não destrutiva: só ACRESCENTA a coluna dificuldade (padrão 'facil') e uma
-- função administrativa para defini-la. Nada é apagado ou renomeado.
--
-- Contexto: o cadastro passa a mostrar três informações abaixo do título —
-- Preparo (tempo total), Dificuldade e Rendimento. O tempo total continua em
-- tempo_total_min (= tempo_preparo_min + tempo_cozimento_min); o painel agora
-- grava o tempo total em tempo_preparo_min e zera tempo_cozimento_min.
-- Depende da migração 3 (receitas, exigir_editor, registrar_auditoria).

alter table public.receitas
  add column if not exists dificuldade text not null default 'facil'
  constraint receitas_dificuldade_check check (dificuldade in ('facil', 'media', 'dificil'));

-- Coluna visível ao app (a tabela usa privilégio por coluna).
grant select (dificuldade) on public.receitas to authenticated;

create or replace function public.admin_definir_dificuldade(p_id uuid, p_dificuldade text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exigir_editor();
  if p_dificuldade is null or p_dificuldade not in ('facil', 'media', 'dificil') then
    raise exception 'dados_invalidos: dificuldade deve ser facil, media ou dificil' using errcode = '22023';
  end if;
  update public.receitas set dificuldade = p_dificuldade where id = p_id;
  if not found then
    raise exception 'receita_nao_encontrada' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.admin_definir_dificuldade(uuid, text) from public, anon;
grant execute on function public.admin_definir_dificuldade(uuid, text) to authenticated;
