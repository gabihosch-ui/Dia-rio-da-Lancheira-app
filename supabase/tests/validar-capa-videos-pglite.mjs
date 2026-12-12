// Validação LOCAL das migrações com PGlite (Postgres em memória), sem tocar no Supabase remoto.
// Simula o mínimo do Supabase (papéis anon/authenticated, auth.users, auth.uid(), storage)
// e testa a capa única dos vídeos (migração 11).
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-capa-videos-pglite.mjs .
import { PGlite } from '@electric-sql/pglite';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import fs from 'node:fs';
const dir = process.argv[2];
const db = new PGlite({ extensions: { unaccent } });
const stub = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema extensions; create schema auth; create schema storage;
grant usage on schema public, extensions, auth, storage to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`;
await db.exec(stub);
for (const f of fs.readdirSync(dir + '/supabase/migrations').sort()) {
  try { await db.exec(fs.readFileSync(dir + '/supabase/migrations/' + f, 'utf8')); console.log('OK', f); }
  catch (e) { console.log('FAIL', f, e.message); process.exit(1); }
}
const ids = {};
for (const n of ['admin1', 'admin2', 'editor', 'user', 'socio']) {
  const r = await db.query(`insert into auth.users (email) values ($1) returning id`, [n + '@teste.dev']);
  ids[n] = r.rows[0].id;
}
await db.exec(`insert into public.usuario_papeis (usuario_id, papel) values ('${ids.admin1}', 'admin'), ('${ids.editor}', 'editor')`);
let pass = 0, fail = 0;
async function as(who, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who ? ids[who] : ''}', false);`);
  await db.exec(who ? 'set role authenticated' : 'set role anon');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
async function ok(name, fn) { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '-', e.message); } }
async function denied(name, fn, re = /permissao_negada|permission denied/) {
  try { await fn(); fail++; console.log('  ✗', name, '- deveria falhar'); }
  catch (e) { if (re.test(e.message)) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, '- erro inesperado:', e.message); } }
}

const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };


const capa = async () => (await db.query(`select valor, publica from configuracoes_app where chave = 'videos.capa_url'`)).rows;
const URL = 'https://exemplo.supabase.co/storage/v1/object/public/receitas/capas/videos/1.jpg';

await ok('configuração nasce vazia e pública', async () => eq(await capa(), [{ valor: '', publica: true }], 'linha'));
await ok('usuário comum e anon leem o valor', async () => {
  eq((await as('user', `select valor from configuracoes_app where chave = 'videos.capa_url'`)).rows.length, 1, 'user');
  eq((await as(null, `select valor from configuracoes_app where chave = 'videos.capa_url'`)).rows.length, 1, 'anon');
});
await ok('admin grava o endereço da capa', async () => {
  await as('admin1', `select admin_salvar_configuracao('videos.capa_url', to_jsonb($1::text))`, [URL]);
  eq((await capa())[0].valor, URL, 'valor');
});
await ok('a troca fica na auditoria', async () => {
  const r = await db.query(`select count(*)::int n from auditoria where acao = 'configuracao_alterada' and entidade_id = 'videos.capa_url'`);
  eq(r.rows[0].n >= 1, true, 'auditoria');
});
await denied('endereço sem https é recusado', () => as('admin1', `select admin_salvar_configuracao('videos.capa_url', '"http://x.com/a.jpg"')`), /https/);
await denied('editor não grava (só admin)', () => as('editor', `select admin_salvar_configuracao('videos.capa_url', to_jsonb($1::text))`, [URL]));
await denied('usuário comum não grava', () => as('user', `select admin_salvar_configuracao('videos.capa_url', '""')`));
await denied('usuário não altera direto na tabela', () => as('user', `update configuracoes_app set valor = '"https://mal.com/x.jpg"' where chave = 'videos.capa_url'`));
await ok('admin limpa a capa (volta à foto da receita)', async () => {
  await as('admin1', `select admin_salvar_configuracao('videos.capa_url', '""')`);
  eq((await capa())[0].valor, '', 'vazio');
});
await ok('migração pode rodar de novo sem duplicar nem apagar', async () => {
  await as('admin1', `select admin_salvar_configuracao('videos.capa_url', to_jsonb($1::text))`, [URL]);
  await db.exec(fs.readFileSync(dir + '/supabase/migrations/20261216090000_capa_videos.sql', 'utf8'));
  eq((await capa()).length, 1, 'uma linha');
  eq((await capa())[0].valor, URL, 'valor mantido');
});
console.log(`\n${pass} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
