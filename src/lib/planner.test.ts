import { createEmptyWeek, demoPlannerRules, demoSideItems } from '@/data/demo/misc';
import { demoRecipes } from '@/data/demo/recipes';

import {
  addCustomItem,
  addRecipeToWeek,
  aggregateIngredients,
  buildShoppingList,
  canAdvance,
  checkRecipeSelection,
  formatQuantity,
  nextMonday,
  plannerShareText,
  pruneWeek,
  toggleRecipe,
  weekTitle,
} from './planner';

const rules = demoPlannerRules;

describe('seleção de receitas (2 a 5)', () => {
  it('exige o mínimo e respeita o máximo', () => {
    expect(checkRecipeSelection(1, rules).ok).toBe(false);
    expect(checkRecipeSelection(2, rules).ok).toBe(true);
    expect(checkRecipeSelection(5, rules).ok).toBe(true);
    expect(checkRecipeSelection(6, rules).ok).toBe(false);
  });

  it('não adiciona além do limite máximo', () => {
    const full = ['a', 'b', 'c', 'd', 'e'];
    expect(toggleRecipe(full, 'f', rules)).toEqual(full);
    expect(toggleRecipe(full, 'a', rules)).toEqual(['b', 'c', 'd', 'e']);
  });
});

describe('pruneWeek', () => {
  it('remove referências a receitas desmarcadas', () => {
    const week = createEmptyWeek('w', '2026-11-16', 't');
    week.recipeIds = ['r1'];
    week.prepStatus = { r1: 'preparar', r2: 'pronta' };
    week.days.seg.recipeIds = ['r1', 'r2'];
    const pruned = pruneWeek(week);
    expect(pruned.prepStatus).toEqual({ r1: 'preparar' });
    expect(pruned.days.seg.recipeIds).toEqual(['r1']);
  });
});

describe('canAdvance', () => {
  it('bloqueia a etapa 2 sem status de preparo', () => {
    const week = createEmptyWeek('w', '2026-11-16', 't');
    week.recipeIds = ['r1', 'r2'];
    week.prepStatus = { r1: 'pronta' };
    expect(canAdvance(2, week, rules).ok).toBe(false);
    week.prepStatus.r2 = 'preparar';
    expect(canAdvance(2, week, rules).ok).toBe(true);
  });
});

describe('lista de compras', () => {
  const week = createEmptyWeek('w', '2026-11-16', 't');
  week.recipeIds = ['r-muffin-banana', 'r-panquequinha', 'r-pao-queijo'];
  week.prepStatus = { 'r-muffin-banana': 'preparar', 'r-panquequinha': 'preparar', 'r-pao-queijo': 'pronta' };

  it('soma ingredientes repetidos e ignora receitas já prontas', () => {
    const items = aggregateIngredients(week, demoRecipes);
    const ovo = items.find((i) => i.ingredientId === 'ovo');
    expect(ovo?.quantities.un).toBe(4);
    expect(items.find((i) => i.ingredientId === 'polvilho-azedo')).toBeUndefined();
  });

  it('desconta o que já há na despensa', () => {
    const list = buildShoppingList({ ...week, pantryIngredientIds: ['ovo'] }, demoRecipes);
    expect(list.find((i) => i.ingredientId === 'ovo')).toBeUndefined();
    expect(list.find((i) => i.ingredientId === 'banana')?.quantities.un).toBe(5);
  });
});

describe('formatQuantity', () => {
  it('usa frações amigáveis', () => {
    expect(formatQuantity(2)).toBe('2');
    expect(formatQuantity(0.5)).toBe('½');
    expect(formatQuantity(1.5)).toBe('1 ½');
    expect(formatQuantity(0.33)).toBe('⅓');
  });
});

describe('adicionar receita a partir da página da receita', () => {
  it('respeita limite, repetição e semana arquivada', () => {
    const week = createEmptyWeek('w', '2026-11-16', 't');
    week.recipeIds = ['a', 'b', 'c', 'd'];
    const r1 = addRecipeToWeek(week, 'e', rules);
    expect(r1.result).toBe('adicionada');
    expect(r1.week.recipeIds).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(addRecipeToWeek(r1.week, 'f', rules).result).toBe('limite');
    expect(addRecipeToWeek(week, 'a', rules).result).toBe('ja-existe');
    expect(addRecipeToWeek({ ...week, status: 'arquivado' }, 'e', rules).result).toBe('somente-leitura');
  });
});

describe('itens próprios por dia', () => {
  it('apara o texto, evita repetição e respeita o limite', () => {
    let week = createEmptyWeek('w', '2026-11-16', 't');
    const first = addCustomItem(week, 'seg', '  Água   de coco ', rules);
    expect(first.ok && first.week.days.seg.customItems).toEqual(['Água de coco']);
    if (!first.ok) return;
    week = first.week;
    expect(addCustomItem(week, 'seg', 'água de coco', rules).ok).toBe(false);
    expect(addCustomItem(week, 'seg', '   ', rules).ok).toBe(false);
    expect(addCustomItem(week, 'seg', 'x'.repeat(61), rules).ok).toBe(false);
    for (const t of ['b', 'c', 'd', 'e']) {
      const r = addCustomItem(week, 'seg', t, rules);
      if (r.ok) week = r.week;
    }
    expect(week.days.seg.customItems).toHaveLength(rules.maxCustomPerDay);
    expect(addCustomItem(week, 'seg', 'f', rules).ok).toBe(false);
    expect(addCustomItem(week, 'ter', 'f', rules).ok).toBe(true);
  });
});

describe('datas da semana', () => {
  it('calcula a próxima segunda e o título', () => {
    expect(nextMonday(new Date(2026, 11, 8))).toBe('2026-12-14'); // terça → segunda seguinte
    expect(nextMonday(new Date(2026, 11, 14))).toBe('2026-12-21'); // segunda → próxima
    expect(nextMonday(new Date(2026, 11, 27))).toBe('2026-12-28'); // domingo → amanhã
    expect(weekTitle('2026-12-14')).toBe('Semana de 14/12');
  });
});

describe('compartilhar', () => {
  it('monta cardápio por dia e lista de compras sem a despensa', () => {
    const week = createEmptyWeek('w', '2026-11-16', 'Semana de 16/11');
    week.recipeIds = ['r-muffin-banana'];
    week.prepStatus = { 'r-muffin-banana': 'preparar' };
    week.days.seg = { recipeIds: ['r-muffin-banana'], sideItemIds: ['f-uva'], customItems: ['Água de coco'] };
    week.pantryIngredientIds = ['ovo'];
    const text = plannerShareText(week, demoRecipes, demoSideItems, [{ id: 'un', abbreviation: 'un.' }]);
    expect(text).toContain('Segunda: Muffin');
    expect(text).toContain('Uva, Água de coco');
    expect(text).toContain('LISTA DE COMPRAS');
    expect(text).not.toMatch(/• Ovo/);
    expect(text).toMatch(/• Banana madura \(3 un\.\)/);
  });
});
