/**
 * Planejamentos da pessoa logada (Supabase com RLS) ou do modo demonstração.
 * As telas usam este estado; as regras valem também no servidor.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createEmptyWeek, demoPlannerRules } from '@/data/demo/misc';
import type { PlannerRules, PlannerStatus, PlannerWeek } from '@/domain/models';
import { addRecipeToWeek as addRecipeRule, nextMonday, weekTitle, type AddRecipeResult } from '@/lib/planner';
import { services, USING_REAL_RECIPES } from '@/services';
import { useAuth } from '@/state/auth';

interface PlannerValue {
  status: 'loading' | 'ready' | 'error';
  rules: PlannerRules;
  weeks: PlannerWeek[];
  reload: () => void;
  getWeek: (id: string) => PlannerWeek | undefined;
  /** Cria um rascunho vazio no servidor (ou com uma receita já escolhida). */
  createWeek: (firstRecipeId?: string) => Promise<PlannerWeek>;
  saveWeek: (week: PlannerWeek) => Promise<PlannerWeek>;
  setWeekStatus: (id: string, status: Exclude<PlannerStatus, 'rascunho'>) => Promise<void>;
  duplicateWeek: (id: string) => Promise<string>;
  removeWeek: (id: string) => Promise<void>;
  addRecipeToWeek: (weekId: string, recipeId: string) => Promise<AddRecipeResult>;
}

const Ctx = createContext<PlannerValue | null>(null);

export function PlannerProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [version, setVersion] = useState(0);
  const loadKey = `${userId ?? ''}:${version}`;
  // Planejamentos guardados junto com a conta dona, para nunca mostrar os de outra conta após trocar de login.
  const [store, setStore] = useState<{ owner: string | null; weeks: PlannerWeek[] }>({ owner: null, weeks: [] });
  const [rules, setRules] = useState<PlannerRules>(demoPlannerRules);
  const [loaded, setLoaded] = useState<{ key: string; status: 'ready' | 'error' } | null>(null);
  const weeks = useMemo(() => (store.owner === userId ? store.weeks : []), [store, userId]);
  const status: PlannerValue['status'] = loaded?.key === loadKey ? loaded.status : 'loading';
  const setWeeks = useCallback(
    (fn: (prev: PlannerWeek[]) => PlannerWeek[]) =>
      setStore((s) => ({ owner: userId, weeks: fn(s.owner === userId ? s.weeks : []) })),
    [userId],
  );

  useEffect(() => {
    if (USING_REAL_RECIPES && !userId) return;
    let cancelled = false;
    const key = `${userId ?? ''}:${version}`;
    Promise.all([services.planner.listWeeks(), services.planner.getRules()]).then(
      ([w, r]) => {
        if (cancelled) return;
        setStore({ owner: userId, weeks: w });
        setRules(r);
        setLoaded({ key, status: 'ready' });
      },
      () => {
        if (!cancelled) setLoaded({ key, status: 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, version]);

  const upsert = useCallback(
    (w: PlannerWeek) => setWeeks((prev) => [w, ...prev.filter((x) => x.id !== w.id)]),
    [setWeeks],
  );

  const getWeek = useCallback((id: string) => weeks.find((w) => w.id === id), [weeks]);

  const saveWeek = useCallback(
    async (week: PlannerWeek) => {
      const saved = await services.planner.saveWeek(week);
      upsert(saved);
      return saved;
    },
    [upsert],
  );

  const createWeek = useCallback(
    async (firstRecipeId?: string) => {
      const start = nextMonday(new Date());
      const empty = createEmptyWeek('', start, weekTitle(start));
      return saveWeek(firstRecipeId ? { ...empty, recipeIds: [firstRecipeId] } : empty);
    },
    [saveWeek],
  );

  const setWeekStatus = useCallback(
    async (id: string, s: Exclude<PlannerStatus, 'rascunho'>) => {
    await services.planner.setStatus(id, s);
    setWeeks((prev) =>
      prev.map((w) =>
        w.id === id
          ? { ...w, status: s, currentStep: s === 'ativo' ? 6 : w.currentStep, updatedAt: new Date().toISOString() }
          : w,
      ),
    );
    },
    [setWeeks],
  );

  const duplicateWeek = useCallback(
    async (id: string) => {
      const start = nextMonday(new Date());
      const newId = await services.planner.duplicate(id, weekTitle(start), start);
      setVersion((v) => v + 1);
      return newId;
    },
    [],
  );

  const removeWeek = useCallback(
    async (id: string) => {
      await services.planner.remove(id);
      setWeeks((prev) => prev.filter((w) => w.id !== id));
    },
    [setWeeks],
  );

  const addRecipeToWeek = useCallback(
    async (weekId: string, recipeId: string) => {
      const week = weeks.find((w) => w.id === weekId);
      if (!week) return 'somente-leitura' as const;
      const { result, week: next } = addRecipeRule(week, recipeId, rules);
      if (result === 'adicionada') await saveWeek(next);
      return result;
    },
    [weeks, rules, saveWeek],
  );

  const value = useMemo<PlannerValue>(
    () => ({
      status,
      rules,
      weeks,
      reload: () => setVersion((v) => v + 1),
      getWeek,
      createWeek,
      saveWeek,
      setWeekStatus,
      duplicateWeek,
      removeWeek,
      addRecipeToWeek,
    }),
    [status, rules, weeks, getWeek, createWeek, saveWeek, setWeekStatus, duplicateWeek, removeWeek, addRecipeToWeek],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlanner(): PlannerValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePlanner precisa estar dentro de PlannerProvider');
  return ctx;
}
