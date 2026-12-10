// Edge Function: exclui a conta da pessoa autenticada (pedido feito dentro do app).
//
// Segurança:
//  * A identidade vem do token de acesso enviado no cabeçalho Authorization,
//    validado no servidor de Auth. Nenhum ID enviado pelo cliente é aceito.
//  * Exige login recente (últimos 10 minutos): o app pede a senha de novo antes.
//  * A chave secreta (que ignora RLS) existe apenas aqui, no servidor.
//  * Ao apagar o usuário, as tabelas ligadas a auth.users são apagadas em cascata.
//  * A auditoria registra o evento sem e-mail ou outros dados pessoais.
//  * Depois de apagar: remove a pessoa na RevenueCat e, se ela usa "Entrar com a Apple",
//    revoga o acesso na Apple (exigência da App Store). Falhas aqui não desfazem a exclusão.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { appleConfigFromEnv, revokeAppleWithCode } from '../_shared/apple-revoke.ts';
import { deleteSubscriber } from '../_shared/revenuecat.ts';

const RECENT_LOGIN_MS = 10 * 60 * 1000;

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

function secretKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const keys = JSON.parse(raw) as Record<string, string>;
      if (keys.default) return keys.default;
    } catch {
      // segue para a chave legada
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!legacy) throw new Error('Chave secreta indisponível');
  return legacy;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not_authenticated' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;
  if (error || !user) return json(401, { error: 'not_authenticated' });

  // Corpo opcional: { apple_authorization_code } vindo do login com a Apple feito na hora.
  let appleCode: string | null = null;
  try {
    const body = (await req.json()) as { apple_authorization_code?: unknown } | null;
    if (typeof body?.apple_authorization_code === 'string') appleCode = body.apple_authorization_code;
  } catch {
    // sem corpo
  }
  const usesApple = (user.app_metadata?.providers as string[] | undefined)?.includes('apple') ?? false;

  const lastSignIn = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : 0;
  if (Date.now() - lastSignIn > RECENT_LOGIN_MS) {
    return json(403, { error: 'reauthentication_required' });
  }

  const audit = await admin.from('auditoria').insert({
    ator_id: null,
    acao: 'conta_excluida',
    entidade: 'auth.users',
    entidade_id: user.id,
    detalhes: { origem: 'app' },
  });
  if (audit.error) {
    console.error('auditoria falhou', audit.error.code);
    return json(500, { error: 'internal_error' });
  }

  // Fotos da comunidade (publicações e perfil) ficam na pasta da pessoa no bucket privado.
  // Os registros no banco somem em cascata; os arquivos são apagados aqui.
  for (let round = 0; round < 20; round++) {
    const listed = await admin.storage.from('comunidade').list(user.id, { limit: 100 });
    if (listed.error || !listed.data?.length) break;
    const removed = await admin.storage.from('comunidade').remove(listed.data.map((f) => `${user.id}/${f.name}`));
    if (removed.error) {
      console.error('fotos da comunidade: falha ao apagar', removed.error.message);
      break;
    }
  }

  const del = await admin.auth.admin.deleteUser(user.id);
  if (del.error) {
    console.error('exclusão falhou', del.error.status);
    return json(500, { error: 'internal_error' });
  }

  // Limpeza em serviços externos (melhor esforço; nada de dados pessoais nos logs).
  const rcKey = Deno.env.get('REVENUECAT_SECRET_API_KEY');
  let revenuecat = 'sem_configuracao';
  if (rcKey) {
    try {
      revenuecat = await deleteSubscriber(user.id, rcKey);
    } catch (e) {
      revenuecat = 'falhou';
      console.error('revenuecat: falha ao apagar', e instanceof Error ? e.message : 'erro');
    }
  }
  const apple = usesApple
    ? await revokeAppleWithCode(appleCode, appleConfigFromEnv((k) => Deno.env.get(k)))
    : 'nao_usa';
  if (apple === 'falhou' || apple === 'sem_codigo') console.error('apple: revogação', apple);

  await admin.from('auditoria').insert({
    ator_id: null,
    acao: 'conta_excluida_servicos_externos',
    entidade: 'auth.users',
    entidade_id: user.id,
    detalhes: { revenuecat, apple },
  });

  return json(200, { ok: true });
});
