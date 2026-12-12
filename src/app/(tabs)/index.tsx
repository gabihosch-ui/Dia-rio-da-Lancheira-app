import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';

import { PostCard } from '@/components/community/post-card';
import { RecipeCard, RecipeCover } from '@/components/recipes/recipe-card';
import { DemoNotice, Logo } from '@/components/ui/brand';
import { AppText, Badge, Button, Card, Icon, IconButton, Row, Screen, Section } from '@/components/ui/primitives';
import { ErrorState, LoadingState } from '@/components/ui/states';
import type { RecipeSummary } from '@/domain/models';
import { useAsync } from '@/hooks/use-async';
import { useMe } from '@/hooks/use-me';
import { useAppConfig } from '@/state/app-config';
import { greeting } from '@/lib/format';
import { recipeSeal } from '@/lib/recipes';
import { services, USING_REAL_RECIPES } from '@/services';
import { usePlanner } from '@/state/planner';
import { useLibrary } from '@/state/library';
import { colors, layout, radius, spacing } from '@/theme/tokens';

export default function HomeScreen() {
  const { weeks } = usePlanner();
  const { access, hasClub } = useLibrary();
  const me = useMe();
  const config = useAppConfig();
  const [query, setQuery] = useState('');

  const data = useAsync(async () => {
    const [featured, latest, free, posts, notifications] = await Promise.all([
      services.recipes.listFeatured(1),
      services.recipes.search({}, 0),
      services.recipes.search({ freeOnly: true }, 0),
      services.community.listPosts({}).catch(() => ({ items: [], hasMore: false })),
      services.notifications.list().catch(() => []),
    ]);
    // Destaque: escolhido pela equipe; sem destaque, a receita mais recente.
    const highlight = featured[0] ?? latest.items[0] ?? null;
    const recipes = latest.items.filter((r) => r.id !== highlight?.id).slice(0, 6);
    return { highlight, recipes, free: free.items.slice(0, 6), posts: posts.items, unread: notifications.filter((n) => !n.read).length };
  }, []);

  const activeWeek = weeks.find((w) => w.status === 'ativo');
  const draftWeek = weeks.find((w) => w.status === 'rascunho');

  function submitSearch() {
    router.push({ pathname: '/receitas', params: { q: query.trim() } });
  }

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Logo width={150} />
        <IconButton
          icon="notifications-outline"
          label="Notificações"
          badge={data.status === 'success' ? data.data.unread : undefined}
          onPress={() => router.push('/notificacoes')}
        />
      </Row>

      <View style={{ gap: spacing.xs }}>
        <AppText variant="display">
          {greeting()}
          {me ? `, ${me.fullName.split(' ')[0]}` : ''}!
        </AppText>
        {config.homeSubtitle ? <AppText color={colors.textMuted}>{config.homeSubtitle}</AppText> : null}
      </View>

      {config.notice.active ? (
        <Card tone="warning" accessibilityLabel={`Aviso: ${config.notice.message}`}>
          <Row gap={spacing.md}>
            <Icon name="megaphone-outline" size={24} color={colors.textTitle} />
            <AppText style={{ flex: 1 }} color={colors.textTitle}>
              {config.notice.message}
            </AppText>
          </Row>
        </Card>
      ) : null}

      <Row
        style={{
          backgroundColor: colors.surface,
          borderRadius: radius.pill,
          borderWidth: 1.5,
          borderColor: colors.border,
          paddingHorizontal: spacing.lg,
          minHeight: layout.minTouchTarget,
        }}>
        <Icon name="search" size={20} color={colors.textSubtle} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submitSearch}
          returnKeyType="search"
          placeholder="Buscar receitas"
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel="Buscar receitas"
          style={{ flex: 1, fontSize: 16, color: colors.text, paddingVertical: spacing.md }}
        />
      </Row>

      {!access.hasAccess ? (
        <Card tone="primary" onPress={() => router.push('/assinatura')} accessibilityLabel="Conhecer o Clube">
          <Row gap={spacing.md}>
            <Icon name="star" size={28} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong" color={colors.textTitle}>
                Clube Diário da Lancheira
              </AppText>
              <AppText variant="caption" color={colors.textMuted}>
                Receitas em vídeo, Planejador e comunidade por R$ 24,90/mês.
              </AppText>
            </View>
            <Icon name="chevron-forward" color={colors.textTitle} />
          </Row>
        </Card>
      ) : null}

      {data.status === 'loading' ? <LoadingState /> : null}
      {data.status === 'error' ? <ErrorState message={data.error.message} onRetry={data.reload} /> : null}

      {data.status === 'success' ? (
        <>
          {hasClub === false && data.data.free.length > 0 ? (
            <Section title="Experimente grátis">
              <RecipeCarousel recipes={data.data.free} />
            </Section>
          ) : null}

          {data.data.highlight ? (
            <Section title="Receita em destaque">
              <Card
                onPress={() => router.push(`/receita/${data.data.highlight.id}`)}
                accessibilityLabel={`Receita em destaque: ${data.data.highlight.title}`}
                style={{ padding: 0, overflow: 'hidden' }}>
                <RecipeCover recipe={data.data.highlight} height={180} rounded={false} />
                <View style={{ padding: spacing.lg, gap: spacing.xs }}>
                  {data.data.highlight.isExclusive ? (
                    <Badge label="Nova no Clube" tone="highlight" icon="sparkles" />
                  ) : hasClub === false ? (
                    <Badge label="Grátis" tone="success" icon="gift" />
                  ) : null}
                  <AppText variant="title">{data.data.highlight.title}</AppText>
                  <AppText color={colors.textMuted}>{data.data.highlight.shortDescription}</AppText>
                </View>
              </Card>
            </Section>
          ) : null}

          <Section title="Novas receitas" action={{ label: 'Ver todas', onPress: () => router.push('/receitas') }}>
            <RecipeCarousel recipes={data.data.recipes} />
          </Section>
        </>
      ) : null}

      {config.features.planner ? (
        <Section title="Planejador">
          <Card tone="info" style={{ gap: spacing.md }}>
            <Row gap={spacing.md}>
              <Icon name="calendar" size={28} color={colors.textTitle} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong" color={colors.textTitle}>
                  {activeWeek ? activeWeek.title : 'Nenhuma semana ativa'}
                </AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {draftWeek
                    ? `Rascunho: ${draftWeek.title} (etapa ${draftWeek.currentStep} de 6)`
                    : 'Monte o cardápio da semana em 6 etapas.'}
                </AppText>
              </View>
            </Row>
            <Row gap={spacing.sm} wrap>
              {draftWeek ? (
                <Button label="Continuar rascunho" small onPress={() => router.push(`/planejador/${draftWeek.id}`)} />
              ) : null}
              <Button label="Abrir Planejador" small variant="secondary" onPress={() => router.push('/planejador')} />
            </Row>
          </Card>
        </Section>
      ) : null}

      {data.status === 'success' && config.features.community ? (
        <Section title="Na comunidade" action={{ label: 'Ver feed', onPress: () => router.push('/comunidade') }}>
          {data.data.posts.slice(0, 2).map((p) => (
            <PostCard key={p.id} post={p} compact onPress={() => router.push(`/comunidade/${p.id}`)} />
          ))}
        </Section>
      ) : null}

      {USING_REAL_RECIPES ? null : (
        <DemoNotice text="Modo demonstração: todos os dados exibidos são fictícios e ficam somente neste aparelho." />
      )}
    </Screen>
  );
}

/** Cartões que deslizam para o lado. */
function RecipeCarousel({ recipes }: { recipes: RecipeSummary[] }) {
  const { hasClub, isFavorite, toggleFavorite } = useLibrary();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing.md, paddingVertical: spacing.xs, paddingRight: spacing.lg }}
      style={{ marginHorizontal: -spacing.lg, paddingLeft: spacing.lg }}>
      {recipes.map((r) => (
        <RecipeCard
          key={r.id}
          recipe={r}
          width={168}
          seal={recipeSeal(r.isExclusive, hasClub)}
          favorite={isFavorite(r.id)}
          onToggleFavorite={() => void toggleFavorite(r.id)}
          onPress={() => router.push(`/receita/${r.id}`)}
        />
      ))}
    </ScrollView>
  );
}
