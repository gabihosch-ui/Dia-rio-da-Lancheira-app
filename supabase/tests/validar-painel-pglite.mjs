// Validação LOCAL das migrações com PGlite (Postgres em memória), sem tocar no Supabase remoto.
// Simula o mínimo do Supabase (papéis anon/authenticated, auth.users, auth.uid(), storage)
// e testa as permissões do painel administrativo (migração 4).
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-painel-pglite.mjs .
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

await ok('anon lê configurações públicas', async () => { const r = await as(null, 'select chave, valor from configuracoes_app'); if (r.rows.length < 5) throw new Error('poucas'); });
await denied('anon não lê colunas internas', () => as(null, 'select atualizado_por from configuracoes_app'));
await denied('usuário não altera configuração direto', () => as('user', `update configuracoes_app set valor='true' where chave='aviso.ativo'`));
await denied('usuário não chama admin_salvar_configuracao', () => as('user', `select admin_salvar_configuracao('aviso.ativo', 'true')`));
await denied('editor não chama admin_salvar_configuracao', () => as('editor', `select admin_salvar_configuracao('aviso.ativo', 'true')`));
await denied('anon não chama funções admin', () => as(null, `select admin_resumo()`));
await ok('admin liga aviso', async () => { await as('admin1', `select admin_salvar_configuracao('aviso.ativo', 'true')`); const r = await as(null, `select valor from configuracoes_app where chave='aviso.ativo'`); eq(r.rows[0].valor, true, 'valor'); });
await denied('admin: booleano com texto falha', () => as('admin1', `select admin_salvar_configuracao('aviso.ativo', '"sim"')`), /dados_invalidos/);
await denied('admin: url sem https falha', () => as('admin1', `select admin_salvar_configuracao('legal.termos_url', '"http://x.com"')`), /dados_invalidos/);
await denied('admin: e-mail inválido falha', () => as('admin1', `select admin_salvar_configuracao('contato.email_suporte', '"abc"')`), /dados_invalidos/);
await denied('admin: chave inexistente falha', () => as('admin1', `select admin_salvar_configuracao('nao.existe', '"x"')`), /configuracao_nao_encontrada/);
await ok('admin salva texto (com trim)', async () => { await as('admin1', `select admin_salvar_configuracao('aviso.mensagem', '"  Oi  "')`); const r = await as('user', `select valor from configuracoes_app where chave='aviso.mensagem'`); eq(r.rows[0].valor, 'Oi', 'trim'); });
await ok('admin lista configurações', async () => { const r = await as('admin1', 'select * from admin_listar_configuracoes()'); if (!r.rows.length) throw new Error('vazio'); });

await ok('admin concede admin a outra conta', async () => { await as('admin1', `select admin_definir_papel('ADMIN2@teste.dev', 'admin', true)`); const r = await as('admin1', 'select * from admin_listar_equipe()'); eq(r.rows.length, 3, 'equipe'); });
await ok('conceder de novo não duplica', () => as('admin1', `select admin_definir_papel('admin2@teste.dev', 'admin', true)`));
await denied('admin não remove o próprio admin', () => as('admin1', `select admin_definir_papel('admin1@teste.dev', 'admin', false)`), /operacao_bloqueada/);
await ok('admin remove admin de outra conta', () => as('admin1', `select admin_definir_papel('admin2@teste.dev', 'admin', false)`));
await denied('editor não concede papel', () => as('editor', `select admin_definir_papel('user@teste.dev', 'editor', true)`));
await denied('e-mail desconhecido', () => as('admin1', `select admin_definir_papel('x@y.z', 'editor', true)`), /usuario_nao_encontrado/);
await ok('concessão vai para a auditoria com o autor certo', async () => { const r = await as('admin1', `select * from admin_listar_auditoria(10)`); const a = r.rows.find((x) => x.acao === 'papel_concedido'); if (!a || a.ator_email !== 'admin1@teste.dev') throw new Error(JSON.stringify(r.rows.slice(0, 3))); });
await denied('editor não lê auditoria', () => as('editor', `select * from admin_listar_auditoria()`));

await ok('admin envia para todos', async () => { const r = await as('admin1', `select admin_enviar_notificacao('Novidade', 'Receitas novas!') n`); eq(r.rows[0].n, 4, 'total'); const u = await as('user', `select titulo from notificacoes`); eq(u.rows.length, 1, 'user vê 1'); });
await ok('admin envia para uma pessoa', async () => { const r = await as('admin1', `select admin_enviar_notificacao('Olá!', '', 'user@teste.dev') n`); eq(r.rows[0].n, 1, 'total'); const e = await as('editor', `select count(*)::int c from notificacoes`); eq(e.rows[0].c, 1, 'editor não recebe'); });
await denied('título curto falha', () => as('admin1', `select admin_enviar_notificacao('a', '')`), /dados_invalidos/);
await denied('usuário não envia', () => as('user', `select admin_enviar_notificacao('Teste', '')`));
await denied('usuário não lê envios direto', () => as('user', `select * from envios_notificacao`));
await ok('admin lista envios', async () => { const r = await as('admin1', `select * from admin_listar_envios()`); eq(r.rows.length, 2, 'envios'); });

await ok('editor vê resumo sem pessoas', async () => { const r = await as('editor', `select admin_resumo() r`); if (r.rows[0].r.pessoas) throw new Error('vazou pessoas'); if (!r.rows[0].r.receitas) throw new Error('sem receitas'); });
await ok('admin vê resumo completo', async () => { const r = await as('admin1', `select admin_resumo() r`); eq(r.rows[0].r.pessoas.total, 4, 'total'); eq(r.rows[0].r.pessoas.equipe, 2, 'equipe'); });
await denied('usuário não vê resumo', () => as('user', `select admin_resumo()`));
console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
