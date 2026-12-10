// Validação LOCAL da migração 10 (LGPD: aceite com versão, exportação, prazos de guarda e MFA da equipe)
// com PGlite (Postgres em memória), sem tocar no Supabase remoto. Aplica TODAS as migrações em ordem.
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-lgpd-pglite.mjs .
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
for (const n of ['ana', 'bia', 'admin']) {
  const r = await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [
    n + '@teste.dev',
    JSON.stringify({ nome_publico: n.toUpperCase() + ' Teste' }),
  ]);
  ids[n] = r.rows[0].id;
}
await db.exec(`insert into public.usuario_papeis (usuario_id, papel) values ('${ids.admin}', 'admin')`);
await db.exec(`insert into public.direitos_acesso (usuario_id, tipo, valido_ate) values ('${ids.ana}', 'teste', now() + interval '30 days')`);
const rec = (await db.query(`insert into public.receitas (slug, titulo, tempo_preparo_min, status, publicada_em) values ('bolo', 'Bolo de cenoura', 10, 'publicada', now()) returning id`)).rows[0].id;

let pass = 0, fail = 0;
async function as(who, sql, params = [], aal = 'aal1') {
  const sub = who ? ids[who] : '';
  const claims = who ? JSON.stringify({ sub, aal }) : '';
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub}', false); select set_config('request.jwt.claims', '${claims}', false);`);
  await db.exec(who ? 'set role authenticated' : 'set role anon');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
const one = async (...a) => (await as(...a)).rows[0];
async function ok(name, fn) { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '-', e.message); } }
async function denied(name, fn, re = /permissao_negada|permission denied/) {
  try { await fn(); fail++; console.log('  ✗', name, '- deveria falhar'); }
  catch (e) { if (re.test(e.message)) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, '- erro inesperado:', e.message); } }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };

console.log('\nAceite dos termos');
await ok('ana aceita a versão 2026-12-10', async () => {
  await as('ana', `select aceitar_termos('2026-12-10')`);
  const r = await one('ana', `select versao_termos, aceitou_termos_em is not null as tem from perfis_privados`);
  eq(r, { versao_termos: '2026-12-10', tem: true }, 'perfil');
});
await ok('aceite fica na auditoria (sem dados pessoais)', async () => {
  const r = (await db.query(`select ator_id, detalhes from auditoria where acao = 'termos_aceitos'`)).rows;
  eq(r, [{ ator_id: ids.ana, detalhes: { versao: '2026-12-10' } }], 'auditoria');
});
await denied('anon não aceita termos', () => as(null, `select aceitar_termos('2026-12-10')`));
await denied('versão em formato inválido é recusada', () => as('ana', `select aceitar_termos('v2')`), /dados_invalidos/);
await denied('versão não é gravada direto pelo app', () => as('ana', `update perfis_privados set versao_termos = '2030-01-01'`));
await ok('bia não vê o aceite da ana', async () => {
  const r = await as('bia', `select versao_termos from perfis_privados where id = '${ids.ana}'`);
  eq(r.rows.length, 0, 'linhas');
});

console.log('\nExportação dos dados');
await db.exec(`insert into public.receitas_favoritas (usuario_id, receita_id) values ('${ids.ana}', '${rec}'), ('${ids.bia}', '${rec}')`);
await db.exec(`insert into public.notificacoes (usuario_id, tipo, titulo, corpo) values ('${ids.ana}', 'sistema', 'Oi Ana', 'Bem-vinda'), ('${ids.bia}', 'sistema', 'Oi Bia', 'Segredo da Bia')`);
await db.exec(`insert into public.bloqueios (bloqueador_id, bloqueado_id) values ('${ids.bia}', '${ids.ana}')`);
let exp;
await ok('ana exporta os próprios dados', async () => {
  exp = (await one('ana', `select exportar_meus_dados() d`)).d;
  eq(exp.conta.email, 'ana@teste.dev', 'email');
  eq(exp.perfil_privado.versao_termos, '2026-12-10', 'versão');
  eq(exp.receitas_favoritas.map((f) => f.receita), ['Bolo de cenoura'], 'favoritas');
  eq(exp.acessos.length, 1, 'acessos');
});
await ok('exportação não traz dados de outras pessoas', async () => {
  const txt = JSON.stringify(exp);
  if (txt.includes('Segredo da Bia') || txt.includes('bia@teste.dev')) throw new Error('vazou dado da bia');
  eq(exp.notificacoes.map((n) => n.titulo), ['Oi Ana'], 'notificações');
  eq(exp.pessoas_bloqueadas, [], 'ana não sabe que foi bloqueada');
});
await ok('bia vê só quem ela bloqueou', async () => {
  const d = (await one('bia', `select exportar_meus_dados() d`)).d;
  eq(d.pessoas_bloqueadas.map((b) => b.nome_publico), ['ANA Teste'], 'bloqueados');
  eq(d.conta.email, 'bia@teste.dev', 'email');
});
await denied('anon não exporta', () => as(null, `select exportar_meus_dados()`));

console.log('\nPrazos de guarda');
await db.exec(`
  insert into public.registro_tokens_video (usuario_id, receita_id, criado_em) values
    ('${ids.ana}', '${rec}', now() - interval '31 days'), ('${ids.ana}', '${rec}', now() - interval '1 day');
  insert into public.notificacoes (usuario_id, tipo, titulo, corpo, criado_em) values ('${ids.ana}', 'sistema', 'Antiga', 'x', now() - interval '400 days');
  insert into public.eventos_pagamento (evento_id, tipo, recebido_em) values ('velho', 'TEST', now() - interval '6 years'), ('novo', 'TEST', now());
  insert into public.auditoria (acao, entidade, criado_em) values ('teste_antigo', 'x', now() - interval '6 years');
`);
await denied('usuário não roda a limpeza', () => as('ana', `select private.limpar_registros_antigos()`));
await ok('limpeza remove só o que passou do prazo', async () => {
  const r = (await db.query(`select private.limpar_registros_antigos() r`)).rows[0].r;
  eq(r, { auditoria: 1, notificacoes: 1, eventos_pagamento: 1, registro_tokens_video: 1 }, 'removidos');
  const c = (await db.query(`select (select count(*)::int from registro_tokens_video) t, (select count(*)::int from eventos_pagamento) p, (select count(*)::int from notificacoes) n`)).rows[0];
  eq(c, { t: 1, p: 1, n: 2 }, 'restantes');
});
await ok('limpeza fica registrada na auditoria', async () => {
  const r = (await db.query(`select count(*)::int c from auditoria where acao = 'limpeza_retencao'`)).rows[0].c;
  eq(r, 1, 'registro');
});

console.log('\nMFA da equipe');
await ok('desligada: admin com aal1 continua usando o painel', async () => {
  await as('admin', `select * from admin_listar_configuracoes()`);
});
await ok('chave da MFA não é pública', async () => {
  const r = await as('ana', `select chave from configuracoes_app where chave = 'seguranca.mfa_equipe'`);
  eq(r.rows.length, 0, 'linhas');
});
await ok('qualquer pessoa logada sabe se a MFA é exigida (para o painel)', async () => {
  eq((await one('ana', `select mfa_exigida_equipe() m`)).m, false, 'flag');
});
await denied('admin em aal1 não liga a exigência', () => as('admin', `select admin_salvar_configuracao('seguranca.mfa_equipe', 'true'::jsonb)`), /mfa_necessaria/);
await denied('usuário comum não liga a exigência', () => as('ana', `select admin_salvar_configuracao('seguranca.mfa_equipe', 'true'::jsonb)`, [], 'aal2'));
await ok('admin em aal2 liga a exigência', async () => {
  await as('admin', `select admin_salvar_configuracao('seguranca.mfa_equipe', 'true'::jsonb)`, [], 'aal2');
  eq((await one('ana', `select mfa_exigida_equipe() m`)).m, true, 'flag');
});
await denied('ligada: admin em aal1 perde o acesso', () => as('admin', `select * from admin_listar_configuracoes()`));
await ok('ligada: admin em aal1 ainda vê os próprios papéis (para o painel pedir o código)', async () => {
  eq((await as('admin', `select papel from usuario_papeis`)).rows, [{ papel: 'admin' }], 'papéis');
});
await ok('ligada: admin em aal2 usa o painel', async () => {
  await as('admin', `select * from admin_listar_configuracoes()`, [], 'aal2');
});
await ok('ligada: auditoria só em aal2', async () => {
  eq((await as('admin', `select count(*)::int c from auditoria`)).rows[0].c, 0, 'aal1 não lê');
  if ((await as('admin', `select count(*)::int c from auditoria`, [], 'aal2')).rows[0].c < 1) throw new Error('aal2 deveria ler');
});
await ok('ligada: usuário comum não é afetado', async () => {
  await as('ana', `select exportar_meus_dados()`);
});
await ok('SQL Editor (sem usuário) consegue desligar em caso de emergência', async () => {
  await db.exec(`select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)`);
  await db.exec(`update public.configuracoes_app set valor = 'false' where chave = 'seguranca.mfa_equipe'`);
  await db.exec(`update public.configuracoes_app set valor = 'true' where chave = 'seguranca.mfa_equipe'`);
});

console.log(`\n${pass} ok, ${fail} falha(s)`);
process.exit(fail ? 1 : 0);
