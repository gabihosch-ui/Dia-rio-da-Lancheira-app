import { describe, expect, it } from 'vitest';

import { formatarData, receitaEstimada, STATUS_LABEL } from './subscriptions';

describe('assinaturas (painel)', () => {
  it('estima a receita mensal pelo preço do plano', () => {
    expect(receitaEstimada(10)).toMatch(/249,00/);
    expect(receitaEstimada(0)).toMatch(/0,00/);
    expect(receitaEstimada(-3)).toMatch(/0,00/);
  });
  it('formata datas e trata vazio', () => {
    expect(formatarData(null)).toBe('—');
    expect(formatarData('invalida')).toBe('—');
    expect(formatarData('2026-12-09T12:00:00Z')).toBe('09/12/2026');
  });
  it('tem texto para todos os status', () => {
    expect(Object.keys(STATUS_LABEL).sort()).toEqual(['ativa', 'cancelada_ate_fim', 'em_recuperacao', 'expirada']);
  });
});
