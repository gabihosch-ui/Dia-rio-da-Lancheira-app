import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { LegalLink } from '@/components/legal/legal-link';
import { CheckboxField, FormMessage } from '@/components/ui/form';
import { AppText, Button, Card, Screen } from '@/components/ui/primitives';
import { TERMS_VERSION } from '@/content/legal-texts';
import { recordTermsAcceptance } from '@/services/account';
import { useAuth } from '@/state/auth';
import { colors, spacing } from '@/theme/tokens';

/**
 * Aparece quando a pessoa ainda não aceitou a versão atual dos Termos e da Política:
 * primeiro acesso com Google/Apple, contas antigas e sempre que os textos mudarem.
 * Quem acabou de aceitar no cadastro (e confirmou o e-mail) não precisa responder de novo.
 */
export default function AcceptTermsScreen() {
  const { session, account, refreshAccount, signOut } = useAuth();
  const acceptedAtSignUp = session?.user.user_metadata?.termos_versao === TERMS_VERSION;
  const isUpdate = !!account?.acceptedTermsAt;
  const [isAdult, setIsAdult] = useState(false);
  const [accepts, setAccepts] = useState(false);
  const [loading, setLoading] = useState(acceptedAtSignUp);
  const [error, setError] = useState<string | null>(null);
  const autoTried = useRef(false);

  async function save() {
    setLoading(true);
    setError(null);
    try {
      await recordTermsAcceptance();
      await refreshAccount();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar. Tente novamente.');
      setLoading(false);
    }
  }

  // Aceite já dado na tela de cadastro: só grava no servidor.
  useEffect(() => {
    if (!acceptedAtSignUp || autoTried.current) return;
    autoTried.current = true;
    void save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acceptedAtSignUp]);

  if (acceptedAtSignUp && loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  function submit() {
    if (!isAdult) return setError('O Diário da Lancheira é destinado a pessoas com 18 anos ou mais.');
    if (!accepts) return setError('Para continuar, é preciso aceitar os Termos de uso e a Política de privacidade.');
    void save();
  }

  return (
    <Screen
      footer={
        <View style={{ gap: spacing.sm }}>
          <Button label="Continuar" fullWidth loading={loading} onPress={submit} />
          <Button label="Sair" variant="ghost" fullWidth onPress={() => void signOut()} />
        </View>
      }>
      <Card style={{ gap: spacing.md }}>
        <AppText variant="title">{isUpdate ? 'Atualizamos nossos termos' : 'Antes de começar'}</AppText>
        <AppText color={colors.textMuted}>
          {isUpdate
            ? 'Os Termos de uso e a Política de privacidade mudaram. Leia e confirme para continuar usando o app.'
            : 'Confirme sua idade e leia como cuidamos dos seus dados.'}
        </AppText>
        <AppText color={colors.textMuted}>
          Em resumo: usamos seus dados só para o app funcionar, não vendemos dados, não usamos publicidade e você pode
          baixar uma cópia ou excluir tudo quando quiser, em Perfil.
        </AppText>
      </Card>

      <View style={{ gap: spacing.sm }}>
        <CheckboxField checked={isAdult} onChange={setIsAdult} label="Tenho 18 anos ou mais">
          <AppText>Tenho 18 anos ou mais.</AppText>
        </CheckboxField>
        <CheckboxField
          checked={accepts}
          onChange={setAccepts}
          label="Li e aceito os Termos de uso, as Regras da comunidade e a Política de privacidade">
          <AppText>
            Li e aceito os <LegalLink doc="termos">Termos de uso</LegalLink>, as{' '}
            <LegalLink doc="regras">Regras da comunidade</LegalLink> e a{' '}
            <LegalLink doc="privacidade">Política de privacidade</LegalLink>.
          </AppText>
        </CheckboxField>
      </View>

      {error ? <FormMessage tone="error" text={error} /> : null}
    </Screen>
  );
}
