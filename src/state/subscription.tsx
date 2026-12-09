/**
 * Assinatura do Clube na sessão.
 *  - Modo real (.env do Supabase): o estado vem do servidor (tabela `assinaturas`);
 *    a compra é feita pela RevenueCat e, em seguida, o servidor é chamado para
 *    sincronizar. O acesso ao conteúdo continua decidido pela RLS.
 *  - Modo demonstração: usa o simulador da tela de assinatura (nada é cobrado).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { SubscriptionView } from '@/domain/models';
import {
  getMonthlyPackage,
  identifyPurchaser,
  purchase,
  purchaseSupport,
  restorePurchases,
  type PurchaseSupport,
} from '@/lib/purchases';
import { USING_REAL_RECIPES } from '@/services';
import { NO_SUBSCRIPTION, supabaseSubscription } from '@/services/supabase-subscription';
import { useAuth } from '@/state/auth';
import { useDemoStore } from '@/state/demo-store';
import { useLibrary } from '@/state/library';

export type BuyOutcome = 'active' | 'processing' | 'cancelled' | 'pending' | 'unavailable';
export type RestoreOutcome = 'active' | 'none' | 'processing';

interface SubscriptionValue {
  view: SubscriptionView;
  loading: boolean;
  error: string | null;
  /** true = dados simulados (sem Supabase). */
  isDemo: boolean;
  support: PurchaseSupport;
  /** Preço vindo da loja (ex.: "R$ 24,90"); null enquanto não carregou. */
  storePrice: string | null;
  reload: () => void;
  buy: () => Promise<BuyOutcome>;
  restore: () => Promise<RestoreOutcome>;
}

const Ctx = createContext<SubscriptionValue | null>(null);
const HAS_ACCESS = new Set<SubscriptionView['state']>(['ativa', 'em_recuperacao', 'cancelada_ate_fim']);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { subscription: demoView } = useDemoStore();
  const library = useLibrary();
  const userId = USING_REAL_RECIPES ? (session?.user.id ?? null) : null;
  // Resultado carregado do servidor e a qual conta/versão ele pertence.
  const [loaded, setLoaded] = useState<{ key: string; view: SubscriptionView; error: string | null } | null>(null);
  const [storePrice, setStorePrice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const support = purchaseSupport();

  // Liga as compras à conta do Supabase (o servidor sincroniza por esse id).
  useEffect(() => {
    if (!USING_REAL_RECIPES) return;
    identifyPurchaser(userId)
      .then(() => (userId ? getMonthlyPackage() : null))
      .then((pkg) => setStorePrice(pkg?.product.priceString ?? null))
      .catch(() => setStorePrice(null));
  }, [userId]);

  const loadKey = userId ? `${userId}:${version}` : null;
  useEffect(() => {
    if (!userId || !loadKey) return;
    let cancelled = false;
    supabaseSubscription.getMine(userId).then(
      (v) => {
        if (!cancelled) setLoaded({ key: loadKey, view: v, error: null });
      },
      (e: Error) => {
        if (!cancelled) setLoaded((prev) => ({ key: loadKey, view: prev?.view ?? NO_SUBSCRIPTION, error: e.message }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, loadKey]);

  const view = userId && loaded ? loaded.view : NO_SUBSCRIPTION;
  const loading = !!loadKey && loaded?.key !== loadKey;
  const error = loadKey && loaded?.key === loadKey ? loaded.error : null;
  const setView = useCallback(
    (v: SubscriptionView) => setLoaded({ key: loadKey ?? '', view: v, error: null }),
    [loadKey],
  );

  /** Pede ao servidor para sincronizar e relê o estado algumas vezes (a loja pode demorar). */
  const confirmWithServer = useCallback(async (): Promise<SubscriptionView> => {
    if (!userId) return NO_SUBSCRIPTION;
    let latest = NO_SUBSCRIPTION;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await wait(3000 * attempt);
      await supabaseSubscription.sync().catch(() => 'error');
      latest = await supabaseSubscription.getMine(userId).catch(() => latest);
      if (HAS_ACCESS.has(latest.state)) break;
    }
    setView(latest);
    library.refresh();
    return latest;
  }, [userId, library, setView]);

  const buy = useCallback(async (): Promise<BuyOutcome> => {
    if (support !== 'ok' || !userId) return 'unavailable';
    const pkg = await getMonthlyPackage();
    if (!pkg) return 'unavailable';
    const result = await purchase(pkg);
    if (result !== 'purchased') return result;
    const v = await confirmWithServer();
    return HAS_ACCESS.has(v.state) ? 'active' : 'processing';
  }, [support, userId, confirmWithServer]);

  const restore = useCallback(async (): Promise<RestoreOutcome> => {
    if (support !== 'ok' || !userId) return 'none';
    await restorePurchases();
    const v = await confirmWithServer();
    return HAS_ACCESS.has(v.state) ? 'active' : 'none';
  }, [support, userId, confirmWithServer]);

  const value = useMemo<SubscriptionValue>(
    () =>
      USING_REAL_RECIPES
        ? {
            view,
            loading,
            error,
            isDemo: false,
            support,
            storePrice,
            reload: () => setVersion((v) => v + 1),
            buy,
            restore,
          }
        : {
            view: demoView,
            loading: false,
            error: null,
            isDemo: true,
            support,
            storePrice: null,
            reload: () => undefined,
            buy: async () => 'unavailable',
            restore: async () => 'none',
          },
    [view, loading, error, support, storePrice, buy, restore, demoView],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSubscription(): SubscriptionValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSubscription precisa estar dentro de SubscriptionProvider');
  return ctx;
}
