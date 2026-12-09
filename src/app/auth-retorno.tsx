/**
 * Endereço de retorno do login com Google (diariodalancheira://auth-retorno).
 * No iPhone o retorno é capturado pela própria janela de login e esta tela nem abre.
 * No Android o sistema também entrega o endereço ao app: a sessão é tratada em
 * services/social-login.ts, então aqui só voltamos para onde a pessoa estava.
 */
import { router } from 'expo-router';
import { useEffect } from 'react';

import { LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/primitives';

export default function AuthReturnScreen() {
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);

  return (
    <Screen>
      <LoadingState label="Entrando…" />
    </Screen>
  );
}
