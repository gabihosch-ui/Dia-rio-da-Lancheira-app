// Edge Function: envia o aviso no celular quando uma notificação é criada.
//
// Quem chama: um Database Webhook do Supabase (tabela public.notificacoes,
// evento INSERT), configurado no painel do Supabase com o cabeçalho
// "x-webhook-secret" igual ao segredo PUSH_WEBHOOK_SECRET desta função.
// Ninguém mais consegue chamar: sem o segredo, responde 401.
//
// Segredos: PUSH_WEBHOOK_SECRET (obrigatório), EXPO_ACCESS_TOKEN (opcional,
// só se o "enhanced push security" estiver ligado na conta da Expo).
// Não registra conteúdo das notificações nos logs.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { buildMessages, safeEqual, sendPush, type NotificationRow } from '../_shared/expo-push.ts';

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function secretKey(): string {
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

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const expected = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!expected) return json(503, { error: 'not_configured' });
  if (!safeEqual(req.headers.get('x-webhook-secret') ?? '', expected)) return json(401, { error: 'unauthorized' });

  let payload: { type?: string; table?: string; record?: NotificationRow };
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: 'invalid_request' });
  }
  const n = payload.record;
  if (payload.type !== 'INSERT' || payload.table !== 'notificacoes' || !n?.usuario_id) {
    return json(200, { ignored: true });
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: devices, error } = await admin.from('dispositivos_push').select('token').eq('usuario_id', n.usuario_id);
  if (error) {
    console.error('aparelhos: falha na consulta', error.code);
    return json(500, { error: 'internal_error' });
  }
  if (!devices?.length) return json(200, { sent: 0 });

  const result = await sendPush(
    buildMessages(n, devices.map((d) => d.token as string)),
    { accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') ?? undefined },
  );
  if (result.invalidTokens.length) {
    await admin.from('dispositivos_push').delete().in('token', result.invalidTokens);
  }
  return json(200, { sent: result.sent, failed: result.failed });
});
