import { supabase } from './supabase';

/** Vídeo da receita como o painel guarda no formulário. */
export interface VideoInfo {
  provider_video_id: string;
  status: 'pendente' | 'pronto' | 'erro';
  duracao_segundos: number | null;
}

const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|avi|webm|mpg|mpeg|wmv|3gp|mts|m2ts)$/i;

/** Limite da Cloudflare para um arquivo (30 GB). */
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024 * 1024;

/** Envio TUS em partes de 50 MB (precisa ser múltiplo de 256 KB). */
export const TUS_CHUNK_BYTES = 50 * 1024 * 1024;

export function checkVideoFile(file: { name: string; type: string; size: number }): string | null {
  if (!file.type.toLowerCase().startsWith('video/') && !VIDEO_EXT.test(file.name)) {
    return 'Escolha um arquivo de vídeo (MP4, MOV ou similar).';
  }
  if (file.size <= 0) return 'O arquivo está vazio.';
  if (file.size > MAX_VIDEO_BYTES) return 'O arquivo passa de 30 GB, o limite da Cloudflare.';
  return null;
}

export function formatSeconds(s: number | null): string {
  if (!s || s <= 0) return '';
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m ? `${m} min${r ? ` ${r} s` : ''}` : `${r} s`;
}

export function videoLabel(v: VideoInfo | null): string {
  if (!v) return 'Sem vídeo';
  if (v.status === 'pronto') {
    const d = formatSeconds(v.duracao_segundos);
    return `Pronto para assistir${d ? ` · ${d}` : ''}`;
  }
  if (v.status === 'erro') return 'A Cloudflare não conseguiu processar este vídeo';
  return 'Processando na Cloudflare';
}

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Sua sessão expirou. Entre de novo.',
  access_denied: 'Você não tem permissão para mexer nos vídeos.',
  recipe_not_found: 'Receita não encontrada. Recarregue a página.',
  video_provider_not_configured:
    'A Cloudflare ainda não está configurada no servidor (faltam os segredos CLOUDFLARE_*).',
  video_provider_error: 'A Cloudflare não respondeu como esperado. Tente de novo em instantes.',
  video_not_found: 'Nenhum vídeo com este ID foi encontrado na Cloudflare.',
  video_not_protected:
    'Este vídeo está público na Cloudflare. Ative “Require signed URLs” nele antes de vincular.',
  video_unavailable: 'Esta receita não tem vídeo.',
  video_in_use: 'Este vídeo está em uso pela receita.',
  file_too_large: 'O arquivo passa de 30 GB, o limite da Cloudflare.',
  invalid_request: 'Pedido inválido. Recarregue a página.',
};

export function videoErrorMessage(
  code: string | null | undefined,
  detail?: { http?: number; codigo?: number | null; dica?: string },
): string {
  const base = (code && MESSAGES[code]) || 'Não foi possível concluir. Tente novamente.';
  if (!detail?.http) return base;
  const tech = `Cloudflare HTTP ${detail.http}${detail.codigo ? `, código ${detail.codigo}` : ''}`;
  return detail.dica ? `${detail.dica} (${tech})` : `${base} (${tech})`;
}

export class VideoAdminError extends Error {}

/** Chama a Edge Function video-admin e traduz o erro para uma mensagem amigável. */
export async function videoAdmin<T>(acao: string, params: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('video-admin', { body: { acao, ...params } });
  if (!error) return data as T;
  let code: string | undefined;
  let detail: { http?: number; codigo?: number | null; dica?: string } | undefined;
  const ctx = (error as { context?: unknown }).context;
  if (ctx instanceof Response) {
    try {
      const body = (await ctx.json()) as { error?: string; detalhe?: typeof detail };
      code = body.error;
      detail = body.detalhe;
    } catch {
      code = undefined;
    }
  }
  throw new VideoAdminError(videoErrorMessage(code, detail));
}
