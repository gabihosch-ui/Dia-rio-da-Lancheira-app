import * as Linking from 'expo-linking';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, Share, Switch, View } from 'react-native';

import {
  AppText,
  Badge,
  Card,
  Divider,
  Icon,
  Row,
  Screen,
  Section,
  type IconName,
} from '@/components/ui/primitives';
import { UserAvatar } from '@/components/community/user-avatar';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useAsync } from '@/hooks/use-async';
import { useMe } from '@/hooks/use-me';
import { formatDate } from '@/lib/format';
import { confirmAction, notify } from '@/lib/notify';
import { SUBSCRIPTION_LABEL } from '@/lib/subscription';
import { services } from '@/services';
import { exportMyData } from '@/services/account';
import { useAppConfig } from '@/state/app-config';
import { useAuth } from '@/state/auth';
import { useDemoStore } from '@/state/demo-store';
import { usePlanner } from '@/state/planner';
import { useLibrary } from '@/state/library';
import { useSubscription } from '@/state/subscription';
import { colors, layout, spacing } from '@/theme/tokens';

/** Versão definida no app.json. */
const APP_VERSION = Constants.expoConfig?.version;

function openLegal(doc: 'termos' | 'privacidade' | 'regras', url: string | null) {
  if (url) void Linking.openURL(url);
  else router.push({ pathname: '/legal/[doc]', params: { doc } });
}

export default function ProfileScreen() {
  const { simulateErrors, setSimulateErrors } = useDemoStore();
  const { view: subscription } = useSubscription();
  const { weeks } = usePlanner();
  const { favorites } = useLibrary();
  const { account, accountError, refreshAccount, signOut, isConfigured } = useAuth();
  const me = useMe();
  const config = useAppConfig();
  const myId = isConfigured ? (account?.id ?? null) : 'u-demo';
  const publicProfile = useAsync(
    () => (myId ? services.community.getProfile(myId) : Promise.resolve(null)),
    [myId, account?.publicName],
  );
  const myPublic = publicProfile.status === 'success' ? publicProfile.data : null;
  const sub = SUBSCRIPTION_LABEL[subscription.state];

  const [exporting, setExporting] = useState(false);

  /** LGPD, art. 18: cópia dos dados, montada no servidor só com os dados da própria pessoa. */
  async function handleExport() {
    if (!account) {
      notify('Modo demonstração', 'Configure o Supabase no arquivo .env para usar login.');
      return;
    }
    if (exporting) return;
    setExporting(true);
    try {
      const json = JSON.stringify(await exportMyData(), null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'meus-dados-diario-da-lancheira.json';
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ title: 'Meus dados no Diário da Lancheira', message: json });
      }
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setExporting(false);
    }
  }

  async function handleSignOut() {
    if (await confirmAction('Sair da conta', 'Você precisará entrar de novo com e-mail e senha.', 'Sair')) {
      await signOut();
    }
  }

  if (!me) {
    return (
      <Screen>
        <AppText variant="display">Perfil</AppText>
        {accountError ? <ErrorState message={accountError} onRetry={refreshAccount} /> : <LoadingState />}
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="display">Perfil</AppText>

      <Card style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl }}>
        <UserAvatar profile={{ avatarInitials: me.initials, avatarUrl: myPublic?.avatarUrl }} size={80} />
        <AppText variant="title">{me.fullName}</AppText>
        <AppText color={colors.textMuted}>Nome público: {me.publicName}</AppText>
        <Row gap={6}>
          <Icon name="lock-closed-outline" size={14} color={colors.textSubtle} />
          <AppText variant="caption" color={colors.textSubtle}>
            {me.email} · visível só para você
          </AppText>
        </Row>
        <AppText variant="small" color={colors.textSubtle}>
          Membro desde {formatDate(me.createdAt)}
        </AppText>
        {account?.roles.length ? <Badge label={`Equipe: ${account.roles.join(', ')}`} tone="info" /> : null}
        {me.isDemo ? <Badge label="Modo demonstração (sem login)" tone="neutral" /> : null}
      </Card>

      <Card onPress={() => router.push('/assinatura')} accessibilityLabel="Meu plano e assinatura">
        <Row gap={spacing.md}>
          <Icon name="star" size={26} color={colors.primary} />
          <View style={{ flex: 1, gap: 4 }}>
            <AppText variant="bodyStrong" color={colors.textTitle}>
              Meu plano e assinatura
            </AppText>
            <Badge label={sub.label} tone={sub.tone} />
          </View>
          <Icon name="chevron-forward" color={colors.textSubtle} />
        </Row>
      </Card>

      <Row gap={spacing.sm} style={{ alignItems: 'stretch' }}>
        <Stat
          label="Favoritas"
          value={favorites.size}
          onPress={() => router.push({ pathname: '/receitas', params: { favoritas: '1' } })}
        />
        {config.features.planner ? (
          <Stat label="Planejamentos" value={weeks.length} onPress={() => router.push('/planejador')} />
        ) : null}
        {config.features.community ? (
          <Stat
            label="Publicações"
            value={myPublic?.postCount ?? 0}
            onPress={() => (myId ? router.push(`/comunidade/perfil/${myId}`) : router.push('/comunidade'))}
          />
        ) : null}
      </Row>

      <Section title="Conta">
        <Card style={{ padding: 0, gap: 0 }}>
          <MenuItem
            icon="create-outline"
            label="Editar perfil"
            onPress={() =>
              isConfigured
                ? router.push('/perfil/editar')
                : notify('Modo demonstração', 'Configure o Supabase no arquivo .env para usar login.')
            }
          />
          <Divider />
          <MenuItem
            icon="notifications-outline"
            label="Notificações"
            onPress={() => router.push('/notificacoes')}
          />
          <Divider />
          <MenuItem
            icon="shield-checkmark-outline"
            label="Privacidade"
            onPress={() =>
              notify(
                'Sua privacidade',
                'Na comunidade aparecem só o seu nome público, a foto de perfil e as suas publicações. Seu e-mail e nome completo ficam visíveis só para você.',
              )
            }
          />
          <Divider />
          <MenuItem
            icon="download-outline"
            label={exporting ? 'Preparando seus dados…' : 'Baixar meus dados'}
            onPress={() => void handleExport()}
          />
          <Divider />
          <MenuItem
            icon="hand-left-outline"
            label="Denúncias e bloqueios"
            onPress={() => router.push('/perfil/bloqueados')}
          />
          <Divider />
          <MenuItem
            icon="trash-outline"
            label="Excluir minha conta"
            danger
            onPress={() =>
              account
                ? router.push('/perfil/excluir-conta')
                : notify('Modo demonstração', 'Configure o Supabase no arquivo .env para usar login.')
            }
          />
          <Divider />
          <MenuItem
            icon="log-out-outline"
            label="Sair"
            onPress={() =>
              isConfigured
                ? handleSignOut()
                : notify('Modo demonstração', 'Configure o Supabase no arquivo .env para usar login.')
            }
          />
        </Card>
      </Section>

      <Section title="Ajuda e informações">
        <Card style={{ padding: 0, gap: 0 }}>
          {[
            config.contact.supportEmail
              ? {
                  icon: 'mail-outline' as const,
                  label: 'Fale com a gente',
                  open: () => void Linking.openURL(`mailto:${config.contact.supportEmail}`),
                }
              : null,
            config.contact.instagramUrl
              ? {
                  icon: 'logo-instagram' as const,
                  label: 'Instagram',
                  open: () => void Linking.openURL(config.contact.instagramUrl as string),
                }
              : null,
            // Documentos: o link publicado (painel › Configurações) tem preferência; sem ele, o texto do app.
            {
              icon: 'document-text-outline' as const,
              label: 'Termos de uso',
              open: () => openLegal('termos', config.legal.termsUrl),
            },
            {
              icon: 'people-outline' as const,
              label: 'Regras da comunidade',
              open: () => openLegal('regras', null),
            },
            {
              icon: 'lock-closed-outline' as const,
              label: 'Política de privacidade',
              open: () => openLegal('privacidade', config.legal.privacyUrl),
            },
          ]
            .filter((x) => x !== null)
            .map((item, i) => (
              <View key={item.label}>
                {i > 0 ? <Divider /> : null}
                <MenuItem icon={item.icon} label={item.label} onPress={item.open} />
              </View>
            ))}
        </Card>
      </Section>

      {me.isDemo ? (
        <Section title="Ferramentas de demonstração">
          <Card tone="warning" style={{ gap: spacing.md }}>
            <AppText variant="caption" color={colors.textMuted}>
              Só existem no modo demonstração, para avaliar as telas. Não fazem parte do app final.
            </AppText>
            <Row style={{ justifyContent: 'space-between' }}>
              <AppText style={{ flex: 1 }}>Simular erro ao carregar dados</AppText>
              <Switch
                value={simulateErrors}
                onValueChange={setSimulateErrors}
                accessibilityLabel="Simular erro ao carregar dados"
                trackColor={{ true: colors.secondary, false: colors.borderStrong }}
              />
            </Row>
            <AppText variant="small" color={colors.textMuted}>
              Para simular assinante ou não-assinante, use os botões na tela “Meu plano e assinatura”.
            </AppText>
          </Card>
        </Section>
      ) : null}

      <AppText variant="small" color={colors.textSubtle} align="center">
        Diário da Lancheira{APP_VERSION ? ` · versão ${APP_VERSION}` : ''}
      </AppText>
    </Screen>
  );
}

function Stat({ label, value, onPress }: { label: string; value: number; onPress: () => void }) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${label}: ${value}`}
      style={{ flex: 1, alignItems: 'center', padding: spacing.md }}>
      <AppText variant="title" color={colors.accent}>
        {value}
      </AppText>
      <AppText variant="small" color={colors.textMuted}>
        {label}
      </AppText>
    </Card>
  );
}

function MenuItem({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const color = danger ? colors.danger : colors.textTitle;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: layout.minTouchTarget + 8,
        paddingHorizontal: spacing.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        opacity: pressed ? 0.6 : 1,
      })}>
      <Icon name={icon} color={color} />
      <AppText style={{ flex: 1 }} color={color}>
        {label}
      </AppText>
      <Icon name="chevron-forward" size={18} color={colors.textSubtle} />
    </Pressable>
  );
}
