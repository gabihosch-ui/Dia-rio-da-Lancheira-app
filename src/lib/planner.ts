/**
 * Regras de negócio puras do Planejador (sem interface e sem acesso a dados).
 * As mesmas regras são conferidas no servidor (migração 5: salvar_planejamento
 * e validar_planejamento_completo); aqui servem para orientar a pessoa.
 */
import {
  WEEK_DAYS,
  WEEK_DAY_LABELS,
  type ID,
  type PlannerRules,
  type PlannerWeek,
  type PrepStatus,
  type RecipeIngredient,
  type SideItem,
  type Unit,
} from '@/domain/models';

/** O mínimo que o Planejador precisa de uma receita para montar a lista de compras. */
export interface PlannerRecipeLike {
  id: ID;
  title: string;
  ingredients: RecipeIngredient[];
}

export const PLANNER_STEPS = [
  { step: 1, title: 'Escolha das receitas', short: 'Receitas' },
  { step: 2, title: 'Organização do preparo', short: 'Preparo' },
  { step: 3, title: 'Distribuição pelos dias', short: 'Dias' },
  { step: 4, title: 'Frutas e acompanhamentos', short: 'Extras' },
  { step: 5, title: 'Conferência da despensa', short: 'Despensa' },
  { step: 6, title: 'Cardápio e lista de compras', short: 'Cardápio' },
] as const;

export const TOTAL_STEPS = PLANNER_STEPS.length;

export type SelectionCheck = { ok: true } | { ok: false; reason: 'poucas' | 'muitas'; message: string };

export function checkRecipeSelection(count: number, rules: PlannerRules): SelectionCheck {
  if (count < rules.minRecipes) {
    return {
      ok: false,
      reason: 'poucas',
      message: `Escolha pelo menos ${rules.minRecipes} receitas (faltam ${rules.minRecipes - count}).`,
    };
  }
  if (count > rules.maxRecipes) {
    return { ok: false, reason: 'muitas', message: `Escolha no máximo ${rules.maxRecipes} receitas.` };
  }
  return { ok: true };
}

/** Adiciona ou remove uma receita, respeitando o limite máximo. Devolve a nova lista. */
export function toggleRecipe(selected: ID[], recipeId: ID, rules: PlannerRules): ID[] {
  if (selected.includes(recipeId)) return selected.filter((id) => id !== recipeId);
  if (selected.length >= rules.maxRecipes) return selected;
  return [...selected, recipeId];
}

/** Ao remover receitas da seleção, limpa referências nas etapas seguintes. */
export function pruneWeek(week: PlannerWeek): PlannerWeek {
  const keep = new Set(week.recipeIds);
  const prepStatus: Record<ID, PrepStatus> = {};
  for (const [id, status] of Object.entries(week.prepStatus)) if (keep.has(id)) prepStatus[id] = status;
  const days = { ...week.days };
  for (const d of WEEK_DAYS) days[d] = { ...days[d], recipeIds: days[d].recipeIds.filter((id) => keep.has(id)) };
  return { ...week, prepStatus, days };
}

export type AddRecipeResult = 'adicionada' | 'ja-existe' | 'limite' | 'somente-leitura';

/** Inclui uma receita numa semana (botão "Adicionar ao Planejador" da receita). */
export function addRecipeToWeek(
  week: PlannerWeek,
  recipeId: ID,
  rules: PlannerRules,
): { result: AddRecipeResult; week: PlannerWeek } {
  if (week.status === 'arquivado') return { result: 'somente-leitura', week };
  if (week.recipeIds.includes(recipeId)) return { result: 'ja-existe', week };
  if (week.recipeIds.length >= rules.maxRecipes) return { result: 'limite', week };
  return { result: 'adicionada', week: { ...week, recipeIds: [...week.recipeIds, recipeId] } };
}

/** Item personalizado de um dia: aparado, 1 a 60 letras, sem repetir, dentro do limite. */
export function addCustomItem(
  week: PlannerWeek,
  day: (typeof WEEK_DAYS)[number],
  text: string,
  rules: PlannerRules,
): { ok: true; week: PlannerWeek } | { ok: false; message: string } {
  const value = text.trim().replace(/\s+/g, ' ');
  const current = week.days[day].customItems;
  if (!value) return { ok: false, message: 'Escreva o nome do item.' };
  if (value.length > 60) return { ok: false, message: 'Use no máximo 60 letras.' };
  if (current.some((c) => c.toLocaleLowerCase('pt-BR') === value.toLocaleLowerCase('pt-BR')))
    return { ok: false, message: 'Este item já está neste dia.' };
  if (current.length >= rules.maxCustomPerDay)
    return { ok: false, message: `No máximo ${rules.maxCustomPerDay} itens próprios por dia.` };
  return { ok: true, week: { ...week, days: { ...week.days, [day]: { ...week.days[day], customItems: [...current, value] } } } };
}

/** Segunda-feira seguinte (AAAA-MM-DD, horário local). */
export function nextMonday(from: Date): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const diff = (8 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + diff);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** "2026-12-14" → "Semana de 14/12". */
export function weekTitle(weekStart: string): string {
  const [, m, d] = weekStart.split('-');
  return `Semana de ${d}/${m}`;
}

export function canAdvance(step: number, week: PlannerWeek, rules: PlannerRules): SelectionCheck {
  switch (step) {
    case 1:
      return checkRecipeSelection(week.recipeIds.length, rules);
    case 2: {
      const missing = week.recipeIds.filter((id) => !week.prepStatus[id]).length;
      return missing === 0
        ? { ok: true }
        : { ok: false, reason: 'poucas', message: `Indique o preparo de ${missing} receita(s).` };
    }
    case 3: {
      const empty = WEEK_DAYS.filter((d) => week.days[d].recipeIds.length === 0).length;
      return empty === 0
        ? { ok: true }
        : { ok: false, reason: 'poucas', message: `Ainda há ${empty} dia(s) sem receita.` };
    }
    default:
      return { ok: true };
  }
}

export interface ShoppingItem {
  ingredientId: ID;
  name: string;
  /** Quantidades somadas por unidade, ex.: { xic: 2.5, un: 3 }. */
  quantities: Record<string, number>;
  recipeIds: ID[];
}

/**
 * Ingredientes necessários: apenas das receitas marcadas como "preparar".
 * Retorna a lista completa (para a etapa 5) — use `buildShoppingList` para
 * descontar o que já há em casa.
 */
export function aggregateIngredients(week: PlannerWeek, recipes: PlannerRecipeLike[]): ShoppingItem[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const items = new Map<ID, ShoppingItem>();
  for (const recipeId of week.recipeIds) {
    if (week.prepStatus[recipeId] !== 'preparar') continue;
    const recipe = byId.get(recipeId);
    if (!recipe) continue;
    for (const ing of recipe.ingredients) {
      const item =
        items.get(ing.ingredientId) ??
        ({ ingredientId: ing.ingredientId, name: ing.name, quantities: {}, recipeIds: [] } as ShoppingItem);
      if (ing.quantity != null && ing.unitId) {
        item.quantities[ing.unitId] = round2((item.quantities[ing.unitId] ?? 0) + ing.quantity);
      }
      if (!item.recipeIds.includes(recipeId)) item.recipeIds.push(recipeId);
      items.set(ing.ingredientId, item);
    }
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function buildShoppingList(week: PlannerWeek, recipes: PlannerRecipeLike[]): ShoppingItem[] {
  const pantry = new Set(week.pantryIngredientIds);
  return aggregateIngredients(week, recipes).filter((i) => !pantry.has(i.ingredientId));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.33': '⅓', '0.5': '½', '0.66': '⅔', '0.75': '¾' };

/** Formata 1.5 → "1 ½", 0.33 → "⅓", 2 → "2". */
export function formatQuantity(q: number): string {
  const whole = Math.floor(q);
  const frac = round2(q - whole);
  const fracLabel = FRACTIONS[String(frac)];
  if (frac === 0) return String(whole);
  if (fracLabel) return whole > 0 ? `${whole} ${fracLabel}` : fracLabel;
  return q.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** "2 xíc. + 3 un." ou "a gosto". */
export function quantityLabel(item: ShoppingItem, units: Pick<Unit, 'id' | 'abbreviation'>[]): string {
  const parts = Object.entries(item.quantities).map(
    ([unit, q]) => `${formatQuantity(q)} ${units.find((u) => u.id === unit)?.abbreviation ?? unit}`,
  );
  return parts.length ? parts.join(' + ') : 'a gosto';
}

/** Texto do cardápio + lista de compras, para compartilhar (WhatsApp, e-mail, notas). */
export function plannerShareText(
  week: PlannerWeek,
  recipes: PlannerRecipeLike[],
  sideItems: SideItem[],
  units: Pick<Unit, 'id' | 'abbreviation'>[],
): string {
  const title = (id: ID) => recipes.find((r) => r.id === id)?.title ?? 'Receita';
  const side = (id: ID) => sideItems.find((s) => s.id === id)?.name;
  const lines: string[] = [`🍱 ${week.title}`, '', 'CARDÁPIO'];
  for (const d of WEEK_DAYS) {
    const day = week.days[d];
    const items = [
      ...day.recipeIds.map(title),
      ...day.sideItemIds.map(side).filter((x): x is string => !!x),
      ...day.customItems,
    ];
    lines.push(`${WEEK_DAY_LABELS[d]}: ${items.length ? items.join(', ') : '—'}`);
  }
  const shopping = buildShoppingList(week, recipes);
  lines.push('', 'LISTA DE COMPRAS');
  if (shopping.length === 0) lines.push('Nada a comprar: já tenho tudo em casa.');
  for (const i of shopping) lines.push(`• ${i.name} (${quantityLabel(i, units)})`);
  lines.push('', 'Feito com o Diário da Lancheira');
  return lines.join('\n');
}
