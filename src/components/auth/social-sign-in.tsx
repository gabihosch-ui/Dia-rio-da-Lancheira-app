/**
 * Botões "Continuar com Apple" e "Continuar com Google" da tela de entrada.
 * Só aparecem quando o provedor está ligado no Supabase (e, no caso da Apple, no iPhone).
 * Ficam no topo do cartão de login, seguidos do divisor "ou entre com seu e-mail".
 * O aviso legal fica separado (SocialSignInTerms), no rodapé da tela.
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import { useState } from 'react';
import { View } from 'react-native';

import { LegalLink } from '@/components/legal/legal-link';
import { FormMessage } from '@/components/ui/form';
import { AppText, Button, Row } from '@/components/ui/primitives';
import type { SocialProvider } from '@/lib/social-auth';
import { useAuth } from '@/state/auth';
import { colors, layout, spacing } from '@/theme/tokens';

export function SocialSignIn() {
  const { socialProviders, signInWithSocial } = useAuth();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!socialProviders.google && !socialProviders.apple) return null;

  async function start(provider: SocialProvider) {
    if (busy) return;
    setBusy(provider);
    setError(null);
    const r = await signInWithSocial(provider);
    setBusy(null);
    // Em caso de sucesso, a navegação muda sozinha (rotas protegidas).
    if (!r.ok && !r.cancelled) setError(r.message);
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {socialProviders.apple ? (
        // Botão oficial da Apple (exigência das regras da App Store).
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={layout.minTouchTarget / 2}
          style={{ height: layout.minTouchTarget, opacity: busy ? 0.45 : 1 }}
          onPress={() => start('apple')}
        />
      ) : null}

      {socialProviders.google ? (
        <Button
          label="Continuar com Google"
          variant="outline"
          icon="logo-google"
          fullWidth
          loading={busy === 'google'}
          disabled={busy !== null}
          onPress={() => start('google')}
        />
      ) : null}

      {error ? <FormMessage tone="error" text={error} /> : null}

      <Row gap={spacing.sm} style={{ alignItems: 'center', marginTop: spacing.sm }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <AppText variant="caption" color={colors.textMuted}>
          ou entre com seu e-mail
        </AppText>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </Row>
    </View>
  );
}

/** Aviso legal do login com Google/Apple, exibido uma vez no rodapé da tela de entrada. */
export function SocialSignInTerms() {
  const { socialProviders } = useAuth();
  if (!socialProviders.google && !socialProviders.apple) return null;
  return (
    <AppText variant="small" color={colors.textSubtle} align="center">
      Ao continuar com Google ou Apple, você vai confirmar que tem 18 anos ou mais e aceitar os{' '}
      <LegalLink doc="termos">Termos de uso</LegalLink> e a <LegalLink doc="privacidade">Política de privacidade</LegalLink>.
    </AppText>
  );
}
