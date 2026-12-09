import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { PostCard } from '@/components/community/post-card';
import { ReportSheet } from '@/components/community/report-sheet';
import { UserAvatar } from '@/components/community/user-avatar';
import { AppText, Badge, Button, Card, Icon, Row, Screen, Section } from '@/components/ui/primitives';
import { ActionSheet, type SheetAction } from '@/components/ui/sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import type { CommunityComment, ReportTarget } from '@/domain/models';
import { useAsync } from '@/hooks/use-async';
import { useCommunityStatus } from '@/hooks/use-community-status';
import { COMMUNITY_LIMITS, validatePostText } from '@/lib/community';
import { formatRelative } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { services } from '@/services';
import { colors, radius, spacing } from '@/theme/tokens';

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const status = useCommunityStatus();
  const [version, setVersion] = useState(0);
  const data = useAsync(async () => {
    const post = await services.community.getPost(id);
    const comments = post ? await services.community.listComments(id) : [];
    return { post, comments };
  }, [id, version]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [menuFor, setMenuFor] = useState<CommunityComment | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const reload = () => setVersion((v) => v + 1);

  if (data.status === 'loading' && version === 0)
    return (
      <Screen hasHeader>
        <LoadingState />
      </Screen>
    );
  if (data.status === 'error')
    return (
      <Screen hasHeader>
        <ErrorState message={data.error.message} onRetry={data.reload} />
      </Screen>
    );
  const post = data.data?.post;
  const comments = data.data?.comments ?? [];
  if (data.status === 'success' && !post)
    return (
      <Screen hasHeader>
        <EmptyState title="Publicação não encontrada" message="Ela pode ter sido removida." />
      </Screen>
    );
  if (!post)
    return (
      <Screen hasHeader>
        <LoadingState />
      </Screen>
    );

  async function send() {
    const problem = validatePostText(text, 1, COMMUNITY_LIMITS.commentMax);
    if (problem) {
      notify('Comentário', problem);
      return;
    }
    setSending(true);
    try {
      await services.community.addComment(id, text.trim());
      setText('');
      reload();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setSending(false);
    }
  }

  async function removeComment(c: CommunityComment) {
    if (!(await confirmAction('Apagar comentário', 'Ele será apagado de vez.', 'Apagar', true))) return;
    try {
      await services.community.deleteComment(c.id);
      reload();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    }
  }

  function commentActions(c: CommunityComment): SheetAction[] {
    const list: SheetAction[] = [];
    if (c.isMine || post?.isMine) list.push({ label: 'Apagar comentário', icon: 'trash-outline', onPress: () => removeComment(c), danger: true });
    if (!c.isMine) {
      list.push({ label: 'Ver perfil', icon: 'person-circle-outline', onPress: () => router.push(`/comunidade/perfil/${c.author.id}`) });
      list.push({ label: 'Denunciar comentário', icon: 'flag-outline', onPress: () => setReport({ type: 'comentario', id: c.id }) });
    }
    return list;
  }

  const canComment = status.canParticipate && post.moderation === 'visivel';

  return (
    <Screen hasHeader>
      <PostCard key={`${post.id}-${version}`} post={post} canParticipate={status.canParticipate} onRemoved={() => router.back()} />
      <Section title={`Comentários (${comments.length})`}>
        {comments.length === 0 ? <AppText color={colors.textMuted}>Seja a primeira pessoa a comentar.</AppText> : null}
        {comments.map((c) => (
          <Card key={c.id}>
            <Row gap={spacing.md} style={{ alignItems: 'flex-start' }}>
              <Pressable
                onPress={() => router.push(`/comunidade/perfil/${c.author.id}`)}
                accessibilityRole="link"
                accessibilityLabel={`Perfil de ${c.author.publicName}`}>
                <UserAvatar profile={c.author} size={32} />
              </Pressable>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="caption" color={colors.textTitle} style={{ fontWeight: '800' }}>
                  {c.author.publicName}{' '}
                  <AppText variant="small" color={colors.textSubtle}>
                    · {formatRelative(c.createdAt)}
                  </AppText>
                </AppText>
                <AppText>{c.text}</AppText>
                {c.moderation !== 'visivel' ? (
                  <Badge tone="warning" icon="eye-off-outline" label="Oculto pela moderação (só você vê)" />
                ) : null}
              </View>
              <Pressable onPress={() => setMenuFor(c)} accessibilityRole="button" accessibilityLabel="Opções do comentário" hitSlop={10}>
                <Icon name="ellipsis-vertical" size={18} color={colors.textSubtle} />
              </Pressable>
            </Row>
          </Card>
        ))}

        {canComment ? (
          <View style={{ gap: spacing.sm }}>
            <TextInput
              value={text}
              onChangeText={(t) => setText(t.slice(0, COMMUNITY_LIMITS.commentMax))}
              placeholder="Escreva um comentário…"
              placeholderTextColor={colors.textSubtle}
              multiline
              accessibilityLabel="Escreva um comentário"
              style={{
                minHeight: 60,
                backgroundColor: colors.surface,
                borderRadius: radius.md,
                borderWidth: 1.5,
                borderColor: colors.border,
                padding: spacing.md,
                fontSize: 16,
                color: colors.text,
                textAlignVertical: 'top',
              }}
            />
            <Button label="Comentar" icon="chatbubble-outline" variant="secondary" loading={sending} disabled={!text.trim()} onPress={send} />
          </View>
        ) : (
          <AppText variant="caption" color={colors.textMuted} align="center">
            {post.moderation !== 'visivel'
              ? 'Comentários fechados enquanto a moderação analisa.'
              : status.suspendedUntil
                ? 'Sua participação está pausada pela moderação.'
                : 'Comentar é um benefício do Clube.'}
          </AppText>
        )}
      </Section>

      <ActionSheet visible={!!menuFor} onClose={() => setMenuFor(null)} actions={menuFor ? commentActions(menuFor) : []} />
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </Screen>
  );
}
