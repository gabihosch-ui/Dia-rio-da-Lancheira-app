/**
 * Estado local do PROTÓTIPO (Fase 1). O Planejador saiu daqui (ver state/planner.tsx).
 * Tudo fica apenas em memória e some ao
 * fechar o app. Não representa segurança: o "estado da assinatura" aqui serve
 * só para visualizar as telas de assinante e não-assinante. No app real, o
 * direito de acesso virá do servidor e será verificado no backend/RLS.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { demoMe } from '@/data/demo/misc';
import type {
  PrivateProfile,
  SubscriptionView,
} from '@/domain/models';
import { demoRuntime } from '@/services/demo';

type DemoSubscription = SubscriptionView['state'];

const SUBSCRIPTION_VIEWS: Record<DemoSubscription, SubscriptionView> = {
  nenhuma: { state: 'nenhuma', platform: null, currentPeriodEnd: null },
  ativa: { state: 'ativa', platform: 'google', currentPeriodEnd: '2026-12-16' },
  em_recuperacao: { state: 'em_recuperacao', platform: 'apple', currentPeriodEnd: '2026-11-20' },
  cancelada_ate_fim: { state: 'cancelada_ate_fim', platform: 'apple', currentPeriodEnd: '2026-11-30' },
  expirada: { state: 'expirada', platform: 'google', currentPeriodEnd: '2026-11-01' },
};

interface DemoStore {
  me: PrivateProfile;
  subscription: SubscriptionView;
  /** Apenas para a interface do protótipo. NÃO é verificação de acesso. */
  demoHasClubAccess: boolean;
  setDemoSubscription: (s: DemoSubscription) => void;

  simulateErrors: boolean;
  setSimulateErrors: (v: boolean) => void;
}

const Ctx = createContext<DemoStore | null>(null);

export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [subState, setSubState] = useState<DemoSubscription>('nenhuma');
  const [simulateErrors, setSimErr] = useState(false);

  const setSimulateErrors = useCallback((v: boolean) => {
    demoRuntime.simulateErrors = v;
    setSimErr(v);
  }, []);

  const subscription = SUBSCRIPTION_VIEWS[subState];
  const demoHasClubAccess = subState === 'ativa' || subState === 'em_recuperacao' || subState === 'cancelada_ate_fim';

  const value = useMemo<DemoStore>(
    () => ({
      me: demoMe,
      subscription,
      demoHasClubAccess,
      setDemoSubscription: setSubState,
      simulateErrors,
      setSimulateErrors,
    }),
    [
      subscription,
      demoHasClubAccess,
      simulateErrors,
      setSimulateErrors,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDemoStore(): DemoStore {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDemoStore precisa estar dentro de DemoStoreProvider');
  return ctx;
}
