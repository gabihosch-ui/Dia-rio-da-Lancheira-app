/**
 * Endereço de retorno do login com Google (diariodalancheira://auth-retorno).
 * No iPhone o retorno é capturado pela própria janela de login e esta tela nem abre.
 * No Android o sistema também entrega o endereço ao app: a sessão é tratada em
 * services/social-login.ts, então aqui só voltamos para onde a pessoa estava.
 *
 * O Expo Router também pode cair aqui quando a tela aberta deixa de ser permitida.
 * Por isso, sem tela anterior, vamos direto para a primeira tela liberada (entryRoute).
 */
import { router } from 'expo-router';
import { useEffect } from 'react';

import { LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/primitives';
import { entryRoute } from '@/lib/entry-route';
import { useAuth } from '@/state/auth';

export default function AuthReturnScreen() {
  const { isConfigured, session, accountPending, mustAcceptTerms } = useAuth();
  const target = entryRoute({ signedIn: !isConfigured || !!session, accountPending, mustAcceptTerms });

  useEffect(() => {
    if (router.canGoBack()) router.back();
    else if (target) router.replace(target);
  }, [target]);

  return (
    <Screen>
      <LoadingState label="Entrando…" />
    </Screen>
  );
}
