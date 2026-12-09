// Edge Function: recebe os avisos da RevenueCat (compra, renovação, cancelamento,
// falha de pagamento, expiração, reembolso, transferência...).
//
// Segurança:
//  * Só aceita o cabeçalho Authorization configurado no painel da RevenueCat,
//    igual ao segredo REVENUECAT_WEBHOOK_AUTH desta função (comparação em tempo constante).
//  * Não confia no conteúdo do aviso: consulta a RevenueCat com a chave secreta
//    (REVENUECAT_SECRET_API_KEY) e grava o estado oficial pelo banco.
//  * Idempotente: cada aviso (event.id) é processado uma vez; repetições respondem 200.
//  * Em erro temporário responde 500 para a RevenueCat tentar de novo (até ~80 min).
//  * Não registra dados pessoais nos logs.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { revenueCatKey, supabaseSecretKey, syncUser } from '../_shared/assinatura-sync.ts';
import { isAuthorized, parseWebhook } from '../_shared/revenuecat.ts';

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const secret = Deno.env.get('REVENUECAT_WEBHOOK_AUTH');
  const rcKey = revenueCatKey();
  if (!secret || !rcKey) return json(503, { error: 'not_configured' });
  if (!isAuthorized(req.headers.get('Authorization'), secret)) return json(401, { error: 'unauthorized' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_request' });
  }
  const info = parseWebhook(body);
  if (!info) return json(400, { error: 'invalid_request' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Registra o aviso (uma vez só).
  const inserted = await admin
    .from('eventos_pagamento')
    .upsert(
      {
        evento_id: info.eventId,
        tipo: info.type,
        usuario_id: null,
        produto_id: info.productId,
        sandbox: info.sandbox,
        ocorrido_em: info.occurredAt,
      },
      { onConflict: 'provedor,evento_id', ignoreDuplicates: true },
    )
    .select('id');
  if (inserted.error) return json(500, { error: 'internal_error' });

  const existing = await admin
    .from('eventos_pagamento')
    .select('id, resultado')
    .eq('provedor', 'revenuecat')
    .eq('evento_id', info.eventId)
    .single();
  if (existing.error) return json(500, { error: 'internal_error' });
  if (existing.data.resultado === 'sincronizado' || existing.data.resultado === 'ignorado') {
    return json(200, { ok: true, duplicate: true });
  }

  const finish = (resultado: 'sincronizado' | 'ignorado' | 'erro', detalhe: string | null, usuarioId: string | null) =>
    admin
      .from('eventos_pagamento')
      .update({ resultado, detalhe, usuario_id: usuarioId, processado_em: new Date().toISOString() })
      .eq('id', existing.data.id);

  if (info.type === 'TEST' || info.userIds.length === 0) {
    await finish('ignorado', info.type === 'TEST' ? 'aviso de teste' : 'conta do app não identificada', null);
    return json(200, { ok: true, ignored: true });
  }

  const results: string[] = [];
  let linkedUser: string | null = null;
  try {
    for (const userId of info.userIds) {
      const status = await syncUser(admin, userId, rcKey);
      results.push(status);
      if (status !== 'usuario_inexistente' && !linkedUser) linkedUser = userId;
    }
  } catch (e) {
    await finish('erro', e instanceof Error ? e.message.slice(0, 200) : 'erro', linkedUser);
    return json(500, { error: 'sync_failed' });
  }

  const allMissing = results.every((s) => s === 'usuario_inexistente');
  await finish(allMissing ? 'ignorado' : 'sincronizado', results.join(','), linkedUser);
  return json(200, { ok: true });
});
