/**
 * Estado local do PROTÓTIPO (Fase 1). O Planejador saiu daqui (ver state/planner.tsx).
 * Tudo fica apenas em memória e some ao
 * fechar o app. Não representa segurança: o "estado da assinatura" aqui serve
 * só para visualizar as telas de assinante e não-assinante. No app real, o
 * direito de acesso virá do servidor e será verificado no backend/RLS.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { demoMe } from '@/data/demo/misc';
import type {
  CommunityPost,
  PostKind,
  PrivateProfile,
  SubscriptionView,
} from '@/domain/models';
import { demoRuntime } from '@/services/demo';

type DemoSubscription = SubscriptionView['state'];

const SUBSCRIPTION_VIEWS: Record<DemoSubscription, SubscriptionView> = {
  nenhuma: { state: 'nenhuma', platform: null, currentPeriodEnd: null },
  ativa: { state: 'ativa', platform: 'google', currentPeriodEnd: '2026-12-16' },
  em_recuperacao: { state: 'em_recuperacao', platform: 'apple', currentPeriodEnd: '2026-11-20' },
  cancelada_ate_fim: { state: 'cancelada_ate_fim', platform: 'apple', currentPeriodEnd: '2026-11-30' },
  expirada: { state: 'expirada', platform: 'google', currentPeriodEnd: '2026-11-01' },
};

interface DemoStore {
  me: PrivateProfile;
  subscription: SubscriptionView;
  /** Apenas para a interface do protótipo. NÃO é verificação de acesso. */
  demoHasClubAccess: boolean;
  setDemoSubscription: (s: DemoSubscription) => void;

  simulateErrors: boolean;
  setSimulateErrors: (v: boolean) => void;

  localPosts: CommunityPost[];
  likes: Record<string, boolean>;
  toggleLike: (post: CommunityPost) => void;
  isLiked: (post: CommunityPost) => boolean;
  addLocalPost: (kind: PostKind, text: string) => void;
}

const Ctx = createContext<DemoStore | null>(null);

export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [subState, setSubState] = useState<DemoSubscription>('nenhuma');
  const [simulateErrors, setSimErr] = useState(false);
  const [localPosts, setLocalPosts] = useState<CommunityPost[]>([]);
  const [likes, setLikes] = useState<Record<string, boolean>>({});

  const setSimulateErrors = useCallback((v: boolean) => {
    demoRuntime.simulateErrors = v;
    setSimErr(v);
  }, []);

  const isLiked = useCallback((post: CommunityPost) => likes[post.id] ?? post.likedByMe, [likes]);
  const toggleLike = useCallback((post: CommunityPost) => {
    setLikes((prev) => ({ ...prev, [post.id]: !(prev[post.id] ?? post.likedByMe) }));
  }, []);

  const addLocalPost = useCallback((kind: PostKind, text: string) => {
    const post: CommunityPost = {
      id: `local-${Date.now()}`,
      author: { id: demoMe.id, publicName: demoMe.publicName, avatarInitials: demoMe.avatarInitials },
      kind,
      text,
      imageEmojis: [],
      createdAt: new Date().toISOString(),
      likeCount: 0,
      likedByMe: false,
      comments: [],
      isLocalDemo: true,
    };
    setLocalPosts((prev) => [post, ...prev]);
  }, []);

  const subscription = SUBSCRIPTION_VIEWS[subState];
  const demoHasClubAccess = subState === 'ativa' || subState === 'em_recuperacao' || subState === 'cancelada_ate_fim';

  const value = useMemo<DemoStore>(
    () => ({
      me: demoMe,
      subscription,
      demoHasClubAccess,
      setDemoSubscription: setSubState,
      simulateErrors,
      setSimulateErrors,
      localPosts,
      likes,
      toggleLike,
      isLiked,
      addLocalPost,
    }),
    [
      subscription,
      demoHasClubAccess,
      simulateErrors,
      setSimulateErrors,
      localPosts,
      likes,
      toggleLike,
      isLiked,
      addLocalPost,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDemoStore(): DemoStore {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDemoStore precisa estar dentro de DemoStoreProvider');
  return ctx;
}
