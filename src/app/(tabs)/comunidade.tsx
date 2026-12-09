import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { PostCard } from '@/components/community/post-card';
import { ClubGate } from '@/components/recipes/club-gate';
import { AppText, Button, Card, Chip, Row, Screen } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import type { CommunityPost, PostKind } from '@/domain/models';
import { useCommunityStatus } from '@/hooks/use-community-status';
import { formatDate } from '@/lib/format';
import { services, type PostQuery } from '@/services';
import { useAuth } from '@/state/auth';
import { colors, spacing } from '@/theme/tokens';

type Filter = 'geral' | 'minhas-receitas' | 'duvidas' | 'dicas' | 'minhas';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'geral', label: 'Feed geral' },
  { id: 'minhas-receitas', label: 'Minhas receitas' },
  { id: 'duvidas', label: 'Dúvidas' },
  { id: 'dicas', label: 'Dicas' },
  { id: 'minhas', label: 'Minhas publicações' },
];

const FILTER_KIND: Partial<Record<Filter, PostKind>> = {
  'minhas-receitas': 'minha-receita',
  duvidas: 'pergunta',
  dicas: 'dica',
};

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: CommunityPost[]; hasMore: boolean; loadingMore: boolean };

export default function CommunityScreen() {
  const { session, isConfigured } = useAuth();
  const status = useCommunityStatus();
  const [filter, setFilter] = useState<Filter>('geral');
  const [state, setState] = useState<State>({ status: 'loading' });
  const requestId = useRef(0);
  const myId = isConfigured ? (session?.user.id ?? null) : 'u-demo';

  const query = useCallback(
    (before: string | null): PostQuery => ({
      kind: FILTER_KIND[filter] ?? null,
      authorId: filter === 'minhas' ? myId : null,
      before,
    }),
    [filter, myId],
  );

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const page = await services.community.listPosts(query(null));
      if (id === requestId.current) setState({ status: 'ready', items: page.items, hasMore: page.hasMore, loadingMore: false });
    } catch (e) {
      if (id === requestId.current)
        setState({ status: 'error', message: e instanceof Error ? e.message : 'Não foi possível carregar.' });
    }
  }, [query]);

  // Carrega ao abrir, ao trocar o filtro e ao voltar para a aba (ex.: depois de publicar).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function loadMore() {
    if (state.status !== 'ready' || !state.hasMore || state.loadingMore) return;
    const last = state.items[state.items.length - 1];
    setState({ ...state, loadingMore: true });
    try {
      const page = await services.community.listPosts(query(last?.createdAt ?? null));
      setState((s) =>
        s.status === 'ready'
          ? { status: 'ready', items: [...s.items, ...page.items], hasMore: page.hasMore, loadingMore: false }
          : s,
      );
    } catch {
      setState((s) => (s.status === 'ready' ? { ...s, loadingMore: false } : s));
    }
  }

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1, gap: spacing.xs }}>
          <AppText variant="display">Comunidade</AppText>
          <AppText color={colors.textMuted}>Fotos, relatos, dicas e dúvidas</AppText>
        </View>
      </Row>

      {status.suspendedUntil ? (
        <Card tone="warning">
          <AppText>
            Sua participação está pausada pela moderação até {formatDate(status.suspendedUntil)}. Você continua
            podendo ler o feed.
          </AppText>
        </Card>
      ) : status.canParticipate ? (
        <Button label="Nova publicação" icon="create-outline" onPress={() => router.push('/comunidade/nova')} />
      ) : status.loaded ? (
        <ClubGate
          title="Participe da comunidade"
          message="Assinantes do Clube podem publicar fotos, relatos e perguntas, comentar e curtir. Você pode ler o feed abaixo."
        />
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -spacing.lg }}
        contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
        {FILTERS.map((f) => (
          <Chip key={f.id} label={f.label} selected={filter === f.id} onPress={() => {
              if (f.id === filter) return;
              setState({ status: 'loading' });
              setFilter(f.id);
            }}
          />
        ))}
      </ScrollView>

      {state.status === 'loading' ? <LoadingState /> : null}
      {state.status === 'error' ? <ErrorState message={state.message} onRetry={load} /> : null}
      {state.status === 'ready' && state.items.length === 0 ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="Nada por aqui ainda"
          message={
            filter === 'minhas' ? 'Suas publicações aparecerão aqui.' : 'Ainda não há publicações nesta categoria.'
          }
        />
      ) : null}
      {state.status === 'ready'
        ? state.items.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              canParticipate={status.canParticipate}
              onPress={() => router.push(`/comunidade/${p.id}`)}
              onRemoved={load}
            />
          ))
        : null}
      {state.status === 'ready' && state.hasMore ? (
        <Button label="Carregar mais" variant="outline" loading={state.loadingMore} onPress={loadMore} />
      ) : null}

      <AppText variant="small" color={colors.textSubtle} align="center">
        Mensagens privadas entre membros não fazem parte do lançamento.
      </AppText>
    </Screen>
  );
}
