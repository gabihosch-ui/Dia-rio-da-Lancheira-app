import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { UserAvatar } from '@/components/community/user-avatar';

import { Field, FormMessage } from '@/components/ui/form';
import { AppText, Button, Row, Screen } from '@/components/ui/primitives';
import { LoadingState } from '@/components/ui/states';
import { useAsync } from '@/hooks/use-async';
import { initialsOf } from '@/lib/community';
import { confirmAction, notify } from '@/lib/notify';
import { pickPhotos } from '@/lib/photos';
import { services } from '@/services';
import { NAME_LIMITS, updateMyNames, validateNames } from '@/services/account';
import { useAuth } from '@/state/auth';
import { colors, spacing } from '@/theme/tokens';

export default function EditProfileScreen() {
  const { account, refreshAccount } = useAuth();
  if (!account)
    return (
      <Screen hasHeader>
        <LoadingState />
      </Screen>
    );
  return (
    <EditForm
      key={account.id}
      initialFull={account.fullName}
      initialPublic={account.publicName}
      userId={account.id}
      onSaved={refreshAccount}
    />
  );
}

function EditForm({
  initialFull,
  initialPublic,
  userId,
  onSaved,
}: {
  initialFull: string;
  initialPublic: string;
  userId: string;
  onSaved: () => Promise<void>;
}) {
  const [fullName, setFullName] = useState(initialFull);
  const [publicName, setPublicName] = useState(initialPublic);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const problem = validateNames(fullName, publicName);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateMyNames(userId, fullName, publicName);
      await onSaved();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen hasHeader footer={<Button label="Salvar" fullWidth loading={saving} onPress={save} />}>
      <Field label="Seu nome" value={fullName} onChangeText={setFullName} maxLength={NAME_LIMITS.fullMax} />
      <Field
        label="Nome público"
        hint="Aparece na comunidade."
        value={publicName}
        onChangeText={setPublicName}
        maxLength={NAME_LIMITS.publicMax}
      />
      <AvatarEditor initials={initialsOf(publicName || initialPublic)} />
      {error ? <FormMessage tone="error" text={error} /> : null}
    </Screen>
  );
}

/** Foto de perfil: escolhida na galeria, recortada quadrada, sem metadados. Vale na comunidade. */
function AvatarEditor({ initials }: { initials: string }) {
  const current = useAsync(() => services.community.getMyAvatarUrl(), []);
  const [busy, setBusy] = useState(false);
  const url = current.status === 'success' ? current.data : null;

  async function change() {
    setBusy(true);
    try {
      const [photo] = await pickPhotos(1);
      if (!photo) return;
      await services.community.setAvatar(photo);
      current.reload();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!(await confirmAction('Remover foto', 'Sua foto de perfil será apagada.', 'Remover', true))) return;
    setBusy(true);
    try {
      await services.community.setAvatar(null);
      current.reload();
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="caption" color={colors.textTitle} style={{ fontWeight: '700' }}>
        Foto de perfil
      </AppText>
      <Row gap={spacing.md}>
        <UserAvatar profile={{ avatarInitials: initials, avatarUrl: url }} size={72} />
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Button label={url ? 'Trocar foto' : 'Escolher foto'} icon="camera-outline" small variant="secondary" loading={busy} onPress={change} />
          {url ? <Button label="Remover foto" small variant="ghost" disabled={busy} onPress={remove} /> : null}
        </View>
      </Row>
      <AppText variant="small" color={colors.textSubtle}>
        Aparece na comunidade. Evite foto de crianças.
      </AppText>
    </View>
  );
}
