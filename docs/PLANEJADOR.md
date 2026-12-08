# Planejador

Reproduz o conceito do Planejador da área de membros (apenas como referência; nenhum acesso ao sistema atual).

## Etapas

| # | Etapa | Regra no protótipo | Validação para avançar |
|---|---|---|---|
| 1 | Escolha das receitas | 2 a 5 receitas (configurável no painel: `regras_planejador`) | mínimo e máximo |
| 2 | Organização do preparo | cada receita: "vou preparar" ou "já está pronta" | todas classificadas |
| 3 | Distribuição pelos dias | segunda a sexta; um dia pode ter várias receitas | nenhum dia vazio |
| 4 | Frutas e acompanhamentos | itens do catálogo da equipe + itens próprios (até 5 por dia) | opcional |
| 5 | Conferência da despensa | marcar ingredientes que já tem em casa (só de receitas "preparar") | opcional |
| 6 | Cardápio e lista de compras | cardápio por dia + lista somada por ingrediente e unidade, sem o que já tem | — |

Regras puras em `src/lib/planner.ts`, testadas em `src/lib/planner.test.ts`:
- `checkRecipeSelection`, `toggleRecipe` (não passa do máximo), `canAdvance`.
- `pruneWeek`: ao desmarcar uma receita, remove-a das etapas seguintes.
- `aggregateIngredients` / `buildShoppingList`: soma por `ingredientId` + unidade; ignora receitas "prontas"; desconta a despensa.

## Gestão
- Criar semana (salva como rascunho na conta), salvar rascunho, continuar na etapa onde parou. Cada mudança de etapa grava no servidor.
- Concluir → semana **ativa** (o servidor confere se está completa). Arquivar → **anteriores** (somente leitura; pode reativar ou apagar).
- **Reaproveitar semana**: copia uma semana ativa/arquivada para um rascunho novo (sem a despensa; receitas despublicadas ficam de fora).
- "Adicionar ao Planejador" na receita: escolher semana existente (respeita o limite) ou criar nova já com a receita.
- **Compartilhar**: cardápio + lista de compras em texto (WhatsApp, e-mail, notas).
- Criar e editar exige o Clube (equipe e acessos de teste contam). Sem o Clube, a pessoa continua vendo e apagando o que já tinha.

## Dados
- App: `src/state/planner.tsx` (estado) → `services.planner` (`src/services/supabase-planner.ts` no banco real, `demo.ts` no modo demonstração).
- Banco: migração 5, descrita em `docs/BANCO_DE_DADOS.md`.
- Painel: aba **Planejador** (`admin/src/pages/PlannerPage.tsx`).

## Pendências
- PDF (precisa de `expo-print`, nova dependência nativa → novo build de desenvolvimento).
- Notas por dia.
- Conversão de unidades entre si (hoje soma apenas unidades iguais).
