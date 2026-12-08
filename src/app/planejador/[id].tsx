import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Share, View, type ScrollViewInstance } from 'react-native';

import {
  StepChooseRecipes,
  StepDistribute,
  StepPantry,
  StepPrep,
  StepSides,
  StepSummary,
  type PlannerCatalog,
  type StepProps,
} from '@/components/planner/steps';
import { AppText, Badge, Button, Row, Screen } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import type { PlannerRecipeSource, PlannerWeek, RecipeSummary } from '@/domain/models';
import { useAsync } from '@/hooks/use-async';
import { notify, notYet } from '@/lib/notify';
import {
  addRecipeToWeek,
  canAdvance,
  PLANNER_STEPS,
  plannerShareText,
  pruneWeek,
  TOTAL_STEPS,
} from '@/lib/planner';
import { services } from '@/services';
import { usePlanner } from '@/state/planner';
import { colors, radius, spacing } from '@/theme/tokens';

const STEP_COMPONENTS: Record<number, (p: StepProps) => React.ReactNode> = {
  1: StepChooseRecipes,
  2: StepPrep,
  3: StepDistribute,
  4: StepSides,
  5: StepPantry,
  6: StepSummary,
};

/** Receitas publicadas para a etapa 1: busca com espera curta e "ver mais". */
function useCatalog(): PlannerCatalog {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [pages, setPages] = useState<{ key: string; items: RecipeSummary[]; hasMore: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{ key: string; status: 'ready' | 'error' }>();
  const reqKey = `${debounced}|${page}|${attempt}`;
  const status: PlannerCatalog['status'] = result?.key === reqKey ? result.status : 'loading';

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(query.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    const key = `${debounced}|${page}|${attempt}`;
    services.recipes.search({ text: debounced }, page).then(
      (res) => {
        if (cancelled) return;
        setPages((prev) => ({
          key: debounced,
          hasMore: res.hasMore,
          items: page > 0 && prev?.key === debounced ? [...prev.items, ...res.items] : res.items,
        }));
        setResult({ key, status: 'ready' });
      },
      () => {
        if (!cancelled) setResult({ key, status: 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [debounced, page, attempt]);

  return {
    status,
    items: pages?.key === debounced ? pages.items : [],
    hasMore: !!pages?.hasMore,
    query,
    setQuery,
    loadMore: () => setPage((p) => p + 1),
    retry: () => setAttempt((n) => n + 1),
  };
}

/** Dados das receitas escolhidas, buscados só para as que ainda não estão em memória. */
function useChosenRecipes(ids: string[]) {
  const [cache, setCache] = useState<Record<string, PlannerRecipeSource>>({});
  const [failed, setFailed] = useState(false);
  const missing = ids.filter((id) => !cache[id]);
  const key = missing.join(',');
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    services.recipes.getForPlanner(key.split(',')).then(
      (rows) => {
        if (cancelled) return;
        setFailed(false);
        setCache((prev) => {
          const next = { ...prev };
          for (const r of rows) next[r.id] = r;
          // Receita que não voltou (despublicada): marca para não buscar de novo.
          for (const id of key.split(',')) next[id] ??= { id, title: 'Receita indisponível', yieldLabel: '', categoryIds: [], ingredients: [] };
          return next;
        });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key]);
  return { recipes: ids.map((id) => cache[id]).filter((r): r is PlannerRecipeSource => !!r), loading: !!key && !failed, failed };
}

export default function PlannerWizardScreen() {
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  const planner = usePlanner();
  const stored = planner.getWeek(id);

  if (!stored) {
    return (
      <Screen hasHeader>
        {planner.status === 'loading' ? (
          <LoadingState />
        ) : (
          <EmptyState
            icon="calendar-clear-outline"
            title="Planejamento não encontrado"
            action={{ label: 'Voltar', onPress: () => router.back() }}
          />
        )}
      </Screen>
    );
  }
  return <Wizard key={stored.id} stored={stored} addRecipeId={add} />;
}

function Wizard({ stored, addRecipeId }: { stored: PlannerWeek; addRecipeId?: string }) {
  const planner = usePlanner();
  const rules = planner.rules;
  const [week, setWeek] = useState<PlannerWeek>(() =>
    addRecipeId ? addRecipeToWeek(stored, addRecipeId, rules).week : stored,
  );
  const [step, setStep] = useState<number>(() => (stored.status !== 'rascunho' ? TOTAL_STEPS : stored.currentStep));
  const [saving, setSaving] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const catalog = useCatalog();
  const chosen = useChosenRecipes(week.recipeIds);
  const support = useAsync(async () => {
    const [sideItems, units] = await Promise.all([services.planner.listSideItems(), services.recipes.listUnits()]);
    return { sideItems, units };
  }, []);

  if (support.status === 'loading')
    return (
      <Screen hasHeader>
        <LoadingState />
      </Screen>
    );
  if (support.status === 'error')
    return (
      <Screen hasHeader>
        <ErrorState message={support.error.message} onRetry={support.reload} />
      </Screen>
    );

  const readOnly = week.status === 'arquivado';
  const check = canAdvance(step, week, rules);
  const meta = PLANNER_STEPS[step - 1];
  const StepView = STEP_COMPONENTS[step];
  const { sideItems, units } = support.data;

  function update(next: PlannerWeek) {
    if (readOnly) return;
    setWeek(pruneWeek(next));
  }

  /** Grava no servidor; devolve false (e avisa) se algo falhar. */
  async function persist(next: PlannerWeek): Promise<PlannerWeek | null> {
    setSaving(true);
    try {
      const saved = await planner.saveWeek(next);
      setWeek(saved);
      return saved;
    } catch (e) {
      notify('Não foi possível salvar', e instanceof Error ? e.message : undefined);
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function goTo(target: number) {
    const reached = Math.max(week.currentStep, target);
    const next = { ...week, currentStep: week.status === 'rascunho' ? reached : week.currentStep };
    // Rascunho: salva a cada etapa. Semana ativa: só no botão "Salvar alterações".
    if (!readOnly && week.status === 'rascunho' && !(await persist(next))) return;
    if (readOnly || week.status !== 'rascunho') setWeek(next);
    setStep(target);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  async function saveDraft() {
    if (await persist({ ...week, currentStep: Math.max(week.currentStep, step) })) {
      notify('Rascunho salvo', 'Você pode continuar depois pela aba Planejador.');
      router.back();
    }
  }

  async function finish() {
    const saved = await persist({ ...week, currentStep: TOTAL_STEPS });
    if (!saved) return;
    try {
      setSaving(true);
      await planner.setWeekStatus(saved.id, 'ativo');
      notify('Semana ativada!', 'Seu cardápio e a lista de compras estão prontos.');
      router.back();
    } catch (e) {
      notify('Não foi possível ativar', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function reactivate() {
    try {
      setSaving(true);
      await planner.setWeekStatus(week.id, 'ativo');
      router.back();
    } catch (e) {
      notify('Não foi possível reativar', e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function share() {
    try {
      await Share.share({ title: week.title, message: plannerShareText(week, chosen.recipes, sideItems, units) });
    } catch {
      notify('Não foi possível compartilhar', 'Seu aparelho não permitiu abrir o compartilhamento.');
    }
  }

  const footer = readOnly ? (
    <Button label="Reativar semana" variant="secondary" fullWidth loading={saving} onPress={reactivate} />
  ) : (
    <View style={{ gap: spacing.sm }}>
      {!check.ok ? (
        <AppText variant="caption" color={colors.warning} align="center" accessibilityLiveRegion="polite">
          {check.message}
        </AppText>
      ) : null}
      <Row gap={spacing.sm}>
        {step > 1 ? (
          <View style={{ flex: 1 }}>
            <Button label="Voltar" variant="secondary" fullWidth disabled={saving} onPress={() => goTo(step - 1)} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          {step < TOTAL_STEPS ? (
            <Button
              label="Próxima etapa"
              fullWidth
              disabled={!check.ok}
              loading={saving}
              onPress={() => goTo(step + 1)}
            />
          ) : week.status === 'ativo' ? (
            <Button
              label="Salvar alterações"
              fullWidth
              loading={saving}
              onPress={async () => {
                if (await persist(week)) router.back();
              }}
            />
          ) : (
            <Button label="Concluir semana" icon="checkmark" fullWidth loading={saving} onPress={finish} />
          )}
        </View>
      </Row>
    </View>
  );

  const needsRecipes = step >= 2;

  return (
    <>
      <Stack.Screen
        options={{
          title: week.title,
          headerRight: () =>
            week.status === 'rascunho' ? (
              <Pressable
                onPress={saveDraft}
                disabled={saving}
                accessibilityRole="button"
                hitSlop={12}
                style={{ paddingHorizontal: spacing.sm }}>
                <AppText variant="caption" color={colors.accent} style={{ fontWeight: '800' }}>
                  Salvar rascunho
                </AppText>
              </Pressable>
            ) : null,
        }}
      />
      <Screen hasHeader footer={footer} scrollRef={scrollRef}>
        <StepIndicator
          step={step}
          reached={week.status === 'rascunho' ? week.currentStep : TOTAL_STEPS}
          onSelect={goTo}
        />
        <View style={{ gap: spacing.xs }}>
          <Row gap={spacing.sm}>
            <AppText variant="caption" color={colors.accent} style={{ fontWeight: '800' }}>
              ETAPA {step} DE {TOTAL_STEPS}
            </AppText>
            {readOnly ? <Badge label="Arquivada (somente leitura)" tone="neutral" /> : null}
          </Row>
          <AppText variant="title">{meta.title}</AppText>
        </View>

        {needsRecipes && chosen.failed ? (
          <ErrorState message="Não foi possível carregar as receitas da semana." />
        ) : needsRecipes && chosen.loading ? (
          <LoadingState />
        ) : (
          <View style={{ gap: spacing.md }} pointerEvents={readOnly ? 'none' : 'auto'}>
            <StepView
              week={week}
              onChange={update}
              recipes={chosen.recipes}
              catalog={catalog}
              sideItems={sideItems}
              units={units}
              rules={rules}
            />
          </View>
        )}

        {step === TOTAL_STEPS ? (
          <Row gap={spacing.sm} wrap>
            <Button label="Compartilhar" icon="share-social-outline" variant="secondary" small onPress={share} />
            <Button
              label="Gerar PDF"
              icon="document-outline"
              variant="secondary"
              small
              onPress={() => notYet('Gerar PDF', 'próxima fase')}
            />
          </Row>
        ) : null}
      </Screen>
    </>
  );
}

function StepIndicator({ step, reached, onSelect }: { step: number; reached: number; onSelect: (s: number) => void }) {
  return (
    <Row gap={spacing.xs}>
      {PLANNER_STEPS.map((s) => {
        const enabled = s.step <= reached;
        const current = s.step === step;
        return (
          <Pressable
            key={s.step}
            disabled={!enabled}
            onPress={() => onSelect(s.step)}
            accessibilityRole="button"
            accessibilityLabel={`Etapa ${s.step}: ${s.title}`}
            accessibilityState={{ selected: current, disabled: !enabled }}
            style={{ flex: 1, gap: 4, alignItems: 'center' }}>
            <View
              style={{
                height: 6,
                alignSelf: 'stretch',
                borderRadius: radius.pill,
                backgroundColor: current ? colors.accent : enabled ? colors.primary : colors.border,
              }}
            />
            <AppText
              variant="small"
              color={current ? colors.accent : enabled ? colors.textTitle : colors.textSubtle}
              style={{ fontSize: 10 }}
              numberOfLines={1}>
              {s.short}
            </AppText>
          </Pressable>
        );
      })}
    </Row>
  );
}
