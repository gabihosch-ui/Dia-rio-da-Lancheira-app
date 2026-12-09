// Validação LOCAL da migração 8 (Assinatura do Clube / RevenueCat) com PGlite (Postgres em memória),
// sem tocar no Supabase remoto. Aplica TODAS as migrações em ordem e testa permissões e regras.
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-assinaturas-pglite.mjs .
import { PGlite } from '@electric-sql/pglite';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import fs from 'node:fs';

const dir = process.argv[2] ?? '.';
const db = new PGlite({ extensions: { unaccent } });
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema extensions; create schema auth; create schema storage;
grant usage on schema public, extensions, auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated;
`);
for (const f of fs.readdirSync(dir + '/supabase/migrations').sort()) {
  try {
    await db.exec(fs.readFileSync(dir + '/supabase/migrations/' + f, 'utf8'));
    console.log('OK', f);
  } catch (e) {
    console.log('FAIL', f, e.message);
    process.exit(1);
  }
}

const ids = {};
for (const n of ['ana', 'bia', 'admin', 'editor']) {
  const r = await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [
    n + '@teste.dev',
    JSON.stringify({ nome_publico: n.toUpperCase() + ' Teste' }),
  ]);
  ids[n] = r.rows[0].id;
}
await db.exec(`insert into public.usuario_papeis (usuario_id, papel) values ('${ids.admin}', 'admin'), ('${ids.editor}', 'editor')`);

let pass = 0, fail = 0;
async function as(who, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who && who !== 'service' ? ids[who] : ''}', false);`);
  await db.exec(who === 'service' ? 'set role service_role' : who ? 'set role authenticated' : 'set role anon');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
async function ok(name, fn) { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '-', e.message); } }
async function denied(name, fn, re = /permissao_negada|permission denied/) {
  try { await fn(); fail++; console.log('  ✗', name, '- deveria falhar'); }
  catch (e) { if (re.test(e.message)) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, '- erro inesperado:', e.message); } }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const DAY = 86400000;
const dados = (o = {}) => JSON.stringify({
  status: 'ativa', loja: 'apple', produto_id: 'clube_mensal', sandbox: false,
  periodo_inicio: iso(-DAY), expira_em: iso(29 * DAY), carencia_ate: null, acesso_ate: iso(29 * DAY),
  renovacao_automatica: true, problema_pagamento_em: null, cancelada_em: null, reembolsada_em: null,
  gerenciar_url: 'https://apps.apple.com/account/subscriptions', primeira_compra_em: iso(-DAY), ...o,
});
const sync = (who, user, d) => as(who, `select public.servico_sincronizar_assinatura($1, $2::jsonb) as s`, [ids[user] ?? user, d]);
const temClube = async (who) => (await as(who, 'select tem_acesso from meu_acesso_clube()')).rows[0].tem_acesso;

console.log('\nPermissões');
await denied('usuário comum não grava assinatura pela função de serviço', () => sync('ana', 'ana', dados()));
await denied('anon não grava assinatura', () => sync(null, 'ana', dados()));
await denied('usuário não insere direto em assinaturas', () => as('ana', `insert into assinaturas (usuario_id, status, loja, produto_id, acesso_ate) values ('${ids.ana}', 'ativa', 'apple', 'x', now() + interval '30 days')`));
await denied('usuário não insere eventos de pagamento', () => as('ana', `insert into eventos_pagamento (evento_id, tipo) values ('x', 'TEST')`));
await denied('usuário não cria direito de assinatura direto', () => as('ana', `insert into direitos_acesso (usuario_id, tipo, valido_ate) values ('${ids.ana}', 'assinatura', now() + interval '30 days')`));
await denied('usuário não lê resumo de assinaturas', () => as('ana', 'select admin_resumo_assinaturas()'));
await denied('editor não lista assinaturas', () => as('editor', 'select * from admin_listar_assinaturas()'));
await denied('editor não lista eventos de pagamento', () => as('editor', 'select * from admin_listar_eventos_pagamento()'));
await denied('anon não lê assinaturas', () => as(null, 'select * from assinaturas'));

console.log('\nCompra e direito ao Clube');
await ok('sem assinatura, sem acesso ao Clube', async () => eq(await temClube('ana'), false, 'acesso'));
await ok('nunca assinou + sem direito = nenhuma', async () => eq((await sync('service', 'ana', null)).rows[0].s, 'nenhuma', 'status'));
await ok('pessoa inexistente é ignorada', async () => eq((await sync('service', '00000000-0000-0000-0000-000000000000', dados())).rows[0].s, 'usuario_inexistente', 'status'));
await ok('compra ativa libera o Clube', async () => {
  eq((await sync('service', 'ana', dados())).rows[0].s, 'ativa', 'status');
  eq(await temClube('ana'), true, 'acesso');
  eq((await as('ana', 'select origem from meu_acesso_clube()')).rows[0].origem, 'assinatura', 'origem');
});
await ok('primeira ativação gera aviso e auditoria', async () => {
  const n = await as('ana', `select tipo from notificacoes where tipo like 'assinatura%'`);
  eq(n.rows.map((r) => r.tipo), ['assinatura_ativa'], 'avisos');
  const a = await db.query(`select acao from auditoria where entidade = 'assinaturas'`);
  eq(a.rows.map((r) => r.acao), ['assinatura_ativa'], 'auditoria');
});
await ok('a pessoa lê só a própria assinatura', async () => {
  eq((await as('ana', 'select status from assinaturas')).rows.map((r) => r.status), ['ativa'], 'ana');
  eq((await as('bia', 'select status from assinaturas')).rows.length, 0, 'bia');
});
await ok('bia continua sem acesso', async () => eq(await temClube('bia'), false, 'acesso'));
await ok('sincronizar de novo não duplica direito nem aviso', async () => {
  await sync('service', 'ana', dados());
  eq((await db.query(`select count(*)::int c from direitos_acesso where usuario_id = $1`, [ids.ana])).rows[0].c, 1, 'direitos');
  eq((await db.query(`select count(*)::int c from notificacoes where usuario_id = $1 and tipo like 'assinatura%'`, [ids.ana])).rows[0].c, 1, 'avisos');
});
await ok('falha no pagamento mantém acesso na carência e avisa', async () => {
  eq((await sync('service', 'ana', dados({ status: 'em_recuperacao', expira_em: iso(-DAY), carencia_ate: iso(5 * DAY), acesso_ate: iso(5 * DAY), problema_pagamento_em: iso(-DAY) }))).rows[0].s, 'em_recuperacao', 's');
  eq(await temClube('ana'), true, 'acesso');
  const n = await db.query(`select tipo from notificacoes where usuario_id = $1 and tipo = 'assinatura_pagamento'`, [ids.ana]);
  eq(n.rows.length, 1, 'aviso');
});
await ok('cancelada mantém acesso até o fim do período', async () => {
  eq((await sync('service', 'ana', dados({ status: 'cancelada_ate_fim', renovacao_automatica: false, cancelada_em: iso(0) }))).rows[0].s, 'cancelada_ate_fim', 's');
  eq(await temClube('ana'), true, 'acesso');
});
await ok('expirada (pela data) remove o acesso e avisa', async () => {
  eq((await sync('service', 'ana', dados({ status: 'expirada', periodo_inicio: iso(-31 * DAY), expira_em: iso(-DAY), acesso_ate: iso(-DAY), renovacao_automatica: false }))).rows[0].s, 'expirada', 's');
  eq(await temClube('ana'), false, 'acesso');
  eq((await db.query(`select count(*)::int c from notificacoes where usuario_id = $1 and tipo = 'assinatura_expirada'`, [ids.ana])).rows[0].c, 1, 'aviso');
});
await ok('assinar de novo reativa o mesmo direito', async () => {
  await sync('service', 'ana', dados());
  eq(await temClube('ana'), true, 'acesso');
  eq((await db.query(`select count(*)::int c from direitos_acesso where usuario_id = $1`, [ids.ana])).rows[0].c, 1, 'direitos');
});
await ok('direito sumiu na RevenueCat (reembolso/transferência) = expirada sem acesso', async () => {
  eq((await sync('service', 'ana', null)).rows[0].s, 'expirada', 's');
  eq(await temClube('ana'), false, 'acesso');
});
await denied('dados sem produto são recusados', () => sync('service', 'bia', dados({ produto_id: '' })), /dados_invalidos/);
await denied('status desconhecido é recusado', () => sync('service', 'bia', dados({ status: 'gratis' })), /invalid input value/);
await ok('link de gerenciar sem https é descartado', async () => {
  await sync('service', 'bia', dados({ loja: 'google', sandbox: true, gerenciar_url: 'javascript:alert(1)' }));
  eq((await db.query(`select gerenciar_url from assinaturas where usuario_id = $1`, [ids.bia])).rows[0].gerenciar_url, null, 'url');
});

console.log('\nPainel');
await ok('admin vê o resumo (compras de teste separadas)', async () => {
  const r = (await as('admin', 'select admin_resumo_assinaturas() as r')).rows[0].r;
  eq([r.ativas, r.expiradas, r.teste_sandbox], [0, 1, 1], 'resumo');
});
await ok('admin lista e filtra assinaturas', async () => {
  eq((await as('admin', 'select email from admin_listar_assinaturas()')).rows.length, 2, 'todas');
  eq((await as('admin', `select email from admin_listar_assinaturas('expirada')`)).rows.map((r) => r.email), ['ana@teste.dev'], 'filtro');
  eq((await as('admin', `select email from admin_listar_assinaturas(null, 'bia')`)).rows.map((r) => r.email), ['bia@teste.dev'], 'busca');
  eq((await as('admin', `select email from admin_listar_assinaturas(null, null, false)`)).rows.length, 1, 'sem teste');
});
await ok('servidor registra evento uma única vez (idempotência)', async () => {
  await as('service', `insert into eventos_pagamento (evento_id, tipo, usuario_id) values ('ev1', 'INITIAL_PURCHASE', $1) on conflict do nothing`, [ids.ana]);
  await as('service', `insert into eventos_pagamento (evento_id, tipo, usuario_id) values ('ev1', 'INITIAL_PURCHASE', $1) on conflict do nothing`, [ids.ana]);
  eq((await as('admin', 'select evento_id, email from admin_listar_eventos_pagamento()')).rows, [{ evento_id: 'ev1', email: 'ana@teste.dev' }], 'eventos');
});
await ok('excluir a conta apaga a assinatura e desliga o evento da pessoa', async () => {
  await db.query('delete from auth.users where id = $1', [ids.bia]);
  eq((await db.query(`select count(*)::int c from assinaturas where usuario_id = $1`, [ids.bia])).rows[0].c, 0, 'assinatura');
});

console.log(`\n${pass} aprovados, ${fail} com falha`);
process.exit(fail ? 1 : 0);
