import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ReportSheet } from '@/components/community/report-sheet';
import { UserAvatar } from '@/components/community/user-avatar';
import { AppText, Badge, Card, Icon, Row } from '@/components/ui/primitives';
import { ActionSheet, type SheetAction } from '@/components/ui/sheet';
import type { CommunityPost, PostKind, ReportTarget } from '@/domain/models';
import { formatRelative } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { services } from '@/services';
import { colors, coverTints, radius, spacing } from '@/theme/tokens';

export const POST_KIND_META: Record<PostKind, { label: string; tone: 'accent' | 'info' | 'success' | 'warning' }> = {
  relato: { label: 'Relato', tone: 'success' },
  pergunta: { label: 'Pergunta', tone: 'info' },
  dica: { label: 'Dica', tone: 'warning' },
  'minha-receita': { label: 'Minha receita', tone: 'accent' },
};

export function PostPhotos({ post, compact }: { post: CommunityPost; compact?: boolean }) {
  if (post.photos.length === 0) return null;
  const photos = compact ? post.photos.slice(0, 1) : post.photos;
  return (
    <Row gap={spacing.sm}>
      {photos.map((p, i) =>
        p.url ? (
          <Image
            key={i}
            source={{ uri: p.url }}
            contentFit="cover"
            accessibilityLabel={`Foto ${i + 1} da publicação`}
            style={{
              flex: 1,
              height: photos.length === 1 ? (compact ? 140 : 240) : 140,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceMuted,
            }}
          />
        ) : (
          <View
            key={i}
            accessibilityRole="image"
            accessibilityLabel="Foto ilustrativa da publicação"
            style={{
              flex: 1,
              height: 120,
              borderRadius: radius.md,
              backgroundColor: coverTints[i % coverTints.length],
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <AppText style={{ fontSize: 44, lineHeight: 56 }}>{p.emoji ?? '🖼️'}</AppText>
          </View>
        ),
      )}
    </Row>
  );
}

interface PostCardProps {
  post: CommunityPost;
  onPress?: () => void;
  compact?: boolean;
  /** true quando a pessoa pode curtir (Clube e não suspensa). */
  canParticipate?: boolean;
  /** Chamado depois de excluir a publicação ou bloquear o autor (para recarregar a lista). */
  onRemoved?: () => void;
}

export function PostCard({ post, onPress, compact, canParticipate, onRemoved }: PostCardProps) {
  const [liked, setLiked] = useState(post.likedByMe);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const kind = POST_KIND_META[post.kind];

  async function toggleLike() {
    if (!canParticipate) {
      notify('Benefício do Clube', 'Curtir, comentar e publicar é exclusivo para quem faz parte do Clube.');
      return;
    }
    if (busy) return;
    const next = !liked;
    setBusy(true);
    setLiked(next);
    setLikeCount((n) => n + (next ? 1 : -1));
    try {
      setLikeCount(await services.community.setLike(post.id, next));
    } catch (e) {
      setLiked(!next);
      setLikeCount((n) => n + (next ? -1 : 1));
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!(await confirmAction('Excluir publicação', 'Ela e os comentários serão apagados de vez.', 'Excluir', true))) return;
    try {
      await services.community.deletePost(post.id);
      onRemoved?.();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    }
  }

  async function block() {
    const ok = await confirmAction(
      `Bloquear ${post.author.publicName}?`,
      'Vocês deixam de ver as publicações e comentários um do outro e não podem interagir. A pessoa não é avisada. Você pode desbloquear no Perfil.',
      'Bloquear',
      true,
    );
    if (!ok) return;
    try {
      await services.community.setBlocked(post.author.id, true);
      onRemoved?.();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    }
  }

  const actions: SheetAction[] = post.isMine
    ? [
        { label: 'Editar texto', icon: 'create-outline', onPress: () => router.push({ pathname: '/comunidade/nova', params: { editar: post.id } }) },
        { label: 'Excluir publicação', icon: 'trash-outline', onPress: remove, danger: true },
      ]
    : [
        { label: 'Ver perfil', icon: 'person-circle-outline', onPress: () => router.push(`/comunidade/perfil/${post.author.id}`) },
        { label: 'Denunciar publicação', icon: 'flag-outline', onPress: () => setReport({ type: 'publicacao', id: post.id }) },
        { label: `Bloquear ${post.author.publicName}`, icon: 'hand-left-outline', onPress: block, danger: true },
      ];

  return (
    <Card style={{ gap: spacing.md }}>
      <Row gap={spacing.md}>
        <Pressable
          onPress={() => router.push(`/comunidade/perfil/${post.author.id}`)}
          accessibilityRole="link"
          accessibilityLabel={`Perfil de ${post.author.publicName}`}
          hitSlop={6}>
          <UserAvatar profile={post.author} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong" color={colors.textTitle}>
            {post.author.publicName}
          </AppText>
          <AppText variant="small" color={colors.textSubtle}>
            {formatRelative(post.createdAt)}
            {post.editedAt ? ' · editada' : ''}
          </AppText>
        </View>
        <Badge label={kind.label} tone={kind.tone} />
        {!compact ? (
          <Pressable
            onPress={() => setMenuOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Mais opções"
            hitSlop={10}>
            <Icon name="ellipsis-horizontal" size={20} color={colors.textSubtle} />
          </Pressable>
        ) : null}
      </Row>

      {post.moderation !== 'visivel' ? (
        <Badge
          tone={post.moderation === 'oculta' ? 'danger' : 'warning'}
          icon="eye-off-outline"
          label={
            post.moderation === 'oculta'
              ? `Oculta pela moderação${post.moderationReason ? `: ${post.moderationReason}` : ''}`
              : 'Em análise pela moderação (só você vê)'
          }
        />
      ) : null}

      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={onPress ? `Abrir publicação de ${post.author.publicName}` : undefined}
        style={({ pressed }) => ({ gap: spacing.md, opacity: pressed ? 0.8 : 1 })}>
        <AppText numberOfLines={compact ? 3 : undefined}>{post.text}</AppText>
        <PostPhotos post={post} compact={compact} />
      </Pressable>

      {!compact ? (
        <Row gap={spacing.lg}>
          <Pressable
            onPress={toggleLike}
            accessibilityRole="button"
            accessibilityLabel={liked ? 'Descurtir' : 'Curtir'}
            accessibilityState={{ selected: liked, disabled: post.moderation !== 'visivel' }}
            disabled={post.moderation !== 'visivel'}
            hitSlop={10}>
            <Row gap={4}>
              <Icon name={liked ? 'heart' : 'heart-outline'} color={liked ? colors.highlight : colors.textMuted} />
              <AppText variant="caption" color={colors.textMuted}>
                {likeCount}
              </AppText>
            </Row>
          </Pressable>
          <Pressable
            onPress={onPress}
            disabled={!onPress}
            accessibilityRole="button"
            accessibilityLabel={`${post.commentCount} comentários`}
            hitSlop={10}>
            <Row gap={4}>
              <Icon name="chatbubble-outline" color={colors.textMuted} />
              <AppText variant="caption" color={colors.textMuted}>
                {post.commentCount}
              </AppText>
            </Row>
          </Pressable>
        </Row>
      ) : null}

      <ActionSheet visible={menuOpen} onClose={() => setMenuOpen(false)} actions={actions} />
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </Card>
  );
}
