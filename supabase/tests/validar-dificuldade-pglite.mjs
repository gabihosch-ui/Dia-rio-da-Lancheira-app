// Validação LOCAL das migrações com PGlite (Postgres em memória), sem tocar no Supabase remoto.
// Simula o mínimo do Supabase (papéis anon/authenticated, auth.users, auth.uid(), storage)
// e testa a dificuldade da receita (migração 6).
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-dificuldade-pglite.mjs .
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
for (const n of ['admin1', 'admin2', 'editor', 'user']) {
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


const rec = await db.query(`insert into public.receitas (slug, titulo, tempo_preparo_min) values ('bolo-teste', 'Bolo teste', 30) returning id`);
const rid = rec.rows[0].id;
await ok('receita nova nasce como fácil', async () => { const r = await db.query(`select dificuldade from receitas where id = $1`, [rid]); eq(r.rows[0].dificuldade, 'facil', 'padrão'); });
await ok('editor define dificuldade', async () => { await as('editor', `select admin_definir_dificuldade($1, 'media')`, [rid]); const r = await db.query(`select dificuldade from receitas where id = $1`, [rid]); eq(r.rows[0].dificuldade, 'media', 'valor'); });
await ok('admin define dificuldade', async () => { await as('admin1', `select admin_definir_dificuldade($1, 'dificil')`, [rid]); });
await denied('valor inválido falha', () => as('admin1', `select admin_definir_dificuldade($1, 'facilimo')`, [rid]), /dados_invalidos/);
await denied('receita inexistente falha', () => as('admin1', `select admin_definir_dificuldade(gen_random_uuid(), 'facil')`), /receita_nao_encontrada/);
await denied('usuário comum não define', () => as('user', `select admin_definir_dificuldade($1, 'facil')`, [rid]));
await denied('anon não define', () => as(null, `select admin_definir_dificuldade($1, 'facil')`, [rid]), /permission denied|permissao_negada/);
await denied('usuário não altera direto na tabela', () => as('user', `update receitas set dificuldade = 'facil' where id = $1`, [rid]));
await ok('logado pode ler a coluna', async () => { await as('user', `select id, dificuldade from receitas`); });
await ok('tempo total continua somando preparo + forno', async () => { const r = await db.query(`select tempo_total_min from receitas where id = $1`, [rid]); eq(r.rows[0].tempo_total_min, 30, 'total'); });
console.log(`\n${pass} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
