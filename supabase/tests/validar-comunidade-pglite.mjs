// Validação LOCAL da migração 7 (Comunidade e moderação) com PGlite (Postgres em memória),
// sem tocar no Supabase remoto. Simula o mínimo do Supabase (papéis, auth.users, auth.uid(), storage).
//
// Uso (na raiz do projeto):
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/validar-comunidade-pglite.mjs .
import { PGlite } from '@electric-sql/pglite';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import fs from 'node:fs';

const dir = process.argv[2] ?? '.';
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
grant select, insert, update, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$;
alter default privileges in schema public grant all on tables to anon, authenticated;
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
for (const n of ['ana', 'bia', 'caio', 'mod', 'admin', 'dani', 'edu']) {
  const r = await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [
    n + '@teste.dev',
    { nome_publico: n.toUpperCase() },
  ]);
  ids[n] = r.rows[0].id;
}
// ana, bia, dani, edu: Clube (acesso de teste). caio: sem Clube. mod: moderador. admin: admin.
for (const n of ['ana', 'bia', 'dani', 'edu']) {
  await db.exec(`insert into public.direitos_acesso (usuario_id, tipo, valido_ate) values ('${ids[n]}', 'teste', now() + interval '10 days')`);
}
await db.exec(`insert into public.usuario_papeis (usuario_id, papel) values ('${ids.mod}', 'moderador'), ('${ids.admin}', 'admin')`);

// Simula a Edge Function (service role) registrando um envio de foto.
async function envio(who, finalidade = 'publicacao') {
  const path = `${ids[who]}/${crypto.randomUUID()}.jpg`;
  await db.query(`insert into public.envios_foto (path, usuario_id, finalidade, bytes, largura, altura) values ($1, $2, $3, 1000, 800, 600)`, [path, ids[who], finalidade]);
  await db.query(`insert into storage.objects (bucket_id, name) values ('comunidade', $1)`, [path]);
  return path;
}

let pass = 0;
let fail = 0;
async function as(who, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who ? ids[who] : ''}', false);`);
  await db.exec(who ? 'set role authenticated' : 'set role anon');
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role');
  }
}
async function ok(name, fn) {
  try {
    await fn();
    pass++;
    console.log('  ✓', name);
  } catch (e) {
    fail++;
    console.log('  ✗', name, '-', e.message);
  }
}
async function denied(name, fn, re = /permissao_negada|permission denied/) {
  try {
    await fn();
    fail++;
    console.log('  ✗', name, '- deveria falhar');
  } catch (e) {
    if (re.test(e.message)) {
      pass++;
      console.log('  ✓', name);
    } else {
      fail++;
      console.log('  ✗', name, '- erro inesperado:', e.message);
    }
  }
}
const eq = (a, b, m) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
};
const one = async (who, sql, params) => (await as(who, sql, params)).rows[0];

console.log('\nPublicar');
let foto1;
let pubAna;
await ok('ana (Clube) publica com foto', async () => {
  foto1 = await envio('ana');
  pubAna = (await one('ana', `select criar_publicacao('relato', '  Lancheira de hoje!  ', array[$1]) id`, [foto1])).id;
  const r = await one('bia', `select texto, jsonb_array_length(fotos) n from listar_feed() where id = $1`, [pubAna]);
  eq(r, { texto: 'Lancheira de hoje!', n: 1 }, 'feed');
});
await denied('caio (sem Clube) não publica', () => as('caio', `select criar_publicacao('dica', 'Oi')`), /requer_clube/);
await ok('caio (sem Clube) lê o feed', async () => {
  const r = await as('caio', `select id from listar_feed()`);
  eq(r.rows.length, 1, 'feed');
});
await denied('anon não lê publicações', () => as(null, `select * from publicacoes`));
await denied('anon não chama listar_feed', () => as(null, `select * from listar_feed()`));
await denied('escrita direta na tabela é negada', () => as('ana', `insert into publicacoes (autor_id, tipo, texto) values ('${ids.ana}', 'dica', 'x')`));
await denied('editar total_curtidas direto é negado', () => as('ana', `update publicacoes set total_curtidas = 999`));
await denied('bia não usa a foto da ana', async () => {
  const f = await envio('ana');
  await as('bia', `select criar_publicacao('dica', 'Roubando foto', array[$1])`, [f]);
}, /foto_invalida/);
await denied('foto já usada não é reaproveitada', () => as('ana', `select criar_publicacao('dica', 'De novo', array[$1])`, [foto1]), /foto_invalida/);
await denied('caminho inventado é recusado', () => as('ana', `select criar_publicacao('dica', 'Inventado', array['${ids.ana}/x.jpg'])`), /foto_invalida/);
await denied('mais de 3 fotos é recusado', async () => {
  const fs4 = [await envio('ana'), await envio('ana'), await envio('ana'), await envio('ana')];
  await as('ana', `select criar_publicacao('dica', 'Muitas fotos', $1::text[])`, [fs4]);
}, /no máximo 3 fotos/);
await denied('texto vazio é recusado', () => as('ana', `select criar_publicacao('dica', '   ')`), /dados_invalidos/);
await denied('texto com mais de 2000 é recusado', () => as('ana', `select criar_publicacao('dica', repeat('a', 2001))`), /dados_invalidos/);
await denied('mais de 2 links é recusado', () => as('ana', `select criar_publicacao('dica', 'http://a.com http://b.com www.c.com')`), /links/);
await denied('publicação repetida é recusada', () => as('ana', `select criar_publicacao('relato', 'Lancheira de hoje!')`), /publicacao_repetida/);
await ok('limite diário de publicações', async () => {
  for (let i = 0; i < 9; i++) await as('dani', `select criar_publicacao('dica', $1)`, ['Dica ' + i]);
  await as('dani', `select criar_publicacao('dica', 'Dica 9')`);
  try {
    await as('dani', `select criar_publicacao('dica', 'Dica 10')`);
    throw new Error('não limitou');
  } catch (e) {
    if (!/limite_excedido/.test(e.message)) throw e;
  }
});
await denied('bia não edita publicação da ana', () => as('bia', `select editar_publicacao($1, 'hack')`, [pubAna]), /nao_encontrado/);
await denied('bia não exclui publicação da ana', () => as('bia', `select excluir_publicacao($1)`, [pubAna]), /nao_encontrado/);
await ok('ana edita a própria', async () => {
  await as('ana', `select editar_publicacao($1, 'Lancheira de hoje (editado)')`, [pubAna]);
});

console.log('\nCurtidas e comentários');
await ok('bia curte e ana recebe UMA notificação', async () => {
  const r = await one('bia', `select curtir($1, true) n`, [pubAna]);
  eq(r.n, 1, 'total');
  await as('bia', `select curtir($1, false)`, [pubAna]);
  await as('bia', `select curtir($1, true)`, [pubAna]);
  const n = await one('ana', `select count(*)::int c from notificacoes where tipo = 'comunidade_curtida'`);
  eq(n.c, 1, 'notificações');
});
await ok('curtir duas vezes não duplica', async () => {
  const r = await one('bia', `select curtir($1, true) n`, [pubAna]);
  eq(r.n, 1, 'total');
});
await denied('caio (sem Clube) não curte', () => as('caio', `select curtir($1, true)`, [pubAna]), /requer_clube/);
await ok('curtida_por_mim é por pessoa', async () => {
  eq((await one('bia', `select curtida_por_mim c from listar_feed() where id = $1`, [pubAna])).c, true, 'bia');
  eq((await one('edu', `select curtida_por_mim c from listar_feed() where id = $1`, [pubAna])).c, false, 'edu');
});
await ok('ana não vê as curtidas da bia na tabela', async () => {
  eq((await as('ana', `select * from curtidas`)).rows.length, 0, 'curtidas');
});
let comBia;
await ok('bia comenta e ana é avisada', async () => {
  comBia = (await one('bia', `select comentar($1, 'Que lindo!') id`, [pubAna])).id;
  const n = await one('ana', `select count(*)::int c from notificacoes where tipo = 'comunidade_comentario'`);
  eq(n.c, 1, 'notificação');
  eq((await one('caio', `select total_comentarios t from listar_feed() where id = $1`, [pubAna])).t, 1, 'contador');
});
await denied('caio (sem Clube) não comenta', () => as('caio', `select comentar($1, 'oi')`, [pubAna]), /requer_clube/);
await ok('bia não lê notificações da ana', async () => {
  eq((await as('bia', `select * from notificacoes where usuario_id = '${ids.ana}'`)).rows.length, 0, 'notificações');
});
await ok('ana (dona da publicação) apaga comentário da bia', async () => {
  const c = (await one('edu', `select comentar($1, 'Comentário do Edu') id`, [pubAna])).id;
  await as('ana', `select excluir_comentario($1)`, [c]);
});
await denied('edu não apaga comentário da bia', () => as('edu', `select excluir_comentario($1)`, [comBia]), /nao_encontrado/);

console.log('\nBloqueios');
let pubEdu;
await ok('ana bloqueia edu: não veem as publicações um do outro', async () => {
  pubEdu = (await one('edu', `select criar_publicacao('pergunta', 'Alguém tem receita de muffin?') id`)).id;
  await as('edu', `select curtir($1, true)`, [pubAna]);
  await as('ana', `select bloquear($1, true)`, [ids.edu]);
  eq((await as('ana', `select id from listar_feed() where id = $1`, [pubEdu])).rows.length, 0, 'ana não vê edu');
  eq((await as('edu', `select id from listar_feed() where id = $1`, [pubAna])).rows.length, 0, 'edu não vê ana');
  eq((await as('ana', `select id from publicacoes where id = $1`, [pubEdu])).rows.length, 0, 'tabela');
  eq((await one('bia', `select total_curtidas t from listar_feed() where id = $1`, [pubAna])).t, 1, 'curtida do edu desfeita');
});
await denied('edu bloqueado não comenta na ana', () => as('edu', `select comentar($1, 'oi')`, [pubAna]), /nao_encontrado/);
await denied('edu bloqueado não curte a ana', () => as('edu', `select curtir($1, true)`, [pubAna]), /nao_encontrado/);
await ok('edu não vê o perfil de quem o bloqueou', async () => {
  eq((await as('edu', `select * from obter_perfil_publico($1)`, [ids.ana])).rows.length, 0, 'perfil');
});
await ok('edu não vê as fotos da ana (storage)', async () => {
  eq((await as('edu', `select name from storage.objects where name = $1`, [foto1])).rows.length, 0, 'foto');
  eq((await as('bia', `select name from storage.objects where name = $1`, [foto1])).rows.length, 1, 'bia vê');
});
await ok('edu não sabe que foi bloqueado (não lê bloqueios da ana)', async () => {
  eq((await as('edu', `select * from bloqueios`)).rows.length, 0, 'bloqueios');
  eq((await as('ana', `select * from listar_bloqueados()`)).rows.length, 1, 'lista da ana');
});
await denied('não bloqueia a si mesma', () => as('ana', `select bloquear($1, true)`, [ids.ana]), /dados_invalidos/);
await ok('ana desbloqueia edu', async () => {
  await as('ana', `select bloquear($1, false)`, [ids.edu]);
  eq((await as('ana', `select id from listar_feed() where id = $1`, [pubEdu])).rows.length, 1, 'volta a ver');
});

console.log('\nDenúncias e moderação');
await denied('não denuncia o próprio conteúdo', () => as('ana', `select denunciar('publicacao', $1, 'spam')`, [pubAna]), /próprio/);
await ok('3 denúncias colocam em revisão (some do feed, autora ainda vê)', async () => {
  await as('bia', `select denunciar('publicacao', $1, 'spam', 'propaganda')`, [pubEdu]);
  await as('bia', `select denunciar('publicacao', $1, 'spam')`, [pubEdu]); // repetida: ignorada
  await as('caio', `select denunciar('publicacao', $1, 'ofensivo')`, [pubEdu]); // sem Clube também denuncia
  eq((await as('dani', `select id from listar_feed() where id = $1`, [pubEdu])).rows.length, 1, 'ainda visível com 2');
  await as('ana', `select denunciar('publicacao', $1, 'inadequado')`, [pubEdu]);
  eq((await as('dani', `select id from listar_feed() where id = $1`, [pubEdu])).rows.length, 0, 'oculta para outros');
  eq((await one('edu', `select moderacao m from listar_feed() where id = $1`, [pubEdu])).m, 'em_revisao', 'autor vê');
});
await ok('denunciante vê só as próprias denúncias', async () => {
  eq((await as('bia', `select id, status from denuncias`)).rows.length, 1, 'bia');
});
await denied('usuário não lê detalhes da denúncia', () => as('bia', `select detalhes from denuncias`));
await denied('usuário comum não vê a fila', () => as('bia', `select * from mod_listar_fila()`));
await denied('usuário comum não modera', () => as('bia', `select mod_definir_moderacao('publicacao', $1, 'oculta')`, [pubAna]));
await denied('usuário comum não suspende', () => as('bia', `select mod_suspender($1, 3, 'teste')`, [ids.edu]));
await ok('moderador vê a fila agrupada', async () => {
  const r = await as('mod', `select * from mod_listar_fila()`);
  eq(r.rows.length, 1, 'itens');
  eq(r.rows[0].total_denuncias, 3, 'total');
  eq(r.rows[0].autor_nome, 'EDU', 'autor');
});
await ok('moderador vê o conteúdo em revisão', async () => {
  eq((await as('mod', `select id from publicacoes where id = $1`, [pubEdu])).rows.length, 1, 'mod');
});
await ok('improcedente: volta a aparecer', async () => {
  const r = await one('mod', `select mod_resolver_denuncias('publicacao', $1, false) n`, [pubEdu]);
  eq(r.n, 3, 'resolvidas');
  eq((await as('dani', `select id from listar_feed() where id = $1`, [pubEdu])).rows.length, 1, 'visível');
});
await ok('ocultar: autor é avisado e auditoria registra', async () => {
  await as('mod', `select mod_definir_moderacao('publicacao', $1, 'oculta', 'Fora do tema')`, [pubEdu]);
  eq((await as('dani', `select id from listar_feed() where id = $1`, [pubEdu])).rows.length, 0, 'oculta');
  const n = await one('edu', `select corpo from notificacoes where tipo = 'comunidade_moderacao'`);
  eq(n.corpo, 'Motivo: Fora do tema', 'aviso');
  const a = await as('admin', `select * from admin_listar_auditoria(5)`);
  if (!a.rows.some((x) => x.acao === 'moderacao_oculta' && x.ator_email === 'mod@teste.dev')) throw new Error('sem auditoria');
});
await denied('ninguém curte conteúdo oculto', () => as('bia', `select curtir($1, true)`, [pubEdu]), /nao_encontrado/);
await ok('comentário denunciado e ocultado some para os outros', async () => {
  await as('ana', `select denunciar('comentario', $1, 'ofensivo')`, [comBia]);
  await as('mod', `select mod_definir_moderacao('comentario', $1, 'oculta')`, [comBia]);
  eq((await as('dani', `select * from listar_comentarios($1)`, [pubAna])).rows.length, 0, 'oculto');
  eq((await as('bia', `select * from listar_comentarios($1)`, [pubAna])).rows.length, 1, 'autora vê');
});
await ok('suspensão impede participar e é registrada', async () => {
  await as('mod', `select mod_suspender($1, 3, 'Spam repetido')`, [ids.edu]);
  const s = await one('edu', `select * from minha_situacao_comunidade()`);
  eq(s.pode_participar, false, 'pode_participar');
  try {
    await as('edu', `select comentar($1, 'oi')`, [pubAna]);
    throw new Error('comentou suspenso');
  } catch (e) {
    if (!/conta_suspensa/.test(e.message)) throw e;
  }
  await as('mod', `select mod_suspender($1, 0, '')`, [ids.edu]);
  eq((await one('edu', `select * from minha_situacao_comunidade()`)).pode_participar, true, 'liberado');
});
await denied('pessoa não altera a própria suspensão', () => as('edu', `update perfis_publicos set suspenso_ate = null where id = '${ids.edu}'`));
await denied('moderador não suspende admin', () => as('mod', `select mod_suspender($1, 3, 'teste')`, [ids.admin]), /operacao_bloqueada/);
await ok('moderador vê foto de conteúdo oculto; outros não', async () => {
  const f = await envio('edu');
  const p = (await one('edu', `select criar_publicacao('dica', 'Com foto', array[$1]) id`, [f])).id;
  await as('mod', `select mod_definir_moderacao('publicacao', $1, 'oculta')`, [p]);
  eq((await as('mod', `select name from storage.objects where name = $1`, [f])).rows.length, 1, 'mod');
  eq((await as('bia', `select name from storage.objects where name = $1`, [f])).rows.length, 0, 'bia');
  eq((await as('edu', `select name from storage.objects where name = $1`, [f])).rows.length, 1, 'dono');
});
await ok('mod_resumo', async () => {
  const r = await one('mod', `select mod_resumo() r`);
  if (typeof r.r.denuncias_abertas !== 'number') throw new Error(JSON.stringify(r));
});

console.log('\nFotos, avatar e storage (cenário 8)');
await denied('app não grava no bucket direto', () => as('ana', `insert into storage.objects (bucket_id, name) values ('comunidade', '${ids.ana}/x.jpg')`), /row-level security|permission denied/);
await denied('app não lê envios_foto', () => as('ana', `select * from envios_foto`));
await denied('app não registra envio de foto', () => as('ana', `insert into envios_foto (path, usuario_id, finalidade, bytes) values ('${ids.ana}/${crypto.randomUUID()}.jpg', '${ids.ana}', 'publicacao', 10)`));
await ok('caminho fora da pasta da pessoa é rejeitado pelo banco', async () => {
  try {
    await db.query(`insert into public.envios_foto (path, usuario_id, finalidade, bytes) values ($1, $2, 'publicacao', 10)`, [`${ids.bia}/${crypto.randomUUID()}.jpg`, ids.ana]);
    throw new Error('aceitou');
  } catch (e) {
    if (!/check/.test(e.message)) throw e;
  }
});
await ok('extensão inválida é rejeitada pelo banco', async () => {
  try {
    await db.query(`insert into public.envios_foto (path, usuario_id, finalidade, bytes) values ($1, $2, 'publicacao', 10)`, [`${ids.ana}/${crypto.randomUUID()}.exe`, ids.ana]);
    throw new Error('aceitou');
  } catch (e) {
    if (!/check/.test(e.message)) throw e;
  }
});
await denied('caio (sem Clube) não pode enviar foto de publicação', () => as('caio', `select pode_enviar_foto('publicacao')`), /requer_clube/);
await ok('caio (sem Clube) pode enviar foto de perfil', () => as('caio', `select pode_enviar_foto('avatar')`));
await denied('finalidade desconhecida', () => as('ana', `select pode_enviar_foto('outra')`), /dados_invalidos/);
await denied('avatar_path direto é negado', () => as('ana', `update perfis_publicos set avatar_path = 'x' where id = '${ids.ana}'`));
await denied('avatar de outra pessoa é recusado', async () => {
  const f = await envio('bia', 'avatar');
  await as('ana', `select definir_avatar($1)`, [f]);
}, /foto_invalida/);
await ok('avatar próprio é aceito e visível para outros', async () => {
  const f = await envio('ana', 'avatar');
  await as('ana', `select definir_avatar($1)`, [f]);
  eq((await one('caio', `select autor_avatar a from listar_feed() where id = $1`, [pubAna])).a, f, 'feed');
  eq((await as('caio', `select name from storage.objects where name = $1`, [f])).rows.length, 1, 'storage');
});
await ok('dono apaga arquivo próprio; não o de outra pessoa', async () => {
  const f = await envio('bia');
  await as('ana', `delete from storage.objects where name = $1`, [f]);
  eq((await db.query(`select 1 from storage.objects where name = $1`, [f])).rows.length, 1, 'ana não apagou');
  await as('bia', `delete from storage.objects where name = $1`, [f]);
  eq((await db.query(`select 1 from storage.objects where name = $1`, [f])).rows.length, 0, 'bia apagou');
});
await ok('excluir publicação devolve as fotos e limpa registros', async () => {
  const f = await envio('bia');
  const p = (await one('bia', `select criar_publicacao('dica', 'Para apagar', array[$1]) id`, [f])).id;
  const r = await one('bia', `select excluir_publicacao($1) paths`, [p]);
  eq(r.paths, [f], 'paths');
  eq((await db.query(`select 1 from public.envios_foto where path = $1`, [f])).rows.length, 0, 'envio');
});

console.log('\nPush');
await ok('registra aparelho e troca de conta no mesmo celular', async () => {
  const t = 'ExponentPushToken[abcdefghij1234567890]';
  await as('ana', `select registrar_dispositivo_push($1, 'android')`, [t]);
  eq((await as('ana', `select * from dispositivos_push`)).rows.length, 1, 'ana');
  await as('bia', `select registrar_dispositivo_push($1, 'android')`, [t]);
  eq((await as('ana', `select * from dispositivos_push`)).rows.length, 0, 'ana perdeu');
  eq((await as('bia', `select * from dispositivos_push`)).rows.length, 1, 'bia');
});
await denied('token inválido é recusado', () => as('ana', `select registrar_dispositivo_push('qualquer', 'android')`), /dados_invalidos/);
await ok('marcar todas como lidas só afeta as próprias', async () => {
  await as('ana', `select marcar_notificacoes_lidas()`);
  eq((await one('ana', `select count(*)::int c from notificacoes where lida_em is null`)).c, 0, 'ana');
  const b = await db.query(`select count(*)::int c from public.notificacoes where usuario_id = $1 and lida_em is null`, [ids.edu]);
  if (b.rows[0].c === 0) throw new Error('marcou as do edu');
});

console.log('\nExclusão de conta');
await ok('apagar a conta apaga publicações, comentários e curtidas', async () => {
  await db.query(`delete from auth.users where id = $1`, [ids.bia]);
  const r = await db.query(`select (select count(*) from public.comentarios where autor_id = $1)::int c,
    (select count(*) from public.curtidas where usuario_id = $1)::int l,
    (select count(*) from public.publicacoes where autor_id = $1)::int p`, [ids.bia]);
  eq(r.rows[0], { c: 0, l: 0, p: 0 }, 'restos');
  eq((await one('ana', `select total_curtidas t, total_comentarios c from listar_feed() where id = $1`, [pubAna])), { t: 0, c: 0 }, 'contadores');
});

console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
