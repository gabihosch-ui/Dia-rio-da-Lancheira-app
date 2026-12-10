/**
 * Botões "Continuar com Google" e "Continuar com Apple" da tela de entrada.
 * Só aparecem quando o provedor está ligado no Supabase (e, no caso da Apple, no iPhone).
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import { useState } from 'react';
import { View } from 'react-native';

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
    <View style={{ gap: spacing.md }}>
      <Row gap={spacing.sm} style={{ alignItems: 'center' }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <AppText variant="caption" color={colors.textMuted}>
          ou
        </AppText>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </Row>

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

      <AppText variant="small" color={colors.textMuted} align="center">
        Ao continuar com Google ou Apple, você confirma que tem 18 anos ou mais e aceita os Termos de uso e a Política
        de privacidade.
      </AppText>
    </View>
  );
}
