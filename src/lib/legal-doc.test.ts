import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { LEGAL_DOCS, TERMS_VERSION } from '@/content/legal-texts';
import { needsTermsAcceptance } from '@/lib/terms';

import { parseInline, parseLegalMarkdown } from './legal-doc';

describe('textos legais', () => {
  it('lê negrito no meio do texto', () => {
    expect(parseInline('Olá **mundo** e **lua**.')).toEqual([
      { text: 'Olá ', bold: false },
      { text: 'mundo', bold: true },
      { text: ' e ', bold: false },
      { text: 'lua', bold: true },
      { text: '.', bold: false },
    ]);
  });

  it('lê títulos, listas, sublistas e tabelas', () => {
    const blocks = parseLegalMarkdown('# T\n\n## S\n\nTexto\n- a\n  - b\n\n| A | B |\n|---|---|\n| **1** | 2 |');
    expect(blocks.map((b) => b.type)).toEqual(['h1', 'h2', 'p', 'li', 'li', 'table']);
    expect(blocks[4]).toMatchObject({ level: 1 });
    expect(blocks[5]).toEqual({ type: 'table', header: ['A', 'B'], rows: [['1', '2']] });
  });

  it('os textos do app não levam notas internas para o advogado', () => {
    for (const doc of Object.values(LEGAL_DOCS)) {
      expect(doc.md).not.toMatch(/REVISÃO JURÍDICA|Rascunho/);
      expect(parseLegalMarkdown(doc.md)[0].type).toBe('h1');
    }
  });

  it('os textos gerados estão em dia com docs/legal/*.md', () => {
    const script = path.join(__dirname, '../../scripts/gerar-textos-legais.mjs');
    expect(() => execFileSync('node', [script, '--check'], { stdio: 'pipe' })).not.toThrow();
  });
});

describe('aceite dos termos', () => {
  it('pede aceite de quem nunca aceitou ou aceitou uma versão antiga', () => {
    expect(needsTermsAcceptance(null)).toBe(true);
    expect(needsTermsAcceptance('2020-01-01')).toBe(true);
    expect(needsTermsAcceptance(TERMS_VERSION)).toBe(false);
  });
});
