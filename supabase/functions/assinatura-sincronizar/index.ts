// Edge Function: o app chama logo depois de comprar ou restaurar, para não
// esperar o aviso da RevenueCat. O SERVIDOR consulta a RevenueCat e grava o estado.
//
//  * Pessoa logada: sincroniza só a própria conta (identidade vem do token).
//  * Admin: pode enviar { "usuario_id": "..." } para sincronizar outra conta (painel).
//  * Limite simples: uma sincronização a cada 10 segundos por conta.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { revenueCatKey, supabaseSecretKey, syncUser } from '../_shared/assinatura-sync.ts';
import { isUuid } from '../_shared/revenuecat.ts';

const MIN_INTERVAL_MS = 10_000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not_authenticated' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return json(401, { error: 'not_authenticated' });

  let target = user.id;
  let requested: unknown = null;
  try {
    requested = (await req.json())?.usuario_id ?? null;
  } catch {
    // corpo vazio = a própria conta
  }
  if (requested !== null && requested !== user.id) {
    if (!isUuid(requested)) return json(400, { error: 'invalid_request' });
    const role = await admin
      .from('usuario_papeis')
      .select('papel')
      .eq('usuario_id', user.id)
      .eq('papel', 'admin')
      .maybeSingle();
    if (role.error || !role.data) return json(403, { error: 'forbidden' });
    target = requested;
  }

  const rcKey = revenueCatKey();
  if (!rcKey) return json(503, { error: 'not_configured' });

  const last = await admin.from('assinaturas').select('sincronizado_em').eq('usuario_id', target).maybeSingle();
  if (last.data && Date.now() - Date.parse(last.data.sincronizado_em) < MIN_INTERVAL_MS) {
    return json(429, { error: 'rate_limited' });
  }

  try {
    const status = await syncUser(admin, target, rcKey);
    if (requested !== null && target !== user.id) {
      await admin.from('auditoria').insert({
        ator_id: user.id,
        acao: 'assinatura_sincronizada_admin',
        entidade: 'assinaturas',
        entidade_id: target,
        detalhes: { status },
      });
    }
    return json(200, { status });
  } catch {
    return json(502, { error: 'store_unavailable' });
  }
});
