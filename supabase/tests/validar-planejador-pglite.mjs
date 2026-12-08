// Validação LOCAL da migração 5 (Planejador) com PGlite (Postgres em memória),
// sem tocar no Supabase remoto. Mesmo stub de validar-painel-pglite.mjs.
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-planejador-pglite.mjs .
import { PGlite } from '@electric-sql/pglite';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import fs from 'node:fs';
const dir = process.argv[2];
const db = new PGlite({ extensions: { unaccent } });
await db.exec(`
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
`);
for (const f of fs.readdirSync(dir + '/supabase/migrations').sort()) {
  try { await db.exec(fs.readFileSync(dir + '/supabase/migrations/' + f, 'utf8')); console.log('OK', f); }
  catch (e) { console.log('FAIL', f, e.message); process.exit(1); }
}
const ids = {};
for (const n of ['admin', 'editor', 'a', 'b', 'semclube']) {
  const r = await db.query(`insert into auth.users (email) values ($1) returning id`, [n + '@teste.dev']);
  ids[n] = r.rows[0].id;
}
await db.exec(`insert into public.usuario_papeis (usuario_id, papel) values ('${ids.admin}', 'admin'), ('${ids.editor}', 'editor')`);
await db.exec(`insert into public.direitos_acesso (usuario_id, tipo, valido_ate) values ('${ids.a}', 'teste', now() + interval '30 days'), ('${ids.b}', 'teste', now() + interval '30 days')`);
const rec = [];
for (const [i, st] of [[1, 'publicada'], [2, 'publicada'], [3, 'publicada'], [4, 'publicada'], [5, 'publicada'], [6, 'publicada'], [7, 'rascunho']]) {
  const r = await db.query(`insert into public.receitas (slug, titulo, tempo_preparo_min, status, publicada_em) values ($1, $2, 10, $3, now()) returning id`, ['r' + i, 'Receita ' + i, st]);
  rec.push(r.rows[0].id);
}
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
const itens = (await db.query(`select id from public.itens_acompanhamento order by tipo, ordem`)).rows.map((r) => r.id);
const dias = (rs, extra = {}) => Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex'].map((d, i) => [d, { receitas: [rs[i % rs.length]], itens: [itens[i]], personalizados: [], ...extra }]));
const plano = (o = {}) => ({ titulo: 'Semana de 14/12', semana_inicio: '2026-12-14', etapa_atual: 3, receitas: [{ receita_id: rec[0], preparo: 'preparar' }, { receita_id: rec[1], preparo: 'pronta' }], dias: dias([rec[0], rec[1]]), despensa: ['ovo'], ...o });
const salvar = (who, p) => as(who, `select salvar_planejamento($1::jsonb) id`, [JSON.stringify(p)]).then((r) => r.rows[0].id);

let pa, pb;
await ok('A cria rascunho', async () => { pa = await salvar('a', plano()); const r = await as('a', 'select status, etapa_atual from planejamentos'); eq(r.rows, [{ status: 'rascunho', etapa_atual: 3 }], 'linha'); });
await ok('A lê receitas, dias e despensa do próprio', async () => {
  const r = await as('a', `select (select count(*)::int from planejamento_receitas) r, (select count(*)::int from planejamento_dia_itens) d, (select count(*)::int from planejamento_despensa) p`);
  eq(r.rows[0], { r: 2, d: 10, p: 1 }, 'contagens');
});
await ok('B cria o próprio', async () => { pb = await salvar('b', plano({ titulo: 'Semana B' })); });
await ok('B não vê nada de A (isolamento)', async () => {
  const r = await as('b', `select (select count(*)::int from planejamentos where id = $1) p, (select count(*)::int from planejamento_receitas where planejamento_id = $1) r, (select count(*)::int from planejamento_dia_itens where planejamento_id = $1) d, (select count(*)::int from planejamento_despensa where planejamento_id = $1) x`, [pa]);
  eq(r.rows[0], { p: 0, r: 0, d: 0, x: 0 }, 'vazamento');
});
await ok('equipe (admin) também não lê planejamentos de outras pessoas', async () => { const r = await as('admin', `select count(*)::int c from planejamentos`); eq(r.rows[0].c, 0, 'admin'); });
await denied('B não edita o planejamento de A pelo id', () => salvar('b', plano({ id: pa, titulo: 'invadido' })), /planejamento_nao_encontrado/);
await denied('B não ativa nem arquiva o de A', () => as('b', `select definir_status_planejamento($1, 'arquivado')`, [pa]), /planejamento_nao_encontrado/);
await denied('B não duplica o de A', () => as('b', `select duplicar_planejamento($1, 'x', '2026-12-21')`, [pa]), /planejamento_nao_encontrado/);
await ok('B não apaga o de A (delete direto não afeta nada)', async () => { await as('b', `delete from planejamentos where id = $1`, [pa]); const r = await as('a', `select count(*)::int c from planejamentos`); eq(r.rows[0].c, 1, 'ainda existe'); });
await denied('escrita direta em planejamentos é bloqueada', () => as('a', `insert into planejamentos (titulo, semana_inicio) values ('x', '2026-12-14')`));
await denied('update direto é bloqueado', () => as('a', `update planejamentos set status = 'ativo' where id = $1`, [pa]));
await denied('escrita direta nas tabelas filhas é bloqueada', () => as('a', `insert into planejamento_despensa values ($1, 'x')`, [pa]));
await denied('anon não lê planejamentos', () => as(null, `select * from planejamentos`));
await denied('anon não chama salvar_planejamento', () => as(null, `select salvar_planejamento('{}'::jsonb)`));
await denied('sem acesso ao Clube não cria', () => salvar('semclube', plano()), /sem_acesso_clube/);
await denied('mais receitas que o máximo', () => salvar('a', plano({ receitas: rec.slice(0, 6).map((r) => ({ receita_id: r, preparo: 'preparar' })) })), /limite_receitas/);
await denied('receita repetida', () => salvar('a', plano({ receitas: [{ receita_id: rec[0] }, { receita_id: rec[0] }] })), /receita repetida/);
await denied('receita em rascunho (não publicada)', () => salvar('a', plano({ receitas: [{ receita_id: rec[6] }], dias: {} })), /receita_indisponivel/);
await denied('dia com receita fora da semana', () => salvar('a', plano({ dias: { seg: { receitas: [rec[4]] } } })), /fora da semana/);
await denied('dia inválido', () => salvar('a', plano({ dias: { sab: { receitas: [] } } })), /dia inválido/);
await denied('item personalizado vazio', () => salvar('a', plano({ dias: { seg: { personalizados: ['  '] } } })), /personalizados/);
await denied('título vazio', () => salvar('a', plano({ titulo: ' ' })), /título/);
await ok('itens personalizados são gravados', async () => { await salvar('a', plano({ id: pa, dias: dias([rec[0], rec[1]], { personalizados: ['Água de coco'] }) })); const r = await as('a', `select count(*)::int c from planejamento_dia_itens where tipo = 'personalizado'`); eq(r.rows[0].c, 5, 'personalizados'); });
await denied('ativar incompleto (dia sem receita) falha', async () => { await salvar('a', plano({ id: pa, dias: { seg: { receitas: [rec[0]] } } })); await as('a', `select definir_status_planejamento($1, 'ativo')`, [pa]); }, /planejamento_incompleto/);
await ok('ativar completo', async () => { await salvar('a', plano({ id: pa })); await as('a', `select definir_status_planejamento($1, 'ativo')`, [pa]); const r = await as('a', `select status, etapa_atual from planejamentos where id = $1`, [pa]); eq(r.rows[0], { status: 'ativo', etapa_atual: 6 }, 'ativo'); });
await denied('semana ativa não pode ficar incompleta', () => salvar('a', plano({ id: pa, dias: {} })), /planejamento_incompleto/);
await denied('não volta para rascunho', () => as('a', `select definir_status_planejamento($1, 'rascunho')`, [pa]), /operacao_bloqueada/);
await ok('arquivar', () => as('a', `select definir_status_planejamento($1, 'arquivado')`, [pa]));
await denied('arquivado é somente leitura', () => salvar('a', plano({ id: pa })), /somente leitura/);
let dup;
await ok('reaproveitar semana (duplicar) cria rascunho sem a despensa', async () => {
  dup = (await as('a', `select duplicar_planejamento($1, 'Semana de 21/12', '2026-12-21') id`, [pa])).rows[0].id;
  const r = await as('a', `select p.status, p.etapa_atual, (select count(*)::int from planejamento_receitas where planejamento_id = p.id) r, (select count(*)::int from planejamento_despensa where planejamento_id = p.id) d from planejamentos p where id = $1`, [dup]);
  eq(r.rows[0], { status: 'rascunho', etapa_atual: 5, r: 2, d: 0 }, 'cópia');
});
await ok('reativar arquivado', () => as('a', `select definir_status_planejamento($1, 'ativo')`, [pa]));
await ok('A apaga o próprio (e as filhas somem)', async () => { await as('a', `delete from planejamentos where id = $1`, [dup]); const r = await db.query(`select count(*)::int c from planejamento_receitas where planejamento_id = $1`, [dup]); eq(r.rows[0].c, 0, 'cascata'); });
await ok('sem Clube: ainda lê os próprios planejamentos', async () => {
  await db.exec(`update public.direitos_acesso set revogado_em = now() where usuario_id = '${ids.b}'`);
  const r = await as('b', `select count(*)::int c from planejamentos`); eq(r.rows[0].c, 1, 'lê');
});
await denied('sem Clube: não edita', () => salvar('b', plano({ id: pb })), /sem_acesso_clube/);

// Painel -------------------------------------------------------------------
await ok('usuário lê as regras', async () => { const r = await as('a', `select min_receitas, max_receitas from regras_planejador`); eq(r.rows[0], { min_receitas: 2, max_receitas: 5 }, 'regras'); });
await denied('usuário não altera regras', () => as('a', `select admin_salvar_regras_planejador(1, 3, 2)`));
await denied('editor não altera regras', () => as('editor', `select admin_salvar_regras_planejador(1, 3, 2)`));
await denied('regras inválidas (mín > máx)', () => as('admin', `select admin_salvar_regras_planejador(4, 3, 2)`), /dados_invalidos/);
await ok('admin altera regras e fica na auditoria', async () => {
  await as('admin', `select admin_salvar_regras_planejador(2, 3, 2)`);
  const r = await as('admin', `select acao from admin_listar_auditoria(5)`); if (!r.rows.some((x) => x.acao === 'regras_planejador_alteradas')) throw new Error('sem auditoria');
});
await denied('nova regra vale no servidor (máx 3)', () => salvar('a', plano({ receitas: rec.slice(0, 4).map((r) => ({ receita_id: r })), dias: {} })), /limite_receitas/);
let novo;
await ok('editor cria item de acompanhamento', async () => { novo = (await as('editor', `select admin_salvar_item_acompanhamento($1::jsonb) id`, [JSON.stringify({ tipo: 'fruta', nome: 'Kiwi', emoji: '🥝' })])).rows[0].id; });
await denied('nome repetido', () => as('editor', `select admin_salvar_item_acompanhamento($1::jsonb)`, [JSON.stringify({ tipo: 'fruta', nome: 'kiwi' })]), /já existe/);
await denied('usuário não cria item', () => as('a', `select admin_salvar_item_acompanhamento($1::jsonb)`, [JSON.stringify({ tipo: 'fruta', nome: 'Pera' })]));
await ok('item desativado some para o usuário', async () => {
  await as('editor', `select admin_salvar_item_acompanhamento($1::jsonb)`, [JSON.stringify({ id: novo, tipo: 'fruta', nome: 'Kiwi', ativo: false })]);
  const u = await as('a', `select count(*)::int c from itens_acompanhamento where id = $1`, [novo]); eq(u.rows[0].c, 0, 'usuário');
  const e = await as('editor', `select count(*)::int c from itens_acompanhamento where id = $1`, [novo]); eq(e.rows[0].c, 1, 'equipe');
});
await ok('item desativado não entra em planejamento', async () => {
  await db.exec(`update public.direitos_acesso set revogado_em = null where usuario_id = '${ids.b}'`);
  await salvar('b', plano({ id: pb, dias: { seg: { receitas: [rec[0]], itens: [novo] } } }));
  const r = await as('b', `select count(*)::int c from planejamento_dia_itens where item_id = $1`, [novo]); eq(r.rows[0].c, 0, 'ignorado');
});
await ok('resumo do painel só com números agregados', async () => {
  const r = (await as('editor', `select admin_resumo_planejador() r`)).rows[0].r;
  eq(r.planejamentos.ativos, 1, 'ativos'); eq(r.pessoas_usando, 2, 'pessoas');
  if (JSON.stringify(r).includes(ids.a) || JSON.stringify(r).includes('@')) throw new Error('vazou dado pessoal');
  if (!r.receitas_mais_planejadas.length) throw new Error('sem ranking');
});
await denied('usuário não vê o resumo', () => as('a', `select admin_resumo_planejador()`));
await ok('excluir a conta apaga os planejamentos', async () => { await db.exec(`delete from auth.users where id = '${ids.a}'`); const r = await db.query(`select count(*)::int c from public.planejamentos where usuario_id = $1`, [ids.a]); eq(r.rows[0].c, 0, 'cascata'); });
console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
