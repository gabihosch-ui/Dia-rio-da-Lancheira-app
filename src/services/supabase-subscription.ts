/**
 * Assinatura no Supabase: o app só LÊ o estado gravado pelo servidor e pode
 * pedir uma nova sincronização (a função consulta a RevenueCat com a chave secreta).
 */
import { FunctionsHttpError } from '@supabase/supabase-js';

import type { StorePlatform, SubscriptionState, SubscriptionView } from '@/domain/models';
import { getSupabase } from '@/lib/supabase';

export type SyncResult = 'ok' | 'not_configured' | 'rate_limited' | 'error';

interface Row {
  status: Exclude<SubscriptionState, 'nenhuma'>;
  loja: StorePlatform | 'outra';
  sandbox: boolean;
  acesso_ate: string;
  expira_em: string | null;
  renovacao_automatica: boolean;
  gerenciar_url: string | null;
}

export const NO_SUBSCRIPTION: SubscriptionView = { state: 'nenhuma', platform: null, currentPeriodEnd: null };

/** Converte a linha do banco para a visão usada nas telas. */
export function toSubscriptionView(row: Row | null, now: Date = new Date()): SubscriptionView {
  if (!row) return NO_SUBSCRIPTION;
  // Se o prazo já passou e o servidor ainda não registrou, mostra como expirada.
  const state = row.status !== 'expirada' && Date.parse(row.acesso_ate) <= now.getTime() ? 'expirada' : row.status;
  return {
    state,
    platform: row.loja === 'outra' ? null : row.loja,
    currentPeriodEnd: state === 'em_recuperacao' ? row.acesso_ate : (row.expira_em ?? row.acesso_ate),
    managementUrl: row.gerenciar_url,
    sandbox: row.sandbox,
    autoRenew: row.renovacao_automatica && state !== 'expirada',
  };
}

export const supabaseSubscription = {
  async getMine(userId: string): Promise<SubscriptionView> {
    const { data, error } = await getSupabase()
      .from('assinaturas')
      .select('status, loja, sandbox, acesso_ate, expira_em, renovacao_automatica, gerenciar_url')
      .eq('usuario_id', userId)
      .maybeSingle();
    if (error) throw new Error('Não foi possível carregar sua assinatura.');
    return toSubscriptionView(data as Row | null);
  },

  async sync(): Promise<SyncResult> {
    const { error } = await getSupabase().functions.invoke('assinatura-sincronizar', { body: {} });
    if (!error) return 'ok';
    const status = error instanceof FunctionsHttpError ? (error.context as Response).status : 0;
    if (status === 503) return 'not_configured';
    if (status === 429) return 'rate_limited';
    return 'error';
  },
};
