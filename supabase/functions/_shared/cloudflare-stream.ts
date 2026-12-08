// Cloudflare Stream — chamadas usadas pelas Edge Functions (SERVIDOR APENAS).
//
// Este arquivo não usa nada específico do Deno: as credenciais entram como
// parâmetro, o que permite testá-lo com o Jest (cloudflare-stream.test.ts).
// O token de API nunca é devolvido a quem chamou a função.
//
// A conta Cloudflare é compartilhada com outro produto (área de membros). Por isso
// todo vídeo enviado por este app recebe um nome com prefixo próprio, e o app só
// apaga vídeos que tenham esse prefixo — nunca um vídeo de outro produto.

export const CF_API = 'https://api.cloudflare.com/client/v4';

/** Prefixo do nome dos vídeos criados por este app na Cloudflare. */
export const APP_VIDEO_PREFIX = 'diario-app:receita:';

/** Limite da Cloudflare para envio de um arquivo (30 GB). */
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024 * 1024;

/** Duração máxima aceita para vídeos de receita (1 hora). */
export const MAX_DURATION_SECONDS = 60 * 60;

export const VIDEO_ID_RE = /^[A-Za-z0-9]{8,64}$/;

export interface StreamCredentials {
  accountId: string;
  apiToken: string;
}

export interface StreamVideo {
  uid: string;
  duration?: number;
  readyToStream?: boolean;
  requireSignedURLs?: boolean;
  status?: { state?: string; errorReasonText?: string };
  meta?: Record<string, unknown>;
}

export type VideoStatus = 'pendente' | 'pronto' | 'erro';

type Fetch = typeof fetch;

export class StreamError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    /** Código de erro da Cloudflare (ex.: 10000 = autenticação), quando houver. Não é segredo. */
    readonly cfCode: number | null = null,
  ) {
    super(message);
  }
}

/** Primeiro código de erro da resposta da Cloudflare, sem expor nada além do número. */
async function errorCode(res: Response): Promise<number | null> {
  try {
    const body = (await res.clone().json()) as { errors?: { code?: unknown }[] };
    const code = body?.errors?.[0]?.code;
    return typeof code === 'number' ? code : null;
  } catch {
    return null;
  }
}

/** Dica em português para a equipe, a partir do status/código da Cloudflare. */
export function streamErrorHint(httpStatus: number, cfCode: number | null): string {
  if (cfCode === 10000 || httpStatus === 401 || httpStatus === 403) {
    return 'Token sem permissão para esta conta: confira se o token tem Stream: Edit e se o CLOUDFLARE_ACCOUNT_ID é da mesma conta.';
  }
  if (httpStatus === 404 || cfCode === 7003 || cfCode === 7000) {
    return 'Conta não encontrada: confira o CLOUDFLARE_ACCOUNT_ID.';
  }
  if (httpStatus === 400) return 'A Cloudflare recusou o pedido (dados do envio).';
  if (httpStatus === 429) return 'Muitos pedidos à Cloudflare; aguarde um pouco.';
  if (httpStatus >= 500) return 'A Cloudflare está instável; tente de novo em instantes.';
  return 'Resposta inesperada da Cloudflare.';
}

export function appVideoName(receitaId: string): string {
  return `${APP_VIDEO_PREFIX}${receitaId}`;
}

/** O vídeo foi criado por este app (pode ser apagado por ele)? */
export function isAppVideo(video: Pick<StreamVideo, 'meta'> | null | undefined): boolean {
  const name = video?.meta?.name;
  return typeof name === 'string' && name.startsWith(APP_VIDEO_PREFIX);
}

/** Converte a situação da Cloudflare para a situação guardada em receita_videos. */
export function mapStatus(video: StreamVideo): VideoStatus {
  const state = video.status?.state ?? '';
  if (state === 'error') return 'erro';
  if (video.readyToStream || state === 'ready') return 'pronto';
  return 'pendente';
}

/** Duração em segundos inteiros, ou null enquanto a Cloudflare ainda não sabe (-1). */
export function durationSeconds(video: StreamVideo): number | null {
  const d = video.duration;
  return typeof d === 'number' && Number.isFinite(d) && d > 0 ? Math.max(1, Math.round(d)) : null;
}

function b64(value: string): string {
  return btoa(unescape(encodeURIComponent(value)));
}

/** Cabeçalho Upload-Metadata do protocolo TUS (chave + valor em base64). */
export function tusMetadata(receitaId: string, maxDurationSeconds = MAX_DURATION_SECONDS): string {
  return [
    'requiresignedurls',
    `maxdurationseconds ${b64(String(maxDurationSeconds))}`,
    `name ${b64(appVideoName(receitaId))}`,
  ].join(',');
}

async function cfJson<T>(creds: StreamCredentials, path: string, init: RequestInit, doFetch: Fetch): Promise<T> {
  const res = await doFetch(`${CF_API}/accounts/${creds.accountId}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${creds.apiToken}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  let body: { success?: boolean; result?: T } | null = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok || !body?.success) {
    const code = (body as { errors?: { code?: unknown }[] } | null)?.errors?.[0]?.code;
    throw new StreamError('cloudflare_request_failed', res.status, typeof code === 'number' ? code : null);
  }
  return body.result as T;
}

/**
 * Cria um envio TUS (que retoma se a conexão cair) direto do navegador para a
 * Cloudflare. O vídeo já nasce exigindo link assinado.
 */
export async function createTusUpload(
  creds: StreamCredentials,
  receitaId: string,
  sizeBytes: number,
  doFetch: Fetch = fetch,
): Promise<{ uploadUrl: string; videoId: string }> {
  const res = await doFetch(`${CF_API}/accounts/${creds.accountId}/stream?direct_user=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.apiToken}`,
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(sizeBytes),
      'Upload-Metadata': tusMetadata(receitaId),
    },
  });
  const uploadUrl = res.headers.get('Location');
  const videoId = res.headers.get('stream-media-id');
  if (!res.ok || !uploadUrl || !videoId || !VIDEO_ID_RE.test(videoId)) {
    throw new StreamError('cloudflare_upload_failed', res.status, res.ok ? null : await errorCode(res));
  }
  return { uploadUrl, videoId };
}

/** Busca o vídeo na Cloudflare. Devolve null se ele não existe. */
export async function getVideo(
  creds: StreamCredentials,
  videoId: string,
  doFetch: Fetch = fetch,
): Promise<StreamVideo | null> {
  try {
    return await cfJson<StreamVideo>(creds, `/stream/${videoId}`, { method: 'GET' }, doFetch);
  } catch (e) {
    if (e instanceof StreamError && e.httpStatus === 404) return null;
    throw e;
  }
}

/** Apaga o vídeo na Cloudflare. Vídeo já inexistente conta como sucesso. */
export async function deleteVideo(creds: StreamCredentials, videoId: string, doFetch: Fetch = fetch): Promise<void> {
  const res = await doFetch(`${CF_API}/accounts/${creds.accountId}/stream/${videoId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${creds.apiToken}` },
  });
  if (!res.ok && res.status !== 404) throw new StreamError('cloudflare_delete_failed', res.status, await errorCode(res));
}
