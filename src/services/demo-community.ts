/**
 * Comunidade e notificações no MODO DEMONSTRAÇÃO (sem .env do Supabase).
 * Tudo fica em memória neste aparelho e some ao fechar o app.
 * Imita as regras do servidor (Clube para participar, limites de texto,
 * bloqueios) só para a prévia ficar parecida com o app real.
 */
import { demoComments, demoMe, demoNotifications, demoPosts, demoProfiles } from '@/data/demo/misc';
import type { CommunityPost, PublicProfile } from '@/domain/models';
import { COMMUNITY_LIMITS, validatePostText } from '@/lib/community';

import { demoRuntime } from './demo';
import { POSTS_PAGE_SIZE, ServiceError, type CommunityService, type NotificationsService } from './types';

const posts: CommunityPost[] = JSON.parse(JSON.stringify(demoPosts));
const comments = JSON.parse(JSON.stringify(demoComments)) as typeof demoComments;
const notifications = JSON.parse(JSON.stringify(demoNotifications)) as typeof demoNotifications;
const blocked = new Set<string>();
let myAvatar: string | null = null;
let seq = 0;

const me: PublicProfile = { id: demoMe.id, publicName: demoMe.publicName, avatarInitials: demoMe.avatarInitials };

async function respond<T>(value: T): Promise<T> {
  await new Promise((r) => setTimeout(r, Math.min(demoRuntime.latencyMs, 300)));
  if (demoRuntime.simulateErrors) {
    throw new ServiceError('Não foi possível carregar agora. Verifique sua conexão e tente novamente.', 'network');
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function requireClub() {
  if (!demoRuntime.hasClubAccess) {
    throw new ServiceError('Publicar, comentar e curtir é um benefício do Clube.', 'forbidden');
  }
}

function check(text: string, min: number, max: number) {
  const problem = validatePostText(text, min, max);
  if (problem) throw new ServiceError(problem, 'invalid');
}

function withMine<T extends { author: PublicProfile }>(x: T): T & { isMine: boolean } {
  const isMine = x.author.id === me.id;
  return { ...x, isMine, author: isMine ? { ...x.author, avatarUrl: myAvatar } : x.author };
}

export const demoCommunity: CommunityService = {
  getStatus: async () => ({ canParticipate: demoRuntime.hasClubAccess, suspendedUntil: null, canModerate: false }),

  listPosts: (q) => {
    const all = posts
      .filter((p) => !blocked.has(p.author.id))
      .filter((p) => !q.kind || p.kind === q.kind)
      .filter((p) => !q.authorId || p.author.id === q.authorId)
      .filter((p) => !q.before || p.createdAt < q.before)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return respond({ items: all.slice(0, POSTS_PAGE_SIZE).map(withMine), hasMore: all.length > POSTS_PAGE_SIZE });
  },

  getPost: (id) => {
    const p = posts.find((x) => x.id === id && !blocked.has(x.author.id));
    return respond(p ? withMine(p) : null);
  },

  listComments: (postId) => respond((comments[postId] ?? []).filter((c) => !blocked.has(c.author.id)).map(withMine)),

  async createPost({ kind, text, photos }, onProgress) {
    requireClub();
    check(text, COMMUNITY_LIMITS.postMin, COMMUNITY_LIMITS.postMax);
    photos.forEach((_, i) => onProgress?.(i + 1));
    const id = `local-${++seq}`;
    posts.unshift({
      id,
      author: me,
      kind,
      text: text.trim(),
      photos: photos.map((p) => ({ url: p.uri, width: p.width, height: p.height })),
      createdAt: new Date().toISOString(),
      editedAt: null,
      likeCount: 0,
      likedByMe: false,
      commentCount: 0,
      moderation: 'visivel',
      moderationReason: null,
      isMine: true,
    });
    return respond(id);
  },

  async editPost(id, text) {
    requireClub();
    check(text, 1, COMMUNITY_LIMITS.postMax);
    const p = posts.find((x) => x.id === id && x.author.id === me.id);
    if (!p) throw new ServiceError('Não encontramos este conteúdo.', 'not_found');
    p.text = text.trim();
    p.editedAt = new Date().toISOString();
  },

  async deletePost(id) {
    const i = posts.findIndex((x) => x.id === id && x.author.id === me.id);
    if (i < 0) throw new ServiceError('Não encontramos este conteúdo.', 'not_found');
    posts.splice(i, 1);
  },

  async addComment(postId, text) {
    requireClub();
    check(text, 1, COMMUNITY_LIMITS.commentMax);
    const p = posts.find((x) => x.id === postId);
    if (!p) throw new ServiceError('Não encontramos este conteúdo.', 'not_found');
    (comments[postId] ??= []).push({
      id: `lc-${++seq}`,
      author: me,
      text: text.trim(),
      createdAt: new Date().toISOString(),
      moderation: 'visivel',
      isMine: true,
    });
    p.commentCount++;
  },

  async deleteComment(id) {
    for (const [postId, list] of Object.entries(comments)) {
      const i = list.findIndex((c) => c.id === id);
      if (i >= 0) {
        list.splice(i, 1);
        const p = posts.find((x) => x.id === postId);
        if (p) p.commentCount = Math.max(0, p.commentCount - 1);
        return;
      }
    }
  },

  async setLike(postId, liked) {
    requireClub();
    const p = posts.find((x) => x.id === postId);
    if (!p) throw new ServiceError('Não encontramos este conteúdo.', 'not_found');
    if (p.likedByMe !== liked) p.likeCount += liked ? 1 : -1;
    p.likedByMe = liked;
    return p.likeCount;
  },

  report: async () => {
    await respond(null);
  },

  async setBlocked(userId, isBlocked) {
    if (isBlocked) blocked.add(userId);
    else blocked.delete(userId);
  },

  listBlocked: () => respond(demoProfiles.filter((p) => blocked.has(p.id))),

  getProfile: (userId) => {
    const p = userId === me.id ? me : demoProfiles.find((x) => x.id === userId);
    if (!p) return respond(null);
    return respond({
      ...p,
      avatarUrl: p.id === me.id ? myAvatar : null,
      memberSince: '2026-09-01',
      postCount: posts.filter((x) => x.author.id === p.id).length,
      blockedByMe: blocked.has(p.id),
      isMe: p.id === me.id,
    });
  },

  getMyAvatarUrl: async () => myAvatar,

  async setAvatar(photo) {
    myAvatar = photo?.uri ?? null;
  },
};

export const demoNotificationsService: NotificationsService = {
  list: () => respond(notifications),
  async markAllRead() {
    notifications.forEach((n) => (n.read = true));
  },
  // Sem servidor no modo demonstração.
  registerPushDevice: async () => {},
  unregisterPushDevice: async () => {},
};
