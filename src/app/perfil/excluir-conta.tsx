import { useState } from 'react';
import { Platform, View } from 'react-native';

import { CheckboxField, Field, FormMessage } from '@/components/ui/form';
import { AppText, Button, Card, Icon, Row, Screen } from '@/components/ui/primitives';
import { notify } from '@/lib/notify';
import { accountProviders, type SocialProvider } from '@/lib/social-auth';
import { deleteMyAccount, invokeAccountDeletion } from '@/services/account';
import { reauthenticateWithProvider } from '@/services/social-login';
import { useAuth } from '@/state/auth';
import { colors, spacing } from '@/theme/tokens';

export default function DeleteAccountScreen() {
  const { account, session } = useAuth();
  // Quem entrou só com Google ou Apple não tem senha: confirma pelo próprio provedor.
  // Conta ligada à Apple, no iPhone, confirma sempre com a Apple: assim o servidor consegue
  // revogar o "Entrar com a Apple" (exigência da App Store), mesmo que a conta também tenha senha.
  const providers = accountProviders(session?.user.app_metadata);
  const socialOnly: SocialProvider | null =
    providers.includes('apple') && Platform.OS === 'ios'
      ? 'apple'
      : providers.includes('email')
        ? null
        : providers.includes('google')
          ? 'google'
          : null;
  const [password, setPassword] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!account) return;
    if (socialOnly) {
      setLoading(true);
      setError(null);
      const re = await reauthenticateWithProvider(socialOnly, account.id);
      const r = re.ok ? await invokeAccountDeletion(re.appleAuthorizationCode) : re;
      setLoading(false);
      if (!r.ok) {
        if (!('cancelled' in r && r.cancelled)) setError(r.message);
        return;
      }
      notify('Conta excluída', 'Sua conta e seus dados foram excluídos.');
      return;
    }
    if (!password) {
      setError('Digite sua senha para confirmar.');
      return;
    }
    setLoading(true);
    setError(null);
    const r = await deleteMyAccount(account.email, password);
    setLoading(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    // A sessão foi encerrada: o app volta sozinho para a tela de entrada.
    notify('Conta excluída', 'Sua conta e seus dados foram excluídos.');
  }

  return (
    <Screen
      hasHeader
      footer={
        <Button
          label={
            socialOnly
              ? `Confirmar com ${socialOnly === 'google' ? 'Google' : 'Apple'} e excluir`
              : 'Excluir minha conta'
          }
          variant="danger"
          icon="trash-outline"
          fullWidth
          loading={loading}
          disabled={!understood || (!socialOnly && !password)}
          onPress={submit}
        />
      }>
      <Card tone="danger" style={{ gap: spacing.md }}>
        <Row gap={spacing.sm}>
          <Icon name="warning" color={colors.danger} />
          <AppText variant="subtitle" color={colors.danger}>
            Esta ação é definitiva
          </AppText>
        </Row>
        <View style={{ gap: spacing.xs }}>
          <AppText>Ao excluir sua conta, apagamos imediatamente:</AppText>
          <AppText>• seu perfil (nome, nome público, e-mail de acesso e foto);</AppText>
          <AppText>• favoritos, cardápios do Planejador, preferências e notificações;</AppText>
          <AppText>• publicações, comentários, curtidas e fotos da comunidade.</AppText>
        </View>
        <AppText variant="caption" color={colors.textMuted}>
          Quer guardar uma cópia antes? Use Perfil › Baixar meus dados. Comprovantes de pagamento e registros de
          segurança, sem ligação com você, ficam guardados pelo prazo da lei (veja a Política de privacidade).
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          Não é possível desfazer. Se você tiver uma assinatura, cancele-a também na App Store ou no Google Play: a
          exclusão da conta não cancela cobranças da loja.
        </AppText>
      </Card>

      {socialOnly ? (
        <AppText color={colors.textMuted}>
          Por segurança, vamos pedir que você entre de novo com {socialOnly === 'google' ? 'o Google' : 'a Apple'} antes
          de excluir.
        </AppText>
      ) : (
        <Field
          label="Sua senha"
          hint="Por segurança, confirme sua senha."
          value={password}
          onChangeText={setPassword}
          secure
          autoComplete="current-password"
          textContentType="password"
        />
      )}

      <CheckboxField checked={understood} onChange={setUnderstood} label="Entendo que a exclusão é definitiva">
        <AppText>Entendo que a exclusão é definitiva e não pode ser desfeita.</AppText>
      </CheckboxField>

      {error ? <FormMessage tone="error" text={error} /> : null}
    </Screen>
  );
}
