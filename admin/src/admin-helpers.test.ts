import { describe, expect, it } from 'vitest';

import {
  actionLabel,
  detailsSummary,
  groupConfigs,
  validateConfigValue,
  validateNotification,
  type ConfigRow,
} from './admin-helpers';

describe('validação das configurações', () => {
  it('aceita booleano e recusa texto em chave liga/desliga', () => {
    expect(validateConfigValue('booleano', true)).toBeNull();
    expect(validateConfigValue('booleano', 'sim')).not.toBeNull();
  });
  it('limita tamanho do texto', () => {
    expect(validateConfigValue('texto', 'a'.repeat(200))).toBeNull();
    expect(validateConfigValue('texto', 'a'.repeat(201))).toMatch(/200/);
    expect(validateConfigValue('texto_longo', 'a'.repeat(1000))).toBeNull();
  });
  it('valida e-mail e link, aceitando vazio', () => {
    expect(validateConfigValue('email', '')).toBeNull();
    expect(validateConfigValue('email', 'oi@lancheira.com.br')).toBeNull();
    expect(validateConfigValue('email', 'oi@')).not.toBeNull();
    expect(validateConfigValue('url', 'https://instagram.com/x')).toBeNull();
    expect(validateConfigValue('url', 'http://instagram.com/x')).not.toBeNull();
    expect(validateConfigValue('url', 'javascript:alert(1)')).not.toBeNull();
  });
});

describe('agrupamento das configurações', () => {
  it('mantém a ordem do banco e agrupa por grupo', () => {
    const base = { rotulo: '', ajuda: '', tipo: 'texto' as const, valor: '', publica: true, atualizado_em: '' };
    const rows: ConfigRow[] = [
      { ...base, chave: 'b.x', grupo: 'B', ordem: 20 },
      { ...base, chave: 'a.y', grupo: 'A', ordem: 11 },
      { ...base, chave: 'a.x', grupo: 'A', ordem: 10 },
    ];
    const g = groupConfigs(rows);
    expect(g.map((x) => x.grupo)).toEqual(['A', 'B']);
    expect(g[0].itens.map((x) => x.chave)).toEqual(['a.x', 'a.y']);
  });
});

describe('notificações', () => {
  it('exige título e e-mail quando é para uma pessoa', () => {
    expect(validateNotification('Oi', '', 'todos', '')).toHaveProperty('titulo');
    expect(validateNotification('Novidade', '', 'todos', '')).toEqual({});
    expect(validateNotification('Novidade', '', 'pessoa', 'x')).toHaveProperty('email');
    expect(validateNotification('Novidade', 'a'.repeat(501), 'todos', '')).toHaveProperty('corpo');
  });
});

describe('auditoria', () => {
  it('traduz ações conhecidas e não quebra com desconhecidas', () => {
    expect(actionLabel('papel_concedido')).toBe('Papel concedido');
    expect(actionLabel('algo_novo')).toBe('algo novo');
  });
  it('resume detalhes', () => {
    expect(detailsSummary({ papel: 'editor' })).toBe('papel: editor');
    expect(detailsSummary(null)).toBe('');
  });
});
