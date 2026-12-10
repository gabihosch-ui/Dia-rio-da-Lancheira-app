import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, Icon, Row, Screen, type IconName } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useAsync } from '@/hooks/use-async';
import { formatRelative } from '@/lib/format';
import { notify } from '@/lib/notify';
import { enablePush, PUSH_SUPPORT_MESSAGE, pushEnabledHere, pushSupport } from '@/lib/push';
import { services } from '@/services';
import { colors, spacing } from '@/theme/tokens';

const ICON: Record<string, IconName> = {
  comunidade_curtida: 'heart',
  comunidade_comentario: 'chatbubble',
  comunidade_moderacao: 'shield-checkmark',
  aviso_equipe: 'megaphone',
  assinatura_ativa: 'star',
  assinatura_pagamento: 'card',
  assinatura_expirada: 'star-outline',
};

export default function NotificationsScreen() {
  const list = useAsync(() => services.notifications.list(), []);
  const [pushState, setPushState] = useState<'idle' | 'busy' | 'on'>(() => (pushEnabledHere() ? 'on' : 'idle'));

  // Abrir a tela marca as notificações como lidas (o destaque some na próxima visita).
  const loaded = list.status === 'success';
  useEffect(() => {
    if (loaded) services.notifications.markAllRead();
  }, [loaded]);

  async function turnOnPush() {
    setPushState('busy');
    try {
      const r = await enablePush(true);
      if (r === 'enabled') {
        setPushState('on');
        return;
      }
      setPushState('idle');
      notify(
        'Avisos no celular',
        r === 'denied' ? 'Permita as notificações do Diário da Lancheira nos ajustes do celular.' : PUSH_SUPPORT_MESSAGE[r],
      );
    } catch (e) {
      setPushState('idle');
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    }
  }

  const support = pushSupport();

  return (
    <Screen hasHeader>
      <Card tone="info">
        <Row gap={spacing.md}>
          <Icon name="phone-portrait-outline" />
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="bodyStrong" color={colors.textTitle}>
              Avisos no celular
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {pushState === 'on'
                ? 'Ligados neste aparelho.'
                : support === 'ok'
                  ? 'Receba um aviso quando curtirem ou comentarem suas publicações.'
                  : PUSH_SUPPORT_MESSAGE[support]}
            </AppText>
          </View>
        </Row>
        {support === 'ok' && pushState !== 'on' ? (
          <Button label="Ligar avisos" small loading={pushState === 'busy'} onPress={turnOnPush} />
        ) : null}
      </Card>

      {list.status === 'loading' ? <LoadingState /> : null}
      {list.status === 'error' ? <ErrorState message={list.error.message} onRetry={list.reload} /> : null}
      {list.status === 'success' && list.data.length === 0 ? (
        <EmptyState icon="notifications-off-outline" title="Sem notificações" />
      ) : null}
      {list.status === 'success'
        ? list.data.map((n) => (
            <Card
              key={n.id}
              tone={n.read ? 'surface' : 'accent'}
              onPress={
                n.postId
                  ? () => router.push(`/comunidade/${n.postId}`)
                  : n.type.startsWith('assinatura_')
                    ? () => router.push('/assinatura')
                    : undefined
              }
              accessibilityLabel={n.title}>
              <Row gap={spacing.md} style={{ alignItems: 'flex-start' }}>
                <Icon name={ICON[n.type] ?? (n.read ? 'notifications-outline' : 'notifications')} color={colors.accent} />
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodyStrong" color={colors.textTitle}>
                    {n.title}
                  </AppText>
                  {n.body ? <AppText>{n.body}</AppText> : null}
                  <AppText variant="small" color={colors.textSubtle}>
                    {formatRelative(n.createdAt)}
                  </AppText>
                </View>
              </Row>
            </Card>
          ))
        : null}
    </Screen>
  );
}
