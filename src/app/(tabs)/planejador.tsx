import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ClubGate } from '@/components/recipes/club-gate';
import { DemoNotice } from '@/components/ui/brand';
import { AppText, Badge, Button, Card, Icon, Row, Screen, Section } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import type { PlannerWeek } from '@/domain/models';
import { formatRelative } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { PLANNER_STEPS, TOTAL_STEPS } from '@/lib/planner';
import { USING_REAL_RECIPES } from '@/services';
import { useLibrary } from '@/state/library';
import { usePlanner } from '@/state/planner';
import { colors, radius, spacing } from '@/theme/tokens';

export default function PlannerHomeScreen() {
  const planner = usePlanner();
  const { access } = useLibrary();
  const [busy, setBusy] = useState<string | null>(null);
  const { weeks } = planner;
  const active = weeks.filter((w) => w.status === 'ativo');
  const drafts = weeks.filter((w) => w.status === 'rascunho');
  const archived = weeks.filter((w) => w.status === 'arquivado');
  // No banco real, criar e editar semanas exige o Clube (o servidor também confere).
  const canCreate = !USING_REAL_RECIPES || access.hasAccess;

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(null);
    }
  }

  const newWeek = () =>
    run('nova', async () => {
      const w = await planner.createWeek();
      router.push(`/planejador/${w.id}`);
    });

  const actions: WeekActions = {
    busy,
    canCreate,
    archive: (w) => run(`arq-${w.id}`, () => planner.setWeekStatus(w.id, 'arquivado')),
    reuse: (w) =>
      run(`dup-${w.id}`, async () => {
        const id = await planner.duplicateWeek(w.id);
        notify('Semana copiada', 'Confira o que você já tem em casa e conclua a nova semana.');
        router.push(`/planejador/${id}`);
      }),
    remove: async (w) => {
      const ok = await confirmAction('Apagar planejamento?', `"${w.title}" será apagado. Não dá para desfazer.`, 'Apagar', true);
      if (ok) await run(`del-${w.id}`, () => planner.removeWeek(w.id));
    },
  };

  return (
    <Screen>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="display">Planejador</AppText>
        <AppText color={colors.textMuted}>Organize as lancheiras da semana em 6 etapas.</AppText>
      </View>

      <Card tone="info" style={{ gap: spacing.md }}>
        {PLANNER_STEPS.map((s) => (
          <Row key={s.step} gap={spacing.md}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <AppText variant="caption" color={colors.textTitle} style={{ fontWeight: '800' }}>
                {s.step}
              </AppText>
            </View>
            <AppText style={{ flex: 1 }}>{s.title}</AppText>
          </Row>
        ))}
      </Card>

      {!access.hasAccess ? (
        <ClubGate
          title="Planejador do Clube"
          message={
            USING_REAL_RECIPES
              ? 'O Planejador semanal é um benefício do Clube. Com o Clube você cria, salva e reaproveita suas semanas.'
              : 'O Planejador semanal é um benefício do Clube. Explore os exemplos abaixo para conhecer o funcionamento.'
          }
        />
      ) : null}

      {canCreate ? (
        <Button
          label="Planejar nova semana"
          icon="add"
          fullWidth
          loading={busy === 'nova'}
          onPress={newWeek}
        />
      ) : null}

      {planner.status === 'loading' && weeks.length === 0 ? <LoadingState /> : null}
      {planner.status === 'error' ? (
        <ErrorState message="Não foi possível carregar seus planejamentos." onRetry={planner.reload} />
      ) : null}

      {planner.status !== 'error' && !(planner.status === 'loading' && weeks.length === 0) ? (
        <>
          <WeekGroup title="Semana ativa" weeks={active} empty="Nenhuma semana ativa no momento." actions={actions} />
          <WeekGroup title="Rascunhos" weeks={drafts} empty="Nenhum rascunho. Comece uma nova semana!" actions={actions} />
          <WeekGroup
            title="Anteriores"
            weeks={archived}
            empty="Os planejamentos arquivados aparecerão aqui."
            actions={actions}
          />
        </>
      ) : null}

      {USING_REAL_RECIPES ? null : (
        <DemoNotice text="Modo demonstração: os planejamentos ficam apenas na memória deste aparelho e são apagados ao fechar o app. Com a conta conectada, cada planejamento fica salvo e pertence só a você." />
      )}
    </Screen>
  );
}

interface WeekActions {
  busy: string | null;
  canCreate: boolean;
  archive: (w: PlannerWeek) => void;
  reuse: (w: PlannerWeek) => void;
  remove: (w: PlannerWeek) => void;
}

function WeekGroup({
  title,
  weeks,
  empty,
  actions,
}: {
  title: string;
  weeks: PlannerWeek[];
  empty: string;
  actions: WeekActions;
}) {
  return (
    <Section title={title}>
      {weeks.length === 0 ? <EmptyState icon="calendar-clear-outline" title={empty} /> : null}
      {weeks.map((w) => (
        <View key={w.id} style={{ gap: spacing.sm }}>
          <Card onPress={() => router.push(`/planejador/${w.id}`)} accessibilityLabel={`Abrir ${w.title}`}>
            <Row gap={spacing.md}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: radius.md,
                  backgroundColor: w.status === 'ativo' ? colors.primary : colors.surfaceMuted,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Icon name={w.status === 'arquivado' ? 'archive-outline' : 'calendar'} color={colors.textTitle} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <AppText variant="bodyStrong" color={colors.textTitle}>
                  {w.title}
                </AppText>
                <Row gap={spacing.sm} wrap>
                  {w.status === 'rascunho' ? (
                    <Badge label={`Etapa ${w.currentStep} de ${TOTAL_STEPS}`} tone="warning" />
                  ) : (
                    <Badge
                      label={`${w.recipeIds.length} receitas`}
                      tone={w.status === 'ativo' ? 'success' : 'neutral'}
                    />
                  )}
                  <AppText variant="small" color={colors.textSubtle}>
                    atualizado {formatRelative(w.updatedAt)}
                  </AppText>
                </Row>
              </View>
              <Icon name="chevron-forward" color={colors.textSubtle} />
            </Row>
          </Card>
          <Row gap={spacing.sm} wrap>
            {w.status === 'ativo' ? (
              <Button
                label="Arquivar"
                icon="archive-outline"
                variant="secondary"
                small
                loading={actions.busy === `arq-${w.id}`}
                onPress={() => actions.archive(w)}
              />
            ) : null}
            {w.status !== 'rascunho' && actions.canCreate ? (
              <Button
                label="Reaproveitar semana"
                icon="copy-outline"
                variant="secondary"
                small
                loading={actions.busy === `dup-${w.id}`}
                onPress={() => actions.reuse(w)}
              />
            ) : null}
            {w.status !== 'ativo' ? (
              <Button
                label="Apagar"
                icon="trash-outline"
                variant="ghost"
                small
                loading={actions.busy === `del-${w.id}`}
                onPress={() => actions.remove(w)}
              />
            ) : null}
          </Row>
        </View>
      ))}
    </Section>
  );
}
