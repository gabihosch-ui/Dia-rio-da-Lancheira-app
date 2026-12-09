/**
 * Fase 6 — Comunidade e moderação: testes contra o Supabase de DESENVOLVIMENTO.
 * Verificam as permissões REAIS (RLS, funções e a Edge Function comunidade-foto)
 * com as contas A e B (comuns, recebem acesso de teste ao Clube aqui), ADMIN
 * (papel admin) e C (descartável, sem Clube, apagada no fim).
 *
 * Pré-requisitos: migração 7 aplicada no dev e funções "comunidade-foto" e
 * "excluir-conta" publicadas (ver docs/COMUNIDADE.md).
 * Cobre os cenários 1, 4, 5, 6, 8 e 10 de docs/SEGURANCA.md na comunidade.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { testEnv } from './env';

jest.setTimeout(90000);

function newClient(): SupabaseClient {
  return createClient(testEnv.url, testEnv.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function login(user: { email: string; password: string }, publicName: string) {
  const sb = newClient();
  const first = await sb.auth.signInWithPassword(user);
  if (!first.error) return { sb, id: first.data.user.id, token: first.data.session.access_token, email: user.email };
  if (first.error.code !== 'invalid_credentials') throw first.error;
  const created = await sb.auth.signUp({ ...user, options: { data: { nome: publicName, nome_publico: publicName } } });
  if (created.error || !created.data.session)
    throw created.error ?? new Error('Confirmação de e-mail ligada no projeto dev.');
  return { sb, id: created.data.user!.id, token: created.data.session.access_token, email: user.email };
}

type Who = Awaited<ReturnType<typeof login>>;
let A: Who;
let B: Who;
let C: Who;
let ADMIN: Who;
const grants: string[] = [];
const postsToClean: { who: () => Who; id: string }[] = [];
const run = Date.now().toString(36);
const JPEG = readFileSync(join(__dirname, '..', '..', 'supabase', 'functions', '_shared', 'fixtures', 'com-gps.jpg'));

function upload(token: string | null, body: BodyInit, finalidade = 'publicacao', contentType = 'image/jpeg') {
  return fetch(`${testEnv.url}/functions/v1/comunidade-foto?finalidade=${finalidade}`, {
    method: 'POST',
    headers: { apikey: testEnv.anonKey, 'Content-Type': contentType, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
  });
}

async function newPost(who: Who, text: string, fotos: string[] = []) {
  const { data, error } = await who.sb.rpc('criar_publicacao', { p_tipo: 'relato', p_texto: text, p_fotos: fotos });
  if (error) throw new Error(`criar_publicacao: ${error.message}`);
  postsToClean.push({ who: () => who, id: data as string });
  return data as string;
}

async function feedIds(who: Who | SupabaseClient) {
  const sb = 'sb' in who ? who.sb : who;
  const { data, error } = await sb.rpc('listar_feed', { p_limite: 50 });
  if (error) throw error;
  return (data as { id: string }[]).map((r) => r.id);
}

beforeAll(async () => {
  A = await login(testEnv.userA, 'Teste A');
  B = await login(testEnv.userB, 'Teste B');
  ADMIN = await login(testEnv.admin, 'Teste Admin');
  C = await login({ email: `teste.comunidade.${run}@example.com`, password: `Teste${run}123` }, 'Teste C');
  const roles = await ADMIN.sb.from('usuario_papeis').select('papel').eq('usuario_id', ADMIN.id);
  if (!roles.data?.some((r) => r.papel === 'admin')) throw new Error(`A conta ${testEnv.admin.email} ainda não é admin.`);
  for (const who of [A, B]) {
    const g = await ADMIN.sb.rpc('admin_conceder_acesso_teste', { p_email: who.email, p_dias: 1, p_motivo: 'testes da comunidade' });
    if (g.error) throw new Error(`conceder acesso: ${g.error.message}`);
    grants.push(g.data as string);
  }
  // Garante estado limpo entre execuções.
  await A.sb.rpc('bloquear', { p_usuario: B.id, p_bloquear: false });
  await B.sb.rpc('bloquear', { p_usuario: A.id, p_bloquear: false });
  await ADMIN.sb.rpc('mod_suspender', { p_usuario: B.id, p_dias: 0, p_motivo: '' });
});

afterAll(async () => {
  for (const p of postsToClean) {
    const r = await p.who().sb.rpc('excluir_publicacao', { p_id: p.id });
    if (!r.error && Array.isArray(r.data) && r.data.length) await p.who().sb.storage.from('comunidade').remove(r.data);
  }
  await A?.sb.rpc('bloquear', { p_usuario: B.id, p_bloquear: false });
  await ADMIN?.sb.rpc('mod_suspender', { p_usuario: B.id, p_dias: 0, p_motivo: '' });
  for (const g of grants) await ADMIN?.sb.rpc('admin_revogar_acesso', { p_id: g });
  await Promise.all([A?.sb.auth.signOut(), B?.sb.auth.signOut(), ADMIN?.sb.auth.signOut()]);
});

describe('1. quem pode participar', () => {
  it('sem login não lê nada da comunidade', async () => {
    const anon = newClient();
    expect((await anon.rpc('listar_feed')).error).not.toBeNull();
    const { data } = await anon.from('publicacoes').select('id');
    expect(data ?? []).toHaveLength(0);
  });

  it('conta sem Clube lê o feed, mas não publica, comenta nem curte', async () => {
    const post = await newPost(A, `Post do A ${run}`);
    expect(await feedIds(C)).toContain(post);
    const s = await C.sb.rpc('minha_situacao_comunidade').single<{ pode_participar: boolean }>();
    expect(s.data?.pode_participar).toBe(false);
    expect((await C.sb.rpc('criar_publicacao', { p_tipo: 'dica', p_texto: 'oi oi oi' })).error?.message).toMatch(/requer_clube/);
    expect((await C.sb.rpc('comentar', { p_publicacao: post, p_texto: 'oi' })).error?.message).toMatch(/requer_clube/);
    expect((await C.sb.rpc('curtir', { p_publicacao: post, p_curtir: true })).error?.message).toMatch(/requer_clube/);
  });

  it('ninguém escreve direto nas tabelas (só pelas funções)', async () => {
    const ins = await A.sb.from('publicacoes').insert({ autor_id: A.id, tipo: 'dica', texto: 'direto' });
    expect(ins.error).not.toBeNull();
    const upd = await A.sb.from('publicacoes').update({ total_curtidas: 999 }).eq('autor_id', A.id).select('id');
    expect(upd.error !== null || (upd.data ?? []).length === 0).toBe(true);
    const sus = await B.sb.from('perfis_publicos').update({ suspenso_ate: null }).eq('id', B.id).select('id');
    expect(sus.error).not.toBeNull();
  });
});

describe('2. isolamento entre pessoas', () => {
  let post = '';
  beforeAll(async () => {
    post = await newPost(A, `Isolamento ${run}`);
  });

  it('B não edita nem exclui publicação de A', async () => {
    expect((await B.sb.rpc('editar_publicacao', { p_id: post, p_texto: 'hack' })).error?.message).toMatch(/nao_encontrado/);
    expect((await B.sb.rpc('excluir_publicacao', { p_id: post })).error?.message).toMatch(/nao_encontrado/);
  });

  it('curtida e comentário de B avisam A; B não lê as notificações de A', async () => {
    expect((await B.sb.rpc('curtir', { p_publicacao: post, p_curtir: true })).data).toBe(1);
    expect((await B.sb.rpc('comentar', { p_publicacao: post, p_texto: 'Que lindo!' })).error).toBeNull();
    const mine = await A.sb.from('notificacoes').select('tipo, dados').contains('dados', { publicacao_id: post });
    expect(mine.data?.map((n) => n.tipo).sort()).toEqual(['comunidade_comentario', 'comunidade_curtida']);
    const spy = await B.sb.from('notificacoes').select('id').eq('usuario_id', A.id);
    expect(spy.data).toHaveLength(0);
  });

  it('A não vê quem curtiu pela tabela (só os próprios)', async () => {
    const { data } = await A.sb.from('curtidas').select('usuario_id').eq('publicacao_id', post);
    expect(data).toHaveLength(0);
  });

  it('B não vê os aparelhos de push de A', async () => {
    const token = `ExponentPushToken[teste${run}abcdef]`;
    expect((await A.sb.rpc('registrar_dispositivo_push', { p_token: token, p_plataforma: 'android' })).error).toBeNull();
    expect((await B.sb.from('dispositivos_push').select('token').eq('token', token)).data).toHaveLength(0);
    await A.sb.rpc('remover_dispositivo_push', { p_token: token });
  });
});

describe('3. bloqueio', () => {
  it('A bloqueia B: nenhum vê o outro e B não interage', async () => {
    const post = await newPost(A, `Bloqueio ${run}`);
    const postB = await newPost(B, `Post do B ${run}`);
    expect((await A.sb.rpc('bloquear', { p_usuario: B.id, p_bloquear: true })).error).toBeNull();
    expect(await feedIds(B)).not.toContain(post);
    expect(await feedIds(A)).not.toContain(postB);
    expect((await B.sb.rpc('comentar', { p_publicacao: post, p_texto: 'oi' })).error?.message).toMatch(/nao_encontrado/);
    expect((await B.sb.rpc('obter_perfil_publico', { p_id: A.id })).data).toHaveLength(0);
    expect((await B.sb.from('bloqueios').select('*')).data ?? []).toHaveLength(0);
    await A.sb.rpc('bloquear', { p_usuario: B.id, p_bloquear: false });
    expect(await feedIds(B)).toContain(post);
  });
});

describe('4. denúncias e moderação', () => {
  it('usuário comum não acessa a fila nem modera (cenário 5)', async () => {
    expect((await B.sb.rpc('mod_listar_fila')).error).not.toBeNull();
    expect((await B.sb.rpc('mod_definir_moderacao', { p_alvo_tipo: 'publicacao', p_alvo_id: postsToClean[0].id, p_moderacao: 'oculta' })).error).not.toBeNull();
    expect((await B.sb.rpc('mod_suspender', { p_usuario: A.id, p_dias: 3, p_motivo: 'x' })).error).not.toBeNull();
  });

  it('denúncia → fila → ocultar → autor avisado → restaurar', async () => {
    const post = await newPost(A, `Denúncia ${run}`);
    expect((await B.sb.rpc('denunciar', { p_alvo_tipo: 'publicacao', p_alvo_id: post, p_motivo: 'spam', p_detalhes: 'teste' })).error).toBeNull();
    expect((await A.sb.rpc('denunciar', { p_alvo_tipo: 'publicacao', p_alvo_id: post, p_motivo: 'spam' })).error?.message).toMatch(/próprio/);
    const fila = await ADMIN.sb.rpc('mod_listar_fila');
    const item = (fila.data as { alvo_id: string; total_denuncias: number }[]).find((i) => i.alvo_id === post);
    expect(item?.total_denuncias).toBe(1);

    expect((await ADMIN.sb.rpc('mod_definir_moderacao', { p_alvo_tipo: 'publicacao', p_alvo_id: post, p_moderacao: 'oculta', p_motivo: 'Teste' })).error).toBeNull();
    expect(await feedIds(B)).not.toContain(post);
    expect(await feedIds(A)).toContain(post); // a autora ainda vê, marcada como oculta
    const aviso = await A.sb.from('notificacoes').select('corpo').eq('tipo', 'comunidade_moderacao').contains('dados', { publicacao_id: post });
    expect(aviso.data?.[0]?.corpo).toBe('Motivo: Teste');

    expect((await ADMIN.sb.rpc('mod_definir_moderacao', { p_alvo_tipo: 'publicacao', p_alvo_id: post, p_moderacao: 'visivel' })).error).toBeNull();
    expect((await ADMIN.sb.rpc('mod_resolver_denuncias', { p_alvo_tipo: 'publicacao', p_alvo_id: post, p_procedente: false })).data).toBe(1);
    expect(await feedIds(B)).toContain(post);
  });

  it('suspensão pausa a participação e é desfeita', async () => {
    const post = postsToClean[0].id;
    expect((await ADMIN.sb.rpc('mod_suspender', { p_usuario: B.id, p_dias: 1, p_motivo: 'Teste automático' })).error).toBeNull();
    expect((await B.sb.rpc('comentar', { p_publicacao: post, p_texto: 'oi' })).error?.message).toMatch(/conta_suspensa/);
    expect((await ADMIN.sb.rpc('mod_suspender', { p_usuario: B.id, p_dias: 0, p_motivo: '' })).error).toBeNull();
    expect((await B.sb.rpc('comentar', { p_publicacao: post, p_texto: 'voltei' })).error).toBeNull();
  });
});

describe('5. fotos (cenário 8: upload inválido)', () => {
  let pathA = '';

  it('sem login a função recusa', async () => {
    expect((await upload(null, new Uint8Array(JPEG))).status).toBe(401);
  });

  it('arquivo que não é imagem é recusado, mesmo dizendo ser JPEG', async () => {
    const r = await upload(A.token, new TextEncoder().encode('<html><script>alert(1)</script></html>'));
    expect(r.status).toBe(415);
    expect((await r.json()).error).toBe('unsupported_type');
  });

  it('arquivo grande demais é recusado', async () => {
    const big = new Uint8Array(6 * 1024 * 1024);
    big.set([0xff, 0xd8, 0xff]);
    expect((await upload(A.token, big)).status).toBe(413);
  });

  it('JPEG truncado é recusado', async () => {
    const r = await upload(A.token, new Uint8Array(JPEG.subarray(0, 40)));
    expect(r.status).toBe(415);
  });

  it('conta sem Clube não envia foto de publicação', async () => {
    const r = await upload(C.token, new Uint8Array(JPEG));
    expect(r.status).toBe(403);
  });

  it('foto válida: nome gerado pelo servidor, sem EXIF, na pasta da pessoa', async () => {
    const r = await upload(A.token, new Uint8Array(JPEG));
    expect(r.status).toBe(200);
    const body = await r.json();
    pathA = body.path;
    expect(pathA).toMatch(new RegExp(`^${A.id}/[0-9a-f-]{36}\\.jpg$`));
    const dl = await A.sb.storage.from('comunidade').download(pathA);
    const bytes = Buffer.from(await dl.data!.arrayBuffer());
    expect(bytes.includes(Buffer.from('Exif'))).toBe(false);
    expect(bytes.includes(Buffer.from('CameraTeste'))).toBe(false);
  });

  it('B não lê a foto antes de ela estar numa publicação visível', async () => {
    const s = await B.sb.storage.from('comunidade').createSignedUrl(pathA, 60);
    expect(s.error).not.toBeNull();
  });

  it('B não usa a foto enviada por A (cenário 6)', async () => {
    const r = await B.sb.rpc('criar_publicacao', { p_tipo: 'dica', p_texto: `Foto alheia ${run}`, p_fotos: [pathA] });
    expect(r.error?.message).toMatch(/foto_invalida/);
  });

  it('A publica com a foto; B passa a ver; com bloqueio, deixa de ver', async () => {
    await newPost(A, `Com foto ${run}`, [pathA]);
    expect((await B.sb.storage.from('comunidade').createSignedUrl(pathA, 60)).error).toBeNull();
    await A.sb.rpc('bloquear', { p_usuario: B.id, p_bloquear: true });
    expect((await B.sb.storage.from('comunidade').createSignedUrl(pathA, 60)).error).not.toBeNull();
    await A.sb.rpc('bloquear', { p_usuario: B.id, p_bloquear: false });
  });

  it('o app não grava direto no bucket', async () => {
    const r = await A.sb.storage.from('comunidade').upload(`${A.id}/direto-${run}.jpg`, new Uint8Array(JPEG), { contentType: 'image/jpeg' });
    expect(r.error).not.toBeNull();
  });
});

describe('6. exclusão de conta (cenário 10)', () => {
  it('apaga a foto de perfil e os dados da comunidade da pessoa', async () => {
    const up = await upload(C.token, new Uint8Array(JPEG), 'avatar');
    expect(up.status).toBe(200);
    const { path } = await up.json();
    expect((await C.sb.rpc('definir_avatar', { p_path: path })).error).toBeNull();
    expect((await A.sb.storage.from('comunidade').createSignedUrl(path, 60)).error).toBeNull();

    const del = await fetch(`${testEnv.url}/functions/v1/excluir-conta`, {
      method: 'POST',
      headers: { apikey: testEnv.anonKey, Authorization: `Bearer ${C.token}` },
    });
    expect(del.status).toBe(200);
    const after = await ADMIN.sb.storage.from('comunidade').createSignedUrl(path, 60);
    expect(after.error).not.toBeNull();
  });
});
