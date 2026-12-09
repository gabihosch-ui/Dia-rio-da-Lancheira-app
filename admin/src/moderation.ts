/** Textos e regras simples da fila de moderação (testados em moderation.test.ts). */

export type AlvoTipo = 'publicacao' | 'comentario' | 'perfil';
export type Moderacao = 'visivel' | 'em_revisao' | 'oculta';
export type StatusDenuncia = 'aberta' | 'procedente' | 'improcedente';

export interface FilaItem {
  alvo_tipo: AlvoTipo;
  alvo_id: string;
  publicacao_id: string | null;
  autor_id: string;
  autor_nome: string | null;
  autor_suspenso_ate: string | null;
  texto: string | null;
  fotos: string[];
  moderacao: Moderacao | null;
  total_denuncias: number;
  motivos: Record<string, number>;
  detalhes: string[] | null;
  primeira_em: string;
  ultima_em: string;
}

export const MOTIVO_LABEL: Record<string, string> = {
  spam: 'Propaganda ou spam',
  ofensivo: 'Ofensivo',
  inadequado: 'Expõe criança ou dados pessoais',
  perigoso: 'Informação perigosa',
  outro: 'Outro',
};

export const ALVO_LABEL: Record<AlvoTipo, string> = {
  publicacao: 'Publicação',
  comentario: 'Comentário',
  perfil: 'Perfil',
};

export const MODERACAO_LABEL: Record<Moderacao, string> = {
  visivel: 'Visível',
  em_revisao: 'Escondida até a análise',
  oculta: 'Oculta pela moderação',
};

/** "Ofensivo (2), Spam (1)" — mais citados primeiro. */
export function motivosResumo(motivos: Record<string, number> | null | undefined): string {
  return Object.entries(motivos ?? {})
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k, n]) => `${MOTIVO_LABEL[k] ?? k} (${n})`)
    .join(', ');
}

/** Valida os dias de suspensão digitados (1 a 365). Devolve o número ou uma mensagem. */
export function parseSuspensionDays(raw: string | null): number | string | null {
  if (raw === null) return null;
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n < 1 || n > 365) return 'Informe de 1 a 365 dias.';
  return n;
}

export function isSuspended(until: string | null, now = Date.now()): boolean {
  return !!until && new Date(until).getTime() > now;
}
