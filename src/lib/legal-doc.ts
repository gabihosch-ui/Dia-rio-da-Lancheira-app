/**
 * Lê os textos legais (subconjunto simples de Markdown gerado a partir de docs/legal/*.md)
 * em blocos para a tela. Suporta: títulos (#, ##), parágrafos, listas (- e sublista),
 * tabelas simples e **negrito**.
 */
export type Span = { text: string; bold: boolean };

export type LegalBlock =
  | { type: 'h1' | 'h2' | 'p'; spans: Span[] }
  | { type: 'li'; spans: Span[]; level: 0 | 1 }
  | { type: 'table'; header: string[]; rows: string[][] };

export function parseInline(text: string): Span[] {
  const spans: Span[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) spans.push({ text: text.slice(last, m.index), bold: false });
    spans.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) spans.push({ text: text.slice(last), bold: false });
  return spans;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim().replace(/\*\*/g, ''));

export function parseLegalMarkdown(md: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (line.startsWith('# ')) blocks.push({ type: 'h1', spans: parseInline(line.slice(2)) });
    else if (line.startsWith('## ')) blocks.push({ type: 'h2', spans: parseInline(line.slice(3)) });
    else if (/^\s*- /.test(line)) {
      blocks.push({ type: 'li', level: /^\s+- /.test(line) ? 1 : 0, spans: parseInline(line.replace(/^\s*- /, '')) });
    } else if (line.startsWith('|')) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      i--;
      const [head, , ...body] = rows;
      blocks.push({ type: 'table', header: cells(head ?? ''), rows: body.map(cells) });
    } else blocks.push({ type: 'p', spans: parseInline(line) });
  }
  return blocks;
}
