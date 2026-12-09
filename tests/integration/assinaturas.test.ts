/**
 * Assinatura do Clube (RevenueCat): testes contra o Supabase de DESENVOLVIMENTO,
 * depois de aplicar a migração 20261213090000_assinaturas.sql e publicar as funções
 * `revenuecat-webhook` e `assinatura-sincronizar`. Não fazem compras: conferem que
 * NINGUÉM consegue se dar assinatura pelo app e que os avisos falsos são recusados.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { testEnv } from './env';

jest.setTimeout(60000);

function newClient(): SupabaseClient {
  return createClient(testEnv.url, testEnv.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function login(user: { email: string; password: string }) {
  const sb = newClient();
  const r = await sb.auth.signInWithPassword(user);
  if (r.error) throw r.error;
  return { sb, id: r.data.user.id, token: r.data.session.access_token };
}

type Who = Awaited<ReturnType<typeof login>>;
let A: Who;
let B: Who;
let ADMIN: Who;

beforeAll(async () => {
  A = await login(testEnv.userA);
  B = await login(testEnv.userB);
  ADMIN = await login(testEnv.admin);
});

describe('assinaturas: o app não consegue se dar acesso', () => {
  it('pessoa comum não grava em assinaturas', async () => {
    const r = await A.sb.from('assinaturas').insert({
      usuario_id: A.id,
      status: 'ativa',
      loja: 'apple',
      produto_id: 'x',
      acesso_ate: new Date(Date.now() + 864e5).toISOString(),
    });
    expect(r.error).not.toBeNull();
  });

  it('pessoa comum não chama a função de serviço', async () => {
    const r = await A.sb.rpc('servico_sincronizar_assinatura', { p_usuario: A.id, p_dados: null });
    expect(r.error).not.toBeNull();
  });

  it('pessoa comum não cria direito de assinatura direto', async () => {
    const r = await A.sb.from('direitos_acesso').insert({
      usuario_id: A.id,
      tipo: 'assinatura',
      valido_ate: new Date(Date.now() + 864e5).toISOString(),
    });
    expect(r.error).not.toBeNull();
  });

  it('pessoa comum não lê eventos de pagamento nem a assinatura de outra pessoa', async () => {
    const ev = await A.sb.from('eventos_pagamento').select('id');
    expect(ev.data ?? []).toEqual([]);
    const other = await A.sb.from('assinaturas').select('usuario_id').eq('usuario_id', B.id);
    expect(other.data ?? []).toEqual([]);
  });

  it('funções do painel recusam quem não é admin', async () => {
    expect((await A.sb.rpc('admin_resumo_assinaturas')).error).not.toBeNull();
    expect((await A.sb.rpc('admin_listar_assinaturas')).error).not.toBeNull();
    expect((await A.sb.rpc('admin_listar_eventos_pagamento')).error).not.toBeNull();
  });

  it('admin lê o resumo', async () => {
    const r = await ADMIN.sb.rpc('admin_resumo_assinaturas');
    expect(r.error).toBeNull();
    expect(r.data).toHaveProperty('com_acesso');
  });
});

describe('assinaturas: funções do servidor', () => {
  it('aviso sem o segredo correto é recusado', async () => {
    const res = await fetch(`${testEnv.url}/functions/v1/revenuecat-webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer falso' },
      body: JSON.stringify({ event: { id: 'falso', type: 'INITIAL_PURCHASE', app_user_id: A.id } }),
    });
    // 401 = segredo errado; 503 = RevenueCat ainda não configurada no servidor.
    expect([401, 503]).toContain(res.status);
  });

  it('pessoa comum não sincroniza a conta de outra pessoa', async () => {
    const res = await fetch(`${testEnv.url}/functions/v1/assinatura-sincronizar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A.token}`, apikey: testEnv.anonKey },
      body: JSON.stringify({ usuario_id: B.id }),
    });
    expect(res.status).toBe(403);
  });

  it('sem login não sincroniza', async () => {
    const res = await fetch(`${testEnv.url}/functions/v1/assinatura-sincronizar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: testEnv.anonKey },
      body: '{}',
    });
    expect(res.status).toBe(401);
  });
});
