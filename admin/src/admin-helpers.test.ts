import { describe, expect, it } from 'vitest';

import {
  actionLabel,
  detailsSummary,
  groupConfigs,
  validateConfigValue,
  validateNotification,
  validatePlannerRules,
  validateSideItemName,
  newVideoCoverPath,
  videoCoverPathFromUrl,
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

describe('regras do Planejador', () => {
  it('aceita valores válidos e recusa os inválidos', () => {
    expect(validatePlannerRules({ min: 2, max: 5, maxCustom: 5 })).toBeNull();
    expect(validatePlannerRules({ min: 5, max: 5, maxCustom: 0 })).toBeNull();
    expect(validatePlannerRules({ min: 6, max: 5, maxCustom: 1 })).toMatch(/maior/);
    expect(validatePlannerRules({ min: 0, max: 5, maxCustom: 1 })).toMatch(/entre 1 e 10/);
    expect(validatePlannerRules({ min: 1, max: 11, maxCustom: 1 })).toMatch(/entre 1 e 10/);
    expect(validatePlannerRules({ min: 1, max: 2, maxCustom: 11 })).toMatch(/0 a 10/);
    expect(validatePlannerRules({ min: 1.5, max: 2, maxCustom: 1 })).toMatch(/inteiros/);
    expect(validatePlannerRules({ min: NaN, max: 2, maxCustom: 1 })).toMatch(/inteiros/);
  });

  it('valida o nome do item de acompanhamento', () => {
    expect(validateSideItemName('Pera')).toBeNull();
    expect(validateSideItemName(' a ')).not.toBeNull();
    expect(validateSideItemName('x'.repeat(41))).not.toBeNull();
  });

  it('mostra nomes amigáveis na auditoria', () => {
    expect(actionLabel('regras_planejador_alteradas')).toBe('Regras do Planejador alteradas');
  });
});

describe('capa única dos vídeos', () => {
  const base = 'https://abc.supabase.co/storage/v1/object/public/receitas';
  it('gera o caminho dentro de capas/videos/', () => {
    expect(newVideoCoverPath(123)).toBe('capas/videos/123.jpg');
  });
  it('recupera o caminho a partir do endereço público', () => {
    expect(videoCoverPathFromUrl(`${base}/capas/videos/123.jpg`, base)).toBe('capas/videos/123.jpg');
    expect(videoCoverPathFromUrl(`${base}/capas/videos/123.jpg`, `${base}/`)).toBe('capas/videos/123.jpg');
  });
  it('ignora endereços de fora da pasta ou de outro site', () => {
    expect(videoCoverPathFromUrl(`${base}/capas/receita-1/1.jpg`, base)).toBeNull();
    expect(videoCoverPathFromUrl('https://outro.site/capas/videos/1.jpg', base)).toBeNull();
    expect(videoCoverPathFromUrl(`${base}/capas/videos/../receita/1.jpg`, base)).toBeNull();
    expect(videoCoverPathFromUrl('', base)).toBeNull();
  });
});
