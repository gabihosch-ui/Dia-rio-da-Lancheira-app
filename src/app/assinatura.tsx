import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { DemoNotice } from '@/components/ui/brand';
import { AppText, Badge, Button, Card, Chip, Icon, Row, Screen, Section } from '@/components/ui/primitives';
import { ErrorState, LoadingState } from '@/components/ui/states';
import type { StorePlatform, SubscriptionState } from '@/domain/models';
import { useAsync } from '@/hooks/use-async';
import { formatDate } from '@/lib/format';
import { notify } from '@/lib/notify';
import { storeSubscriptionsUrl, type PurchaseSupport } from '@/lib/purchases';
import { SUBSCRIPTION_LABEL } from '@/lib/subscription';
import { services } from '@/services';
import { useDemoStore } from '@/state/demo-store';
import { useSubscription } from '@/state/subscription';
import { colors, spacing } from '@/theme/tokens';

const DEMO_STATES: { id: SubscriptionState; label: string }[] = [
  { id: 'nenhuma', label: 'Sem assinatura' },
  { id: 'ativa', label: 'Ativa' },
  { id: 'em_recuperacao', label: 'Falha no pagamento' },
  { id: 'cancelada_ate_fim', label: 'Cancelada' },
  { id: 'expirada', label: 'Expirada' },
];

const storeName = (p: StorePlatform | null | undefined) =>
  p === 'apple' ? 'App Store' : p === 'google' ? 'Google Play' : p === 'teste' ? 'loja de testes' : 'loja';

/** Explica por que a compra não está disponível neste aparelho/versão. */
const UNAVAILABLE: Record<Exclude<PurchaseSupport, 'ok'>, { title: string; text: string }> = {
  web: {
    title: 'Assine pelo celular',
    text: 'A assinatura é feita pelo aplicativo no iPhone (App Store) ou no Android (Google Play).',
  },
  expo_go: {
    title: 'Compra indisponível nesta versão de teste',
    text: 'No Expo Go não é possível comprar. Use o aplicativo de teste instalado (versão de desenvolvimento) ou a versão das lojas.',
  },
  not_configured: {
    title: 'Assinatura indisponível no momento',
    text: 'Não foi possível acessar a loja nesta versão do aplicativo. Nada foi cobrado.',
  },
};

export default function SubscriptionScreen() {
  const { setDemoSubscription } = useDemoStore();
  const sub = useSubscription();
  const plan = useAsync(() => services.catalog.getPlan(), []);
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const s = sub.view.state;
  const hasHistory = s !== 'nenhuma';
  const deviceStore = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
  const canBuy = !sub.isDemo && sub.support === 'ok';
  const unavailable = sub.isDemo ? null : sub.support === 'ok' ? null : UNAVAILABLE[sub.support];

  async function subscribe() {
    if (sub.isDemo) {
      notify(
        'Modo demonstração',
        `Aqui a compra é só simulada. No aplicativo real, a contratação é feita pela ${deviceStore}. Nada foi cobrado.`,
      );
      return;
    }
    if (unavailable) {
      notify(unavailable.title, unavailable.text);
      return;
    }
    setBusy('buy');
    try {
      const r = await sub.buy();
      if (r === 'active') notify('Bem-vinda ao Clube!', 'Sua assinatura está ativa. Aproveite todas as receitas.');
      else if (r === 'processing')
        notify('Pagamento recebido', 'Estamos confirmando com a loja. Em alguns minutos seu acesso será liberado.');
      else if (r === 'pending')
        notify('Pagamento pendente', 'A loja ainda está aguardando a aprovação do pagamento. Avisaremos quando liberar.');
      else if (r === 'unavailable')
        notify('Plano indisponível', 'Não conseguimos carregar o plano na loja agora. Tente de novo mais tarde.');
    } catch {
      notify('Não foi possível concluir', 'A compra não foi feita. Nada foi cobrado. Tente novamente.');
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    if (sub.isDemo || unavailable) {
      notify('Restaurar compras', unavailable?.text ?? 'No modo demonstração não há compras para restaurar.');
      return;
    }
    setBusy('restore');
    try {
      const r = await sub.restore();
      notify(
        r === 'active' ? 'Assinatura recuperada' : 'Nenhuma assinatura encontrada',
        r === 'active'
          ? 'Seu acesso ao Clube foi liberado neste celular.'
          : `Não encontramos assinatura ativa na sua conta da ${deviceStore}.`,
      );
    } catch {
      notify('Não foi possível restaurar', 'Verifique sua conexão e tente de novo.');
    } finally {
      setBusy(null);
    }
  }

  function manage() {
    const url = sub.view.managementUrl ?? storeSubscriptionsUrl(sub.view.platform);
    if (sub.isDemo || !url) {
      notify('Gerenciar assinatura', `A assinatura é gerenciada nas configurações da ${storeName(sub.view.platform)}.`);
      return;
    }
    Linking.openURL(url).catch(() =>
      notify('Gerenciar assinatura', `Abra as configurações da ${storeName(sub.view.platform)} para gerenciar.`),
    );
  }

  const priceLabel = sub.storePrice ?? (plan.status === 'success' ? plan.data.priceLabel : '');

  return (
    <Screen hasHeader>
      {plan.status === 'loading' || sub.loading ? <LoadingState /> : null}
      {plan.status === 'error' ? <ErrorState message={plan.error.message} onRetry={plan.reload} /> : null}
      {sub.error ? <ErrorState message={sub.error} onRetry={sub.reload} /> : null}

      {plan.status === 'success' && !sub.loading ? (
        <>
          <Card tone="primary" style={{ gap: spacing.md, paddingVertical: spacing.xl }}>
            <Row gap={spacing.sm}>
              <Icon name="star" size={24} color={colors.primary} />
              <AppText variant="subtitle">{plan.data.name}</AppText>
            </Row>
            <Row gap={spacing.xs} style={{ alignItems: 'flex-end' }}>
              <AppText variant="display" style={{ fontSize: 40, lineHeight: 46 }}>
                {priceLabel}
              </AppText>
              <AppText color={colors.textMuted} style={{ paddingBottom: 6 }}>
                {plan.data.periodLabel}
              </AppText>
            </Row>
            <View style={{ gap: spacing.sm }}>
              {plan.data.benefits.map((b) => (
                <Row key={b} gap={spacing.sm}>
                  <Icon name="checkmark-circle" size={20} color={colors.success} />
                  <AppText style={{ flex: 1 }}>{b}</AppText>
                </Row>
              ))}
            </View>
          </Card>

          {unavailable && !hasHistory ? (
            <Card tone="warning">
              <Row gap={spacing.sm}>
                <Icon name="information-circle" color={colors.warning} />
                <AppText variant="bodyStrong" color={colors.textTitle}>
                  {unavailable.title}
                </AppText>
              </Row>
              <AppText>{unavailable.text}</AppText>
            </Card>
          ) : null}

          {hasHistory ? (
            <Section title="Sua assinatura">
              <Card style={{ gap: spacing.md }}>
                <Row gap={spacing.sm} wrap>
                  <Badge label={SUBSCRIPTION_LABEL[s].label} tone={SUBSCRIPTION_LABEL[s].tone} />
                  {sub.view.sandbox ? <Badge label="Compra de teste" tone="neutral" /> : null}
                </Row>
                <InfoRow label="Plataforma" value={sub.view.platform ? storeName(sub.view.platform) : '—'} />
                {sub.view.currentPeriodEnd ? (
                  <InfoRow
                    label={
                      s === 'ativa'
                        ? 'Próxima renovação'
                        : s === 'expirada'
                          ? 'Expirou em'
                          : s === 'em_recuperacao'
                            ? 'Acesso garantido até'
                            : 'Acesso até'
                    }
                    value={formatDate(sub.view.currentPeriodEnd)}
                  />
                ) : null}
              </Card>

              {s === 'em_recuperacao' ? (
                <Card tone="warning">
                  <Row gap={spacing.sm}>
                    <Icon name="alert-circle" color={colors.warning} />
                    <AppText variant="bodyStrong" color={colors.textTitle}>
                      Não conseguimos renovar sua assinatura
                    </AppText>
                  </Row>
                  <AppText>
                    Atualize a forma de pagamento na {storeName(sub.view.platform)}. Seu acesso continua liberado durante
                    o período de tolerância da loja.
                  </AppText>
                </Card>
              ) : null}
              {s === 'cancelada_ate_fim' ? (
                <Card tone="accent">
                  <AppText>
                    Você cancelou a renovação. O acesso continua até a data acima. Para continuar no Clube, reative pela{' '}
                    {storeName(sub.view.platform)}.
                  </AppText>
                </Card>
              ) : null}
              {s === 'expirada' ? (
                <Card tone="danger">
                  <AppText>Sua assinatura terminou. Assine novamente para voltar a ver as receitas exclusivas.</AppText>
                </Card>
              ) : null}

              {s !== 'expirada' ? (
                <Button
                  label={`Gerenciar na ${storeName(sub.view.platform)}`}
                  icon="open-outline"
                  variant="secondary"
                  onPress={manage}
                />
              ) : null}
              {s === 'expirada' ? (
                <Button
                  label="Assinar novamente"
                  icon="star"
                  loading={busy === 'buy'}
                  disabled={!!busy || (!sub.isDemo && !canBuy)}
                  onPress={subscribe}
                />
              ) : null}
            </Section>
          ) : (
            <View style={{ gap: spacing.md }}>
              <Button
                label={`Assinar por ${priceLabel}/mês`}
                icon="star"
                fullWidth
                loading={busy === 'buy'}
                disabled={!!busy || (!sub.isDemo && !canBuy)}
                onPress={subscribe}
              />
              <AppText variant="caption" color={colors.textMuted} align="center">
                Renovação automática mensal. Cobrança na sua conta da {deviceStore} ao confirmar a compra. Cancele quando
                quiser nas configurações da {deviceStore}, até 24 horas antes da renovação.
              </AppText>
            </View>
          )}

          <Button
            label="Restaurar compras"
            icon="refresh"
            variant="ghost"
            loading={busy === 'restore'}
            disabled={!!busy}
            onPress={restore}
          />

          {sub.isDemo ? (
            <Section title="Simular estado (somente protótipo)">
              <Row gap={spacing.sm} wrap>
                {DEMO_STATES.map((d) => (
                  <Chip key={d.id} label={d.label} selected={s === d.id} onPress={() => setDemoSubscription(d.id)} />
                ))}
              </Row>
              <DemoNotice text="Estes botões apenas trocam a aparência das telas. No app real o status vem do servidor, confirmado com a Apple e o Google — nunca de uma informação guardada no aparelho." />
            </Section>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <AppText color={colors.textMuted}>{label}</AppText>
      <AppText variant="bodyStrong" color={colors.textTitle}>
        {value}
      </AppText>
    </Row>
  );
}
