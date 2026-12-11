// Validação LOCAL das migrações com PGlite (Postgres em memória), sem tocar no Supabase remoto.
// Simula o mínimo do Supabase (papéis anon/authenticated, auth.users, auth.uid(), storage)
// e testa as dicas da receita (migração 9).
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-dicas-pglite.mjs .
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

await db.exec(`insert into public.direitos_acesso (usuario_id, tipo, valido_ate) values ('${ids.socio}', 'teste', now() + interval '30 days')`);
const rec = await db.query(`insert into public.receitas (slug, titulo, tempo_preparo_min) values ('bolo-teste', 'Bolo teste', 30) returning id`);
const rid = rec.rows[0].id;
const dicas = async () => (await db.query(`select texto from receita_dicas where receita_id = $1`, [rid])).rows;

await ok('receita nova nasce sem dicas', async () => eq(await dicas(), [], 'vazio'));
await ok('editor grava dicas (sem espaços nas pontas)', async () => {
  await as('editor', `select admin_definir_dicas($1, $2)`, [rid, '  Use forminhas de silicone.\nSirva frio.  ']);
  eq(await dicas(), [{ texto: 'Use forminhas de silicone.\nSirva frio.' }], 'texto');
});
await ok('admin substitui as dicas', async () => {
  await as('admin1', `select admin_definir_dicas($1, 'Nova dica')`, [rid]);
  eq(await dicas(), [{ texto: 'Nova dica' }], 'texto');
});
await denied('texto longo demais falha', () => as('admin1', `select admin_definir_dicas($1, $2)`, [rid, 'a'.repeat(1501)]), /dados_invalidos/);
await denied('receita inexistente falha', () => as('admin1', `select admin_definir_dicas(gen_random_uuid(), 'x')`), /receita_nao_encontrada/);
await denied('usuário comum não grava', () => as('user', `select admin_definir_dicas($1, 'x')`, [rid]));
await denied('anon não grava', () => as(null, `select admin_definir_dicas($1, 'x')`, [rid]), /permission denied|permissao_negada/);
await denied('usuário não insere direto na tabela', () => as('user', `insert into receita_dicas (receita_id, texto) values ($1, 'x')`, [rid]));
await denied('usuário não altera direto na tabela', () => as('socio', `update receita_dicas set texto = 'x' where receita_id = $1`, [rid]));
await denied('anon não lê a tabela', () => as(null, `select * from receita_dicas`));

// Receita em rascunho: só a equipe vê as dicas.
await ok('rascunho: usuário com Clube não vê', async () => eq((await as('socio', `select texto from receita_dicas`)).rows, [], 'socio'));
await ok('rascunho: editor vê', async () => eq((await as('editor', `select texto from receita_dicas`)).rows.length, 1, 'editor'));

// Publicada e exclusiva do Clube: só quem tem acesso vê.
await db.exec(`update public.receitas set status = 'publicada', publicada_em = now(), exclusiva = true where id = '${rid}'`);
await ok('exclusiva: sem Clube não vê', async () => eq((await as('user', `select texto from receita_dicas`)).rows, [], 'user'));
await ok('exclusiva: com Clube vê', async () => eq((await as('socio', `select texto from receita_dicas`)).rows, [{ texto: 'Nova dica' }], 'socio'));

// Amostra grátis: todo usuário logado vê.
await db.exec(`update public.receitas set exclusiva = false where id = '${rid}'`);
await ok('amostra grátis: usuário logado vê', async () => eq((await as('user', `select texto from receita_dicas`)).rows.length, 1, 'user'));

await ok('texto vazio apaga as dicas', async () => {
  await as('editor', `select admin_definir_dicas($1, '   ')`, [rid]);
  eq(await dicas(), [], 'apagado');
});
await ok('excluir a receita apaga as dicas', async () => {
  await as('admin1', `select admin_definir_dicas($1, 'Dica')`, [rid]);
  await db.query(`delete from receitas where id = $1`, [rid]);
  eq(await dicas(), [], 'cascata');
});
console.log(`\n${pass} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
