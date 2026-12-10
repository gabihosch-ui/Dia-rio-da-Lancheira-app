import type { RecipeCategory } from '@/domain/models';

/**
 * Categorias que aparecem como atalhos na tela de Receitas, nesta ordem.
 * As demais categorias continuam no banco e no painel; só não viram atalho no app.
 */
export const VISIBLE_RECIPE_CATEGORIES = ['Pães', 'Bolinhos', 'Salgados', 'Doces', 'Sem glúten'] as const;

/** Compara nomes sem diferenciar maiúsculas, acentos e espaços extras. */
function normalize(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

/** Mantém só as categorias da lista acima, na ordem da lista. */
export function pickVisibleCategories(categories: readonly RecipeCategory[]): RecipeCategory[] {
  const order = VISIBLE_RECIPE_CATEGORIES.map(normalize);
  return categories
    .filter((c) => order.includes(normalize(c.name)))
    .sort((a, b) => order.indexOf(normalize(a.name)) - order.indexOf(normalize(b.name)));
}
