/**
 * Regras e textos da Comunidade usados pelas telas e serviços.
 * As regras de verdade estão no banco (migração 7); aqui ficam só as
 * mensagens amigáveis e validações antecipadas para não gastar uma chamada.
 */
import type { PostKind, ReportReason } from '@/domain/models';

export const COMMUNITY_LIMITS = {
  postMin: 3,
  postMax: 2000,
  commentMax: 1000,
  photosMax: 3,
  linksMax: 2,
  reportDetailsMax: 500,
  /** Lado maior da foto depois de reduzida no aparelho. */
  photoMaxSide: 1600,
  photoQuality: 0.8,
} as const;

export const POST_KINDS: PostKind[] = ['relato', 'pergunta', 'dica', 'minha-receita'];

const KIND_TO_DB: Record<PostKind, string> = {
  relato: 'relato',
  pergunta: 'pergunta',
  dica: 'dica',
  'minha-receita': 'minha_receita',
};

export function kindToDb(kind: PostKind): string {
  return KIND_TO_DB[kind];
}

export function kindFromDb(value: string): PostKind {
  const found = POST_KINDS.find((k) => KIND_TO_DB[k] === value);
  return found ?? 'relato';
}

export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'spam', label: 'Propaganda ou spam' },
  { id: 'ofensivo', label: 'Ofensivo ou desrespeitoso' },
  { id: 'inadequado', label: 'Expõe criança ou dados pessoais' },
  { id: 'perigoso', label: 'Informação perigosa para a saúde' },
  { id: 'outro', label: 'Outro motivo' },
];

export function countLinks(text: string): number {
  return (text.match(/(https?:\/\/|www\.)/gi) ?? []).length;
}

/** Validação antecipada do texto. Devolve a mensagem de erro ou null. */
export function validatePostText(text: string, min: number = COMMUNITY_LIMITS.postMin, max: number = COMMUNITY_LIMITS.postMax) {
  const t = text.trim();
  if (t.length < min) return min <= 1 ? 'Escreva alguma coisa.' : `Escreva pelo menos ${min} caracteres.`;
  if (t.length > max) return `Use no máximo ${max} caracteres.`;
  if (countLinks(t) > COMMUNITY_LIMITS.linksMax) return `Use no máximo ${COMMUNITY_LIMITS.linksMax} links.`;
  return null;
}

/** Traduz o erro do banco (códigos da migração 7) para uma mensagem amigável. */
export function communityErrorMessage(raw: string | undefined | null, fallback: string): string {
  const m = raw ?? '';
  if (m.includes('requer_clube')) return 'Publicar, comentar e curtir é um benefício do Clube.';
  if (m.includes('conta_suspensa')) return 'Sua participação na comunidade está pausada pela moderação.';
  if (m.includes('limite_excedido')) return 'Você atingiu o limite por agora. Tente de novo mais tarde.';
  if (m.includes('publicacao_repetida')) return 'Você já publicou este mesmo texto hoje.';
  if (m.includes('foto_invalida')) return 'Uma das fotos não pôde ser usada. Escolha as fotos de novo.';
  if (m.includes('nao_encontrado')) return 'Não encontramos este conteúdo. Ele pode ter sido removido.';
  if (m.includes('próprio conteúdo')) return 'Não é possível denunciar o próprio conteúdo.';
  const invalid = /dados_invalidos:\s*(.+)$/.exec(m);
  if (invalid) {
    const detail = invalid[1].trim();
    if (/^(alvo|perfil|finalidade|aparelho|receita)$/.test(detail)) return fallback;
    return detail.charAt(0).toUpperCase() + detail.slice(1) + '.';
  }
  return fallback;
}

/** Mensagem para as respostas da função de envio de fotos. */
export function photoUploadErrorMessage(code: string | undefined | null): string {
  switch (code) {
    case 'too_large':
      return 'A foto é grande demais (máximo 5 MB).';
    case 'unsupported_type':
      return 'Formato não aceito. Use fotos JPG ou PNG.';
    case 'corrupt':
    case 'bad_dimensions':
      return 'Não conseguimos ler esta foto. Escolha outra.';
    case 'rate_limited':
      return 'Você enviou muitas fotos hoje. Tente amanhã.';
    case 'requires_club':
      return 'Enviar fotos na comunidade é um benefício do Clube.';
    case 'suspended':
      return 'Sua participação na comunidade está pausada pela moderação.';
    case 'not_authenticated':
      return 'Sua sessão expirou. Entre de novo.';
    default:
      return 'Não foi possível enviar a foto. Verifique a conexão e tente novamente.';
  }
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  return letters.toUpperCase() || '?';
}

/** Tamanho final mantendo a proporção, sem nunca aumentar a foto. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: maxSide, height: maxSide };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Decodifica base64 em bytes (sem dependências; usa atob do Hermes/navegador). */
export function base64ToBytes(b64: string): Uint8Array {
  const bin = globalThis.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
