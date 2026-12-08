import { createEmptyWeek } from '@/data/demo/misc';

import { plannerErrorMessage, rowToWeek, weekToPayload, type WeekRow } from './supabase-planner';

describe('conversão entre o banco e o app', () => {
  const row: WeekRow = {
    id: 'p1',
    titulo: 'Semana de 14/12',
    semana_inicio: '2026-12-14',
    status: 'rascunho',
    etapa_atual: 4,
    atualizado_em: '2026-12-08T10:00:00Z',
    planejamento_receitas: [
      { receita_id: 'r2', preparo: null, ordem: 2 },
      { receita_id: 'r1', preparo: 'pronta', ordem: 1 },
    ],
    planejamento_dia_itens: [
      { dia: 'seg', tipo: 'personalizado', receita_id: null, item_id: null, texto: 'Água de coco', ordem: 1 },
      { dia: 'seg', tipo: 'receita', receita_id: 'r1', item_id: null, texto: null, ordem: 1 },
      { dia: 'ter', tipo: 'acompanhamento', receita_id: null, item_id: 'i1', texto: null, ordem: 1 },
    ],
    planejamento_despensa: [{ ingrediente_chave: 'n:ovo' }],
  };

  it('monta a semana a partir das linhas', () => {
    const w = rowToWeek(row);
    expect(w.recipeIds).toEqual(['r1', 'r2']);
    expect(w.prepStatus).toEqual({ r1: 'pronta' });
    expect(w.days.seg).toEqual({ recipeIds: ['r1'], sideItemIds: [], customItems: ['Água de coco'] });
    expect(w.days.ter.sideItemIds).toEqual(['i1']);
    expect(w.days.sex).toEqual({ recipeIds: [], sideItemIds: [], customItems: [] });
    expect(w.pantryIngredientIds).toEqual(['n:ovo']);
    expect(w.currentStep).toBe(4);
  });

  it('ida e volta preserva o conteúdo', () => {
    const p = weekToPayload(rowToWeek(row));
    expect(p.id).toBe('p1');
    expect(p.receitas).toEqual([
      { receita_id: 'r1', preparo: 'pronta' },
      { receita_id: 'r2', preparo: null },
    ]);
    expect(p.dias.seg).toEqual({ receitas: ['r1'], itens: [], personalizados: ['Água de coco'] });
    expect(p.despensa).toEqual(['n:ovo']);
  });

  it('semana nova vai sem id e não envia receita de dia fora da semana', () => {
    const w = createEmptyWeek('', '2026-12-14', 't');
    w.recipeIds = ['a'];
    w.days.seg.recipeIds = ['a', 'fantasma'];
    const p = weekToPayload(w);
    expect(p.id).toBeNull();
    expect(p.dias.seg.receitas).toEqual(['a']);
  });
});

describe('mensagens de erro do servidor', () => {
  it('traduz os códigos para frases simples', () => {
    expect(plannerErrorMessage({ message: 'sem_acesso_clube: o Planejador é um benefício do Clube' })).toMatch(/Clube/);
    expect(plannerErrorMessage({ message: 'limite_receitas: no máximo 5 receitas por semana' })).toBe(
      'no máximo 5 receitas por semana',
    );
    expect(plannerErrorMessage({ message: 'planejamento_incompleto: ainda há dia sem receita' })).toMatch(
      /dia sem receita/,
    );
    expect(plannerErrorMessage({ message: 'qualquer coisa' })).toMatch(/conexão/);
  });
});
