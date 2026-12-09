// Sincroniza a assinatura de UMA conta: consulta a RevenueCat e grava no banco.
// Usado pelo aviso da RevenueCat e pelo pedido do app após comprar/restaurar.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { DEFAULT_ENTITLEMENT, deriveSubscription, fetchSubscriber } from './revenuecat.ts';

export function supabaseSecretKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const keys = JSON.parse(raw) as Record<string, string>;
      if (keys.default) return keys.default;
    } catch {
      // usa a chave legada
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!legacy) throw new Error('Chave secreta indisponível');
  return legacy;
}

/** Chave secreta da RevenueCat (segredo REVENUECAT_SECRET_API_KEY). null = não configurada. */
export function revenueCatKey(): string | null {
  return Deno.env.get('REVENUECAT_SECRET_API_KEY') || null;
}

/** Retorna o status gravado: ativa, em_recuperacao, cancelada_ate_fim, expirada, nenhuma ou usuario_inexistente. */
export async function syncUser(admin: SupabaseClient, userId: string, rcKey: string): Promise<string> {
  const entitlement = Deno.env.get('REVENUECAT_ENTITLEMENT_ID') || DEFAULT_ENTITLEMENT;
  const res = await fetchSubscriber(userId, rcKey);
  const dados = deriveSubscription(res, entitlement);
  const { data, error } = await admin.rpc('servico_sincronizar_assinatura', { p_usuario: userId, p_dados: dados });
  if (error) throw new Error(`db_${error.code ?? 'erro'}`);
  return String(data);
}
