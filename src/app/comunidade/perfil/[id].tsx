import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { PostCard } from '@/components/community/post-card';
import { ReportSheet } from '@/components/community/report-sheet';
import { UserAvatar } from '@/components/community/user-avatar';
import { AppText, Button, Card, Row, Screen, Section } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import type { ReportTarget } from '@/domain/models';
import { useAsync } from '@/hooks/use-async';
import { useCommunityStatus } from '@/hooks/use-community-status';
import { formatDate } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { services } from '@/services';
import { colors, spacing } from '@/theme/tokens';

/** Perfil público: só nome, foto, data de entrada e publicações. Nada de e-mail ou dados privados. */
export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const status = useCommunityStatus();
  const [version, setVersion] = useState(0);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const data = useAsync(async () => {
    const profile = await services.community.getProfile(id);
    const posts = profile && !profile.blockedByMe ? await services.community.listPosts({ authorId: id }) : null;
    return { profile, posts };
  }, [id, version]);

  if (data.status === 'loading')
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
  const { profile, posts } = data.data;
  if (!profile)
    return (
      <Screen hasHeader>
        <EmptyState icon="person-outline" title="Perfil indisponível" message="Esta pessoa não está disponível na comunidade." />
      </Screen>
    );

  async function toggleBlock() {
    if (!profile) return;
    const next = !profile.blockedByMe;
    if (
      next &&
      !(await confirmAction(
        `Bloquear ${profile.publicName}?`,
        'Vocês deixam de ver as publicações e comentários um do outro e não podem interagir. A pessoa não é avisada.',
        'Bloquear',
        true,
      ))
    )
      return;
    try {
      await services.community.setBlocked(profile.id, next);
      setVersion((v) => v + 1);
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    }
  }

  return (
    <Screen hasHeader>
      <Card style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl }}>
        <UserAvatar profile={profile} size={88} />
        <AppText variant="title">{profile.publicName}</AppText>
        <AppText variant="small" color={colors.textSubtle}>
          Na comunidade desde {formatDate(profile.memberSince)} · {profile.postCount}{' '}
          {profile.postCount === 1 ? 'publicação' : 'publicações'}
        </AppText>
        {profile.isMe ? (
          <Button label="Editar meu perfil" icon="create-outline" variant="outline" small onPress={() => router.push('/perfil/editar')} />
        ) : (
          <Row gap={spacing.sm}>
            <Button
              label={profile.blockedByMe ? 'Desbloquear' : 'Bloquear'}
              icon="hand-left-outline"
              variant={profile.blockedByMe ? 'secondary' : 'outline'}
              small
              onPress={toggleBlock}
            />
            <Button label="Denunciar" icon="flag-outline" variant="outline" small onPress={() => setReport({ type: 'perfil', id: profile.id })} />
          </Row>
        )}
      </Card>

      {profile.blockedByMe ? (
        <AppText color={colors.textMuted} align="center">
          Você bloqueou esta pessoa. As publicações dela não aparecem para você.
        </AppText>
      ) : (
        <Section title="Publicações">
          {posts && posts.items.length === 0 ? <AppText color={colors.textMuted}>Nenhuma publicação ainda.</AppText> : null}
          {posts?.items.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              canParticipate={status.canParticipate}
              onPress={() => router.push(`/comunidade/${p.id}`)}
              onRemoved={() => setVersion((v) => v + 1)}
            />
          ))}
        </Section>
      )}
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </Screen>
  );
}
