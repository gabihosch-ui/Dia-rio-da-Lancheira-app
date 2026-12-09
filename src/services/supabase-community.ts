/**
 * Comunidade e notificações no Supabase do app.
 * Toda regra (quem pode publicar, bloqueios, moderação, limites) é decidida no
 * banco pelas funções da migração 7; o app só chama e interpreta a resposta.
 * Fotos ficam num bucket PRIVADO: o app recebe URLs assinadas e temporárias.
 */
import { FunctionsHttpError, type PostgrestError } from '@supabase/supabase-js';

import type {
  AppNotification,
  CommunityComment,
  CommunityPost,
  ModerationState,
  PublicProfile,
  PublicProfileDetail,
} from '@/domain/models';
import { base64ToBytes, communityErrorMessage, initialsOf, kindFromDb, kindToDb, photoUploadErrorMessage } from '@/lib/community';
import { getSupabase } from '@/lib/supabase';

import {
  POSTS_PAGE_SIZE,
  ServiceError,
  type CommunityService,
  type NotificationsService,
  type PreparedPhoto,
} from './types';

const BUCKET = 'comunidade';
const SIGNED_URL_SECONDS = 60 * 60;

function fail(error: { message?: string } | null, fallback: string): never {
  if (__DEV__ && error) console.warn('[comunidade]', error.message);
  const msg = error?.message ?? '';
  const code = /requer_clube|conta_suspensa|permissao_negada/.test(msg)
    ? 'forbidden'
    : /nao_encontrado/.test(msg)
      ? 'not_found'
      : /dados_invalidos|limite_excedido|publicacao_repetida|foto_invalida/.test(msg)
        ? 'invalid'
        : 'network';
  throw new ServiceError(communityErrorMessage(msg, fallback), code);
}

async function myId(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id ?? null;
}

// ---------------------------------------------------------------- URLs assinadas

const urlCache = new Map<string, { url: string; expiresAt: number }>();

async function signedUrls(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const now = Date.now();
  const out = new Map<string, string>();
  const missing: string[] = [];
  for (const p of new Set(paths.filter((x): x is string => !!x))) {
    const hit = urlCache.get(p);
    // Margem de 5 minutos antes de expirar.
    if (hit && hit.expiresAt - now > 5 * 60 * 1000) out.set(p, hit.url);
    else missing.push(p);
  }
  if (missing.length) {
    const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrls(missing, SIGNED_URL_SECONDS);
    if (error && __DEV__) console.warn('[comunidade] urls', error.message);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) {
        out.set(item.path, item.signedUrl);
        urlCache.set(item.path, { url: item.signedUrl, expiresAt: now + SIGNED_URL_SECONDS * 1000 });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- Conversões

interface FeedRow {
  id: string;
  autor_id: string;
  autor_nome: string;
  autor_avatar: string | null;
  tipo: string;
  texto: string;
  moderacao: ModerationState;
  motivo_moderacao: string | null;
  total_curtidas: number;
  total_comentarios: number;
  curtida_por_mim: boolean;
  fotos: { path: string; largura: number | null; altura: number | null }[];
  editado_em: string | null;
  criado_em: string;
}

function author(id: string, name: string, avatarPath: string | null, urls: Map<string, string>): PublicProfile {
  return {
    id,
    publicName: name,
    avatarInitials: initialsOf(name),
    avatarUrl: avatarPath ? (urls.get(avatarPath) ?? null) : null,
  };
}

async function toPosts(rows: FeedRow[]): Promise<CommunityPost[]> {
  const me = await myId();
  const urls = await signedUrls(rows.flatMap((r) => [r.autor_avatar, ...r.fotos.map((f) => f.path)]));
  return rows.map((r) => ({
    id: r.id,
    author: author(r.autor_id, r.autor_nome, r.autor_avatar, urls),
    kind: kindFromDb(r.tipo),
    text: r.texto,
    photos: r.fotos.map((f) => ({ url: urls.get(f.path) ?? null, width: f.largura, height: f.altura })),
    createdAt: r.criado_em,
    editedAt: r.editado_em,
    likeCount: r.total_curtidas,
    likedByMe: r.curtida_por_mim,
    commentCount: r.total_comentarios,
    moderation: r.moderacao,
    moderationReason: r.motivo_moderacao,
    isMine: r.autor_id === me,
  }));
}

// ---------------------------------------------------------------- Envio de fotos

async function uploadPhoto(photo: PreparedPhoto, purpose: 'publicacao' | 'avatar'): Promise<string> {
  const bytes = base64ToBytes(photo.base64);
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const { data, error } = await getSupabase().functions.invoke(`comunidade-foto?finalidade=${purpose}`, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'image/jpeg' },
  });
  if (!error && typeof data?.path === 'string') return data.path;
  let code: string | undefined;
  if (error instanceof FunctionsHttpError) {
    try {
      code = (await (error.context as Response).json())?.error;
    } catch {
      code = undefined;
    }
  }
  if (__DEV__) console.warn('[comunidade] envio de foto', code ?? error?.message);
  throw new ServiceError(photoUploadErrorMessage(code), code === 'requires_club' || code === 'suspended' ? 'forbidden' : 'invalid');
}

async function removeFiles(paths: string[]) {
  if (!paths.length) return;
  const { error } = await getSupabase().storage.from(BUCKET).remove(paths);
  // Não bloqueia a pessoa: o registro já foi apagado no banco.
  if (error && __DEV__) console.warn('[comunidade] remover arquivos', error.message);
  for (const p of paths) urlCache.delete(p);
}

// ---------------------------------------------------------------- Serviço

export const supabaseCommunity: CommunityService = {
  async getStatus() {
    const { data, error } = await getSupabase().rpc('minha_situacao_comunidade').single<{
      pode_participar: boolean;
      suspenso_ate: string | null;
      pode_moderar: boolean;
    }>();
    if (error) fail(error, 'Não foi possível carregar a comunidade.');
    return { canParticipate: data.pode_participar, suspendedUntil: data.suspenso_ate, canModerate: data.pode_moderar };
  },

  async listPosts(query) {
    const { data, error } = await getSupabase().rpc('listar_feed', {
      p_tipo: query.kind ? kindToDb(query.kind) : null,
      p_autor: query.authorId ?? null,
      p_antes: query.before ?? null,
      p_limite: POSTS_PAGE_SIZE + 1,
    });
    if (error) fail(error, 'Não foi possível carregar a comunidade.');
    const rows = (data ?? []) as FeedRow[];
    return { items: await toPosts(rows.slice(0, POSTS_PAGE_SIZE)), hasMore: rows.length > POSTS_PAGE_SIZE };
  },

  async getPost(id) {
    // listar_feed não filtra por id; a consulta direta respeita a mesma RLS.
    const sb = getSupabase();
    const { data, error } = await sb
      .from('publicacoes')
      .select(
        'id, autor_id, tipo, texto, moderacao, motivo_moderacao, total_curtidas, total_comentarios, editado_em, criado_em',
      )
      .eq('id', id)
      .maybeSingle();
    if (error) fail(error, 'Não foi possível carregar a publicação.');
    if (!data) return null;
    const me = await myId();
    const [profile, photos, liked] = await Promise.all([
      sb.from('perfis_publicos').select('nome_publico, avatar_path').eq('id', data.autor_id).maybeSingle(),
      sb.from('publicacao_fotos').select('path, largura, altura, posicao').eq('publicacao_id', id).order('posicao'),
      sb.from('curtidas').select('publicacao_id').eq('publicacao_id', id).maybeSingle(),
    ]);
    const [post] = await toPosts([
      {
        ...data,
        autor_nome: profile.data?.nome_publico ?? 'Membro',
        autor_avatar: profile.data?.avatar_path ?? null,
        curtida_por_mim: !!liked.data,
        fotos: (photos.data ?? []) as FeedRow['fotos'],
        motivo_moderacao: data.autor_id === me ? data.motivo_moderacao : null,
      } as FeedRow,
    ]);
    return post;
  },

  async listComments(postId) {
    const { data, error } = await getSupabase().rpc('listar_comentarios', { p_publicacao: postId });
    if (error) fail(error, 'Não foi possível carregar os comentários.');
    const rows = (data ?? []) as {
      id: string;
      autor_id: string;
      autor_nome: string;
      autor_avatar: string | null;
      texto: string;
      moderacao: ModerationState;
      criado_em: string;
    }[];
    const me = await myId();
    const urls = await signedUrls(rows.map((r) => r.autor_avatar));
    return rows.map<CommunityComment>((r) => ({
      id: r.id,
      author: author(r.autor_id, r.autor_nome, r.autor_avatar, urls),
      text: r.texto,
      createdAt: r.criado_em,
      moderation: r.moderacao,
      isMine: r.autor_id === me,
    }));
  },

  async createPost({ kind, text, photos }, onProgress) {
    const paths: string[] = [];
    for (const p of photos) {
      paths.push(await uploadPhoto(p, 'publicacao'));
      onProgress?.(paths.length);
    }
    const { data, error } = await getSupabase().rpc('criar_publicacao', {
      p_tipo: kindToDb(kind),
      p_texto: text,
      p_fotos: paths,
    });
    if (error) {
      await removeFiles(paths);
      fail(error, 'Não foi possível publicar. Tente novamente.');
    }
    return data as string;
  },

  async editPost(id, text) {
    const { error } = await getSupabase().rpc('editar_publicacao', { p_id: id, p_texto: text });
    if (error) fail(error, 'Não foi possível salvar a alteração.');
  },

  async deletePost(id) {
    const { data, error } = await getSupabase().rpc('excluir_publicacao', { p_id: id });
    if (error) fail(error, 'Não foi possível excluir a publicação.');
    await removeFiles((data ?? []) as string[]);
  },

  async addComment(postId, text) {
    const { error } = await getSupabase().rpc('comentar', { p_publicacao: postId, p_texto: text });
    if (error) fail(error, 'Não foi possível comentar. Tente novamente.');
  },

  async deleteComment(id) {
    const { error } = await getSupabase().rpc('excluir_comentario', { p_id: id });
    if (error) fail(error, 'Não foi possível apagar o comentário.');
  },

  async setLike(postId, liked) {
    const { data, error } = await getSupabase().rpc('curtir', { p_publicacao: postId, p_curtir: liked });
    if (error) fail(error, 'Não foi possível curtir agora.');
    return data as number;
  },

  async report(target, reason, details) {
    const { error } = await getSupabase().rpc('denunciar', {
      p_alvo_tipo: target.type,
      p_alvo_id: target.id,
      p_motivo: reason,
      p_detalhes: details,
    });
    if (error) fail(error, 'Não foi possível enviar a denúncia. Tente novamente.');
  },

  async setBlocked(userId, blocked) {
    const { error } = await getSupabase().rpc('bloquear', { p_usuario: userId, p_bloquear: blocked });
    if (error) fail(error, blocked ? 'Não foi possível bloquear.' : 'Não foi possível desbloquear.');
  },

  async listBlocked() {
    const { data, error } = await getSupabase().rpc('listar_bloqueados');
    if (error) fail(error, 'Não foi possível carregar a lista.');
    const rows = (data ?? []) as { id: string; nome_publico: string; avatar_path: string | null }[];
    const urls = await signedUrls(rows.map((r) => r.avatar_path));
    return rows.map((r) => author(r.id, r.nome_publico, r.avatar_path, urls));
  },

  async getProfile(userId) {
    const { data, error } = await getSupabase()
      .rpc('obter_perfil_publico', { p_id: userId })
      .maybeSingle<{
        id: string;
        nome_publico: string;
        avatar_path: string | null;
        membro_desde: string;
        total_publicacoes: number;
        bloqueado_por_mim: boolean;
      }>();
    if (error) fail(error, 'Não foi possível carregar o perfil.');
    if (!data) return null;
    const urls = await signedUrls([data.avatar_path]);
    const me = await myId();
    return {
      ...author(data.id, data.nome_publico, data.avatar_path, urls),
      memberSince: data.membro_desde,
      postCount: data.total_publicacoes,
      blockedByMe: data.bloqueado_por_mim,
      isMe: data.id === me,
    } satisfies PublicProfileDetail;
  },

  async getMyAvatarUrl() {
    const me = await myId();
    if (!me) return null;
    const { data } = await getSupabase().from('perfis_publicos').select('avatar_path').eq('id', me).maybeSingle();
    if (!data?.avatar_path) return null;
    return (await signedUrls([data.avatar_path])).get(data.avatar_path) ?? null;
  },

  async setAvatar(photo) {
    const sb = getSupabase();
    const me = await myId();
    const before = me
      ? ((await sb.from('perfis_publicos').select('avatar_path').eq('id', me).maybeSingle()).data?.avatar_path ?? null)
      : null;
    const path = photo ? await uploadPhoto(photo, 'avatar') : null;
    const { error } = await sb.rpc('definir_avatar', { p_path: path });
    if (error) {
      if (path) await removeFiles([path]);
      fail(error, 'Não foi possível trocar a foto.');
    }
    if (before && before !== path) await removeFiles([before]);
  },
};

// ---------------------------------------------------------------- Notificações

export const supabaseNotifications: NotificationsService = {
  async list() {
    const { data, error } = await getSupabase()
      .from('notificacoes')
      .select('id, tipo, titulo, corpo, dados, lida_em, criado_em')
      .order('criado_em', { ascending: false })
      .limit(100);
    if (error) fail(error as PostgrestError, 'Não foi possível carregar as notificações.');
    return (data ?? []).map<AppNotification>((n) => ({
      id: n.id,
      type: n.tipo,
      title: n.titulo,
      body: n.corpo,
      createdAt: n.criado_em,
      read: !!n.lida_em,
      postId: typeof n.dados?.publicacao_id === 'string' ? n.dados.publicacao_id : null,
    }));
  },

  async markAllRead() {
    const { error } = await getSupabase().rpc('marcar_notificacoes_lidas');
    if (error && __DEV__) console.warn('[notificações]', error.message);
  },

  async registerPushDevice(token, platform) {
    const { error } = await getSupabase().rpc('registrar_dispositivo_push', { p_token: token, p_plataforma: platform });
    if (error) fail(error, 'Não foi possível ativar os avisos no celular.');
  },

  async unregisterPushDevice(token) {
    const { error } = await getSupabase().rpc('remover_dispositivo_push', { p_token: token });
    if (error && __DEV__) console.warn('[notificações]', error.message);
  },
};
