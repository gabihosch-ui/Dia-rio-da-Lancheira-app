import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { DEFAULT_APP_CONFIG, parseAppConfig, type AppConfig } from '@/lib/app-config';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/state/auth';

const Ctx = createContext<AppConfig>(DEFAULT_APP_CONFIG);

/**
 * Carrega as configurações públicas definidas no painel. No modo demonstração
 * (sem .env) ou em caso de falha de rede, o app segue com os valores padrão.
 */
export function AppConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    getSupabase()
      .from('configuracoes_app')
      .select('chave, valor')
      .then(({ data, error }) => {
        if (!cancelled && !error) setConfig(parseAppConfig(data));
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return <Ctx.Provider value={config}>{children}</Ctx.Provider>;
}

export function useAppConfig(): AppConfig {
  return useContext(Ctx);
}
