import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SocialSignIn, SocialSignInTerms } from '@/components/auth/social-sign-in';
import { Logo } from '@/components/ui/brand';
import { Field, FormMessage } from '@/components/ui/form';
import { AppText, Button, Row } from '@/components/ui/primitives';
import { isValidEmail } from '@/lib/auth-errors';
import { useAuth } from '@/state/auth';
import { colors, layout, palette, radius, shadow, spacing } from '@/theme/tokens';

export default function SignInScreen() {
  const { signIn, accountPending } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!isValidEmail(email) || !password) {
      setError('Informe seu e-mail e sua senha.');
      return;
    }
    setLoading(true);
    setError(null);
    const r = await signIn(email, password);
    setLoading(false);
    // Em caso de sucesso, a navegação muda sozinha (rotas protegidas).
    if (!r.ok) setError(r.message);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Topo amarelo claro com a logo e a saudação. */}
        <View style={[styles.hero, { paddingTop: insets.top + spacing.xxxl + spacing.lg }]}>
          <Logo width={220} />
          <View style={{ gap: spacing.xs, alignItems: 'center' }}>
            <AppText variant="title" align="center">
              Que bom ter você aqui!
            </AppText>
            <AppText variant="caption" color={colors.textMuted} align="center">
              Receitas, planejamento, comunidade.
            </AppText>
          </View>
        </View>

        <View style={styles.body}>
          {/* Cartão branco: Apple/Google primeiro, depois e-mail e senha. */}
          <View style={[styles.card, shadow.card]}>
            <SocialSignIn />
            <Field
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              placeholder="seu@email.com"
            />
            <View style={{ gap: spacing.xs }}>
              <Field
                label="Senha"
                value={password}
                onChangeText={setPassword}
                secure
                autoComplete="current-password"
                textContentType="password"
                onSubmitEditing={submit}
                returnKeyType="go"
              />
              <Link href="/recuperar-senha" style={{ alignSelf: 'flex-end', paddingVertical: spacing.sm }}>
                <AppText variant="caption" color={colors.accent} style={{ fontWeight: '700' }}>
                  Esqueci minha senha
                </AppText>
              </Link>
            </View>
            {error ? <FormMessage tone="error" text={error} /> : null}
            <Button label="Entrar" variant="dark" fullWidth loading={loading || accountPending} onPress={submit} />
          </View>

          <Row gap={spacing.xs} style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <AppText color={colors.textMuted}>Ainda não tem conta?</AppText>
            <Link href="/cadastro" style={{ paddingVertical: spacing.sm }}>
              <AppText variant="bodyStrong" color={colors.accent} style={styles.createLink}>
                Criar conta
              </AppText>
            </Link>
          </Row>

          <SocialSignInTerms />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: 'center', paddingBottom: spacing.xxl },
  hero: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxxl,
    backgroundColor: colors.primarySoft,
    borderBottomLeftRadius: radius.xl + spacing.md,
    borderBottomRightRadius: radius.xl + spacing.md,
  },
  body: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    marginTop: -spacing.xl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  createLink: {
    borderBottomWidth: 3,
    borderBottomColor: palette.pink,
  },
});
