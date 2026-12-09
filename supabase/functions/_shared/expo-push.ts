// Envio de avisos pelo serviço de push da Expo (SERVIDOR APENAS).
// Sem dependências do Deno: testado com o Jest (expo-push.test.ts).
// Docs: https://docs.expo.dev/push-notifications/sending-notifications/

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Limite da Expo por requisição. */
export const EXPO_BATCH = 100;

export interface NotificationRow {
  id: string;
  usuario_id: string;
  tipo: string;
  titulo: string;
  corpo: string;
  dados: Record<string, unknown> | null;
}

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: Record<string, unknown>;
  channelId: 'default';
}

/** Monta as mensagens. Só leva ao aparelho o necessário para abrir a tela certa. */
export function buildMessages(n: NotificationRow, tokens: string[]): PushMessage[] {
  const data: Record<string, unknown> = { notificacao_id: n.id, tipo: n.tipo };
  const postId = n.dados?.publicacao_id;
  if (typeof postId === 'string') data.publicacao_id = postId;
  return tokens.map((to) => ({
    to,
    title: n.titulo.slice(0, 120),
    body: n.corpo.slice(0, 180),
    sound: 'default',
    data,
    channelId: 'default',
  }));
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

interface Ticket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/** Envia e devolve os tokens que a Expo diz não existirem mais (para apagar). */
export async function sendPush(
  messages: PushMessage[],
  opts: { accessToken?: string; fetchFn?: typeof fetch } = {},
): Promise<{ sent: number; invalidTokens: string[]; failed: number }> {
  const doFetch = opts.fetchFn ?? fetch;
  let sent = 0;
  let failed = 0;
  const invalidTokens: string[] = [];
  for (const batch of chunk(messages, EXPO_BATCH)) {
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (opts.accessToken) headers.Authorization = `Bearer ${opts.accessToken}`;
    const res = await doFetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(batch) });
    if (!res.ok) {
      failed += batch.length;
      continue;
    }
    const tickets = ((await res.json()) as { data?: Ticket[] }).data ?? [];
    tickets.forEach((t, i) => {
      if (t.status === 'ok') sent++;
      else {
        failed++;
        if (t.details?.error === 'DeviceNotRegistered') invalidTokens.push(batch[i].to);
      }
    });
  }
  return { sent, invalidTokens, failed };
}

/** Comparação em tempo constante (para o segredo do webhook). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
