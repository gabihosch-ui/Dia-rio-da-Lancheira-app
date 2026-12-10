import { Image } from 'expo-image';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { POST_KIND_META } from '@/components/community/post-card';
import { LegalLink } from '@/components/legal/legal-link';
import { FormMessage } from '@/components/ui/form';
import { AppText, Button, Card, Chip, Icon, Row, Screen } from '@/components/ui/primitives';
import { LoadingState } from '@/components/ui/states';
import type { PostKind } from '@/domain/models';
import { useCommunityStatus } from '@/hooks/use-community-status';
import { COMMUNITY_LIMITS, POST_KINDS, validatePostText } from '@/lib/community';
import { notify } from '@/lib/notify';
import { pickPhotos } from '@/lib/photos';
import { services, type PreparedPhoto } from '@/services';
import { colors, radius, spacing } from '@/theme/tokens';

export default function NewPostScreen() {
  const { editar } = useLocalSearchParams<{ editar?: string }>();
  const navigation = useNavigation();
  const status = useCommunityStatus();
  const [kind, setKind] = useState<PostKind>('relato');
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(!!editar);

  useEffect(() => {
    if (!editar) return;
    navigation.setOptions({ title: 'Editar publicação' });
    services.community
      .getPost(editar)
      .then((p) => {
        if (p?.isMine) {
          setKind(p.kind);
          setText(p.text);
        } else {
          setError('Não foi possível abrir esta publicação para edição.');
        }
      })
      .catch(() => setError('Não foi possível abrir esta publicação para edição.'))
      .finally(() => setLoadingEdit(false));
  }, [editar, navigation]);

  async function addPhotos() {
    setPicking(true);
    try {
      const picked = await pickPhotos(COMMUNITY_LIMITS.photosMax - photos.length);
      setPhotos((prev) => [...prev, ...picked].slice(0, COMMUNITY_LIMITS.photosMax));
    } catch {
      notify('Não foi possível', 'Não conseguimos abrir esta foto. Tente outra.');
    } finally {
      setPicking(false);
    }
  }

  async function publish() {
    const problem = validatePostText(text, editar ? 1 : COMMUNITY_LIMITS.postMin);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    try {
      if (editar) {
        setSending('Salvando…');
        await services.community.editPost(editar, text.trim());
        router.back();
        return;
      }
      setSending(photos.length ? `Enviando fotos (0 de ${photos.length})…` : 'Publicando…');
      await services.community.createPost({ kind, text: text.trim(), photos }, (n) =>
        setSending(n < photos.length ? `Enviando fotos (${n} de ${photos.length})…` : 'Publicando…'),
      );
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível publicar.');
    } finally {
      setSending(null);
    }
  }

  if (loadingEdit) {
    return (
      <Screen hasHeader>
        <LoadingState />
      </Screen>
    );
  }

  const blocked = status.loaded && !status.canParticipate;

  return (
    <Screen
      hasHeader
      footer={
        <Button
          label={sending ?? (editar ? 'Salvar' : 'Publicar')}
          icon={editar ? 'checkmark' : 'send'}
          fullWidth
          loading={!!sending}
          disabled={blocked || text.trim().length === 0}
          onPress={publish}
        />
      }>
      {blocked ? (
        <FormMessage
          tone="error"
          text={
            status.suspendedUntil
              ? 'Sua participação na comunidade está pausada pela moderação.'
              : 'Publicar na comunidade é um benefício do Clube.'
          }
        />
      ) : null}

      {!editar ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="subtitle">Tipo de publicação</AppText>
          <Row gap={spacing.sm} wrap>
            {POST_KINDS.map((k) => (
              <Chip key={k} label={POST_KIND_META[k].label} selected={kind === k} onPress={() => setKind(k)} />
            ))}
          </Row>
        </View>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <AppText variant="subtitle">Texto</AppText>
        <TextInput
          value={text}
          onChangeText={(t) => setText(t.slice(0, COMMUNITY_LIMITS.postMax))}
          multiline
          placeholder={kind === 'pergunta' ? 'Escreva sua dúvida…' : 'Conte como foi…'}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel="Texto da publicação"
          style={{
            minHeight: 160,
            backgroundColor: colors.surface,
            borderRadius: radius.md,
            borderWidth: 1.5,
            borderColor: colors.border,
            padding: spacing.md,
            fontSize: 16,
            color: colors.text,
            textAlignVertical: 'top',
          }}
        />
        <AppText variant="small" color={colors.textSubtle} align="right">
          {text.length}/{COMMUNITY_LIMITS.postMax}
        </AppText>
      </View>

      {!editar ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="subtitle">Fotos (até {COMMUNITY_LIMITS.photosMax})</AppText>
          <Row gap={spacing.sm}>
            {[0, 1, 2].map((i) => {
              const p = photos[i];
              return (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    aspectRatio: 1,
                    borderRadius: radius.md,
                    borderWidth: p ? 0 : 1.5,
                    borderStyle: 'dashed',
                    borderColor: colors.borderStrong,
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}>
                  {p ? (
                    <>
                      <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                      <Pressable
                        onPress={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                        accessibilityRole="button"
                        accessibilityLabel={`Remover foto ${i + 1}`}
                        hitSlop={8}
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          backgroundColor: colors.surface,
                          borderRadius: 999,
                          padding: 2,
                        }}>
                        <Icon name="close" size={18} />
                      </Pressable>
                    </>
                  ) : (
                    <Icon name="image-outline" color={colors.textSubtle} />
                  )}
                </View>
              );
            })}
          </Row>
          <Button
            label={picking ? 'Preparando fotos…' : 'Adicionar fotos'}
            icon="camera-outline"
            variant="secondary"
            small
            loading={picking}
            disabled={photos.length >= COMMUNITY_LIMITS.photosMax || blocked}
            onPress={addPhotos}
          />
          <AppText variant="small" color={colors.textSubtle}>
            As fotos são reduzidas e a localização e outros dados escondidos da foto são apagados antes do envio.
          </AppText>
        </View>
      ) : null}

      {error ? <FormMessage tone="error" text={error} /> : null}

      <Card tone="warning" style={{ gap: spacing.xs }}>
        <Row gap={spacing.sm} style={{ alignItems: 'center' }}>
          <Icon name="shield-checkmark-outline" size={18} color={colors.textTitle} />
          <AppText variant="bodyStrong">Antes de publicar</AppText>
        </Row>
        <AppText variant="caption" color={colors.textMuted}>
          Mostre só a lancheira: nada de rosto de crianças, nome, escola ou uniforme. Sem ofensas, dados pessoais ou
          propaganda. Conteúdo fora das <LegalLink doc="regras">Regras da comunidade</LegalLink> é removido e pode
          levar à suspensão.
        </AppText>
      </Card>
    </Screen>
  );
}
