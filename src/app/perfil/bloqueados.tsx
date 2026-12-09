import { View } from 'react-native';

import { UserAvatar } from '@/components/community/user-avatar';
import { AppText, Button, Card, Row, Screen } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useAsync } from '@/hooks/use-async';
import { notify } from '@/lib/notify';
import { services } from '@/services';
import { colors, spacing } from '@/theme/tokens';

export default function BlockedScreen() {
  const list = useAsync(() => services.community.listBlocked(), []);

  async function unblock(id: string) {
    try {
      await services.community.setBlocked(id, false);
      list.reload();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    }
  }

  return (
    <Screen hasHeader>
      <AppText color={colors.textMuted}>
        Pessoas bloqueadas não veem suas publicações e comentários, e você não vê os delas. Ninguém é avisado do
        bloqueio. Para denunciar algo, use o menu ••• da publicação ou do comentário.
      </AppText>
      {list.status === 'loading' ? <LoadingState /> : null}
      {list.status === 'error' ? <ErrorState message={list.error.message} onRetry={list.reload} /> : null}
      {list.status === 'success' && list.data.length === 0 ? (
        <EmptyState icon="hand-left-outline" title="Ninguém bloqueado" />
      ) : null}
      {list.status === 'success'
        ? list.data.map((p) => (
            <Card key={p.id}>
              <Row gap={spacing.md}>
                <UserAvatar profile={p} />
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong" color={colors.textTitle}>
                    {p.publicName}
                  </AppText>
                </View>
                <Button label="Desbloquear" small variant="outline" onPress={() => unblock(p.id)} />
              </Row>
            </Card>
          ))
        : null}
    </Screen>
  );
}
