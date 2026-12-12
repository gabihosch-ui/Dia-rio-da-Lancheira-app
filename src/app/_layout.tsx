import { DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Opening } from '@/components/ui/opening';
import { Screen } from '@/components/ui/primitives';
import { ErrorState } from '@/components/ui/states';
import { isDemoBlocked } from '@/lib/demo-mode';
import { needsTermsAcceptance } from '@/lib/terms';
import { configurePushPresentation, enablePush, listenToTaps } from '@/lib/push';
import { AppConfigProvider } from '@/state/app-config';
import { AuthProvider, useAuth } from '@/state/auth';
import { DemoStoreProvider } from '@/state/demo-store';
import { LibraryProvider } from '@/state/library';
import { PlannerProvider } from '@/state/planner';
import { SubscriptionProvider } from '@/state/subscription';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

const BrandTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
    card: colors.surface,
    text: colors.textTitle,
    primary: colors.accent,
    border: colors.border,
  },
};

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider value={BrandTheme}>
        <AuthProvider>
          <AppConfigProvider>
            <DemoStoreProvider>
              <LibraryProvider>
                <SubscriptionProvider>
                  <PlannerProvider>
                    <StatusBar style="dark" />
                    <RootNavigator />
                    <OpeningOverlay />
                  </PlannerProvider>
                </SubscriptionProvider>
              </LibraryProvider>
            </DemoStoreProvider>
          </AppConfigProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Animação de abertura por cima do app, até ela terminar e a sessão estar carregada. */
function OpeningOverlay() {
  const { isLoading } = useAuth();
  const [finished, setFinished] = useState(false);
  const hideNativeSplash = useCallback(() => {
    SplashScreen.hideAsync();
  }, []);
  const finish = useCallback(() => setFinished(true), []);

  if (finished) return null;
  return <Opening appReady={!isLoading} onStart={hideNativeSplash} onFinish={finish} />;
}

function RootNavigator() {
  const { isConfigured, isLoading, session, account } = useAuth();
  const userId = isConfigured ? (session?.user.id ?? null) : null;

  // Avisos no celular: registra o aparelho só se a permissão já foi dada
  // (a pergunta aparece quando a pessoa toca em "Ligar avisos" em Notificações).
  useEffect(() => {
    if (!userId) return;
    let stop: (() => void) | undefined;
    configurePushPresentation()
      .then(() => enablePush(false))
      .catch(() => undefined);
    listenToTaps(
      (postId) => router.push(`/comunidade/${postId}`),
      () => router.push('/assinatura'),
    )
      .then((s) => (stop = s))
      .catch(() => undefined);
    return () => stop?.();
  }, [userId]);

  if (isLoading) return null;

  // Versão publicada sem as variáveis do Supabase: nunca abrir com dados fictícios.
  if (isDemoBlocked(isConfigured, __DEV__)) {
    return (
      <Screen>
        <ErrorState message="O aplicativo está indisponível no momento. Verifique se há uma atualização na loja." />
      </Screen>
    );
  }

  // Sem .env do Supabase, só em desenvolvimento, o app abre no modo demonstração (sem login).
  const signedIn = isConfigured ? !!session : true;
  // Termos/Política ainda não aceitos nesta versão: só a tela de aceite fica disponível.
  // (acceptedTermsVersion undefined = servidor sem a migração 10: não bloqueia.)
  const mustAcceptTerms =
    signedIn &&
    !!account &&
    account.acceptedTermsVersion !== undefined &&
    needsTermsAcceptance(account.acceptedTermsVersion);

  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.textTitle,
        headerTitleStyle: { fontWeight: '800' },
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Protected guard={signedIn && !mustAcceptTerms}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="receita/[id]" options={{ title: '' }} />
        <Stack.Screen name="planejador/[id]" options={{ title: 'Planejador' }} />
        <Stack.Screen name="comunidade/[id]" options={{ title: 'Publicação' }} />
        <Stack.Screen name="comunidade/nova" options={{ title: 'Nova publicação', presentation: 'modal' }} />
        <Stack.Screen name="comunidade/perfil/[id]" options={{ title: 'Perfil' }} />
        <Stack.Screen name="perfil/bloqueados" options={{ title: 'Pessoas bloqueadas' }} />
        <Stack.Screen name="assinatura" options={{ title: 'Meu plano e assinatura' }} />
        <Stack.Screen name="notificacoes" options={{ title: 'Notificações' }} />
        <Stack.Screen name="perfil/editar" options={{ title: 'Editar perfil' }} />
        <Stack.Screen name="perfil/excluir-conta" options={{ title: 'Excluir conta' }} />
      </Stack.Protected>

      <Stack.Protected guard={mustAcceptTerms}>
        <Stack.Screen name="aceitar-termos" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="entrar" options={{ headerShown: false }} />
        <Stack.Screen name="cadastro" options={{ title: 'Criar conta' }} />
        <Stack.Screen name="recuperar-senha" options={{ title: 'Recuperar senha' }} />
      </Stack.Protected>

      {/* Política, Termos e Regras: abertos com ou sem login. */}
      <Stack.Screen name="legal/[doc]" options={{ title: '' }} />

      {/* Retorno do login com Google no Android: só fecha e volta para a tela anterior. */}
      <Stack.Screen name="auth-retorno" options={{ headerShown: false, animation: 'none' }} />

      {/* Aberta pelo link do e-mail de recuperação, com ou sem sessão. */}
      <Stack.Screen name="redefinir-senha" options={{ title: 'Nova senha' }} />
    </Stack>
  );
}
