// Integração com a RevenueCat (SERVIDOR APENAS).
// Sem dependências do Deno: testado com o Jest (revenuecat.test.ts).
//
// Regra de ouro: o estado da assinatura sempre vem da API da RevenueCat
// (GET /v1/subscribers/{id}, chave secreta), como a própria RevenueCat recomenda
// depois de cada aviso. O conteúdo do aviso só diz QUEM sincronizar.
// Docs: https://www.revenuecat.com/docs/integrations/webhooks
//       https://www.revenuecat.com/docs/api-v1/customer-info-model

export const REVENUECAT_API = 'https://api.revenuecat.com/v1';
/** Identificador do "entitlement" criado no painel da RevenueCat para o Clube. */
export const DEFAULT_ENTITLEMENT = 'clube';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

/** Comparação em tempo constante (não revela o segredo pelo tempo de resposta). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Confere o cabeçalho Authorization configurado no painel da RevenueCat.
 * Aceita o valor puro ou com "Bearer ". Segredo curto demais = recusa (configuração insegura).
 */
export function isAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 24 || !header) return false;
  const got = header.trim();
  return safeEqual(got, secret) || safeEqual(got, `Bearer ${secret}`);
}

export interface WebhookInfo {
  eventId: string;
  type: string;
  /** Contas do app (ids do Supabase) que precisam ser sincronizadas. */
  userIds: string[];
  productId: string | null;
  sandbox: boolean | null;
  occurredAt: string | null;
}

/** Lê o aviso da RevenueCat. Retorna null se o formato for inválido. */
export function parseWebhook(body: unknown): WebhookInfo | null {
  const ev = (body as { event?: Record<string, unknown> } | null)?.event;
  if (!ev || typeof ev !== 'object') return null;
  const eventId = ev.id;
  const type = ev.type;
  if (typeof eventId !== 'string' || !eventId || eventId.length > 200) return null;
  if (typeof type !== 'string' || !type || type.length > 60) return null;

  const ids = new Set<string>();
  const add = (v: unknown) => {
    if (isUuid(v)) ids.add(v.toLowerCase());
  };
  if (type === 'TRANSFER') {
    // Assinatura passou de uma conta para outra: sincroniza as duas.
    for (const v of asArray(ev.transferred_from)) add(v);
    for (const v of asArray(ev.transferred_to)) add(v);
  } else {
    // O app sempre se identifica com o id do Supabase (Purchases.logIn).
    if (isUuid(ev.app_user_id)) add(ev.app_user_id);
    else add(ev.original_app_user_id);
  }

  const ts = typeof ev.event_timestamp_ms === 'number' ? new Date(ev.event_timestamp_ms) : null;
  return {
    eventId,
    type,
    userIds: [...ids].slice(0, 5),
    productId: typeof ev.product_id === 'string' ? ev.product_id.slice(0, 200) : null,
    sandbox: typeof ev.environment === 'string' ? ev.environment === 'SANDBOX' : null,
    occurredAt: ts && !Number.isNaN(ts.getTime()) ? ts.toISOString() : null,
  };
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

// ---------------------------------------------------------------------------
// Estado da assinatura a partir da resposta da RevenueCat
// ---------------------------------------------------------------------------

export type SubscriptionStatus = 'ativa' | 'em_recuperacao' | 'cancelada_ate_fim' | 'expirada';
export type StoreName = 'apple' | 'google' | 'teste' | 'outra';

/** Mesmo formato esperado por public.servico_sincronizar_assinatura (p_dados). */
export interface SubscriptionData {
  status: SubscriptionStatus;
  loja: StoreName;
  produto_id: string;
  sandbox: boolean;
  periodo_inicio: string | null;
  expira_em: string | null;
  carencia_ate: string | null;
  acesso_ate: string;
  renovacao_automatica: boolean;
  problema_pagamento_em: string | null;
  cancelada_em: string | null;
  reembolsada_em: string | null;
  gerenciar_url: string | null;
  primeira_compra_em: string | null;
}

interface RcEntitlement {
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  product_identifier?: string;
  purchase_date?: string | null;
}
interface RcSubscription {
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  purchase_date?: string | null;
  original_purchase_date?: string | null;
  store?: string;
  is_sandbox?: boolean;
  unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null;
  refunded_at?: string | null;
}
export interface RcSubscriberResponse {
  subscriber?: {
    entitlements?: Record<string, RcEntitlement>;
    subscriptions?: Record<string, RcSubscription>;
    management_url?: string | null;
  };
}

/** Acesso vitalício não é vendido; se aparecer, vale por 100 anos (sem data infinita no app). */
const LIFETIME_MS = 100 * 365 * 24 * 3600 * 1000;

export function storeName(store: string | undefined): StoreName {
  switch (store) {
    case 'app_store':
    case 'mac_app_store':
      return 'apple';
    case 'play_store':
      return 'google';
    case 'test_store':
      return 'teste';
    default:
      return 'outra';
  }
}

const toIso = (v: string | null | undefined): string | null => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/**
 * Calcula o estado oficial. Retorna null quando a pessoa não tem (nem teve) o
 * direito do Clube na RevenueCat — o banco então marca como expirada, se existir.
 */
export function deriveSubscription(
  res: RcSubscriberResponse,
  entitlementId: string = DEFAULT_ENTITLEMENT,
  now: Date = new Date(),
): SubscriptionData | null {
  const ent = res.subscriber?.entitlements?.[entitlementId];
  if (!ent || !ent.product_identifier) return null;

  const product = ent.product_identifier;
  const subs = res.subscriber?.subscriptions ?? {};
  // No Google Play o id pode vir como "produto:plano-base".
  const sub: RcSubscription = subs[product] ?? subs[product.split(':')[0]] ?? {};

  const expira = toIso(ent.expires_date ?? sub.expires_date);
  const carencia = toIso(ent.grace_period_expires_date ?? sub.grace_period_expires_date);
  const acessoMs = Math.max(
    expira ? Date.parse(expira) : now.getTime() + LIFETIME_MS,
    carencia ? Date.parse(carencia) : 0,
  );
  const acesso = new Date(acessoMs).toISOString();
  const reembolso = toIso(sub.refunded_at);
  const cancelada = toIso(sub.unsubscribe_detected_at);
  const problema = toIso(sub.billing_issues_detected_at);

  let status: SubscriptionStatus;
  if (acessoMs <= now.getTime()) status = 'expirada';
  else if (problema) status = 'em_recuperacao';
  else if (cancelada) status = 'cancelada_ate_fim';
  else status = 'ativa';

  const mgmt = res.subscriber?.management_url;
  return {
    status,
    loja: storeName(sub.store),
    produto_id: product.slice(0, 200),
    sandbox: sub.is_sandbox === true,
    periodo_inicio: toIso(sub.purchase_date ?? ent.purchase_date),
    expira_em: expira,
    carencia_ate: carencia,
    acesso_ate: acesso,
    renovacao_automatica: status !== 'expirada' && !cancelada && !reembolso,
    problema_pagamento_em: problema,
    cancelada_em: cancelada,
    reembolsada_em: reembolso,
    gerenciar_url: typeof mgmt === 'string' && mgmt.startsWith('https://') ? mgmt.slice(0, 500) : null,
    primeira_compra_em: toIso(sub.original_purchase_date),
  };
}

export class RevenueCatError extends Error {
  constructor(public readonly status: number) {
    super(`revenuecat_${status}`);
  }
}

/** Consulta a pessoa na RevenueCat com a chave SECRETA (nunca vai para o app). */
export async function fetchSubscriber(
  appUserId: string,
  secretKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<RcSubscriberResponse> {
  const res = await fetchFn(`${REVENUECAT_API}/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { Authorization: `Bearer ${secretKey}`, Accept: 'application/json' },
  });
  if (!res.ok) throw new RevenueCatError(res.status);
  return (await res.json()) as RcSubscriberResponse;
}

/**
 * Apaga a pessoa na RevenueCat (exclusão de conta / LGPD). 404 = já não existia: tudo certo.
 * Não cancela a assinatura na loja: isso só a própria pessoa faz na App Store ou no Google Play.
 * Docs: https://www.revenuecat.com/docs/api-v1#tag/customers/operation/delete-subscriber
 */
export async function deleteSubscriber(
  appUserId: string,
  secretKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<'apagado' | 'inexistente'> {
  const res = await fetchFn(`${REVENUECAT_API}/subscribers/${encodeURIComponent(appUserId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${secretKey}`, Accept: 'application/json' },
  });
  if (res.status === 404) return 'inexistente';
  if (!res.ok) throw new RevenueCatError(res.status);
  return 'apagado';
}
