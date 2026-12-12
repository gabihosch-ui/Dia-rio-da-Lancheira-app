import { router } from 'expo-router';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button, Card, Icon, Row } from '@/components/ui/primitives';
import { notify } from '@/lib/notify';
import { USING_REAL_RECIPES } from '@/services';
import { useLibrary } from '@/state/library';
import { usePlanner } from '@/state/planner';
import { colors, layout, radius, spacing } from '@/theme/tokens';

/** Folha para escolher em qual semana incluir a receita (referência única de receita). */
export function AddToPlannerSheet({
  visible,
  recipeId,
  onClose,
}: {
  visible: boolean;
  recipeId: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { status, reload, weeks, addRecipeToWeek, createWeek, rules: plannerRules } = usePlanner();
  const { access } = useLibrary();
  const editable = weeks.filter((w) => w.status !== 'arquivado');
  const blocked = USING_REAL_RECIPES && !access.hasAccess;
  // Só oferece semanas (e criar outra) depois de carregar as que já existem.
  const ready = !blocked && status === 'ready';

  async function add(weekId: string, title: string) {
    onClose();
    try {
      const result = await addRecipeToWeek(weekId, recipeId);
      if (result === 'adicionada') notify('Receita adicionada', `Incluída em "${title}".`);
      else if (result === 'ja-existe') notify('Já está nesta semana', `A receita já faz parte de "${title}".`);
      else if (result === 'limite')
        notify('Limite atingido', `Cada semana pode ter no máximo ${plannerRules.maxRecipes} receitas.`);
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : undefined);
    }
  }

  async function addToNew() {
    onClose();
    try {
      const week = await createWeek(recipeId);
      router.push(`/planejador/${week.id}`);
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : undefined);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: colors.overlay }} onPress={onClose} accessibilityLabel="Fechar" />
      <View
        style={{
          backgroundColor: colors.background,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          padding: spacing.lg,
          paddingBottom: insets.bottom + spacing.lg,
          gap: spacing.md,
          width: '100%',
          maxWidth: layout.maxContentWidth,
          alignSelf: 'center',
        }}>
        <AppText variant="title">Adicionar ao Planejador</AppText>
        {blocked ? (
          <AppText color={colors.textMuted}>
            O Planejador é um benefício do Clube. Assine para montar suas semanas com esta receita.
          </AppText>
        ) : (
          <AppText color={colors.textMuted}>
            {status === 'loading'
              ? 'Carregando suas semanas…'
              : status === 'error'
                ? 'Não foi possível carregar suas semanas.'
                : editable.length > 0
                  ? 'Escolha a semana:'
                  : 'Você ainda não tem nenhuma semana.'}
          </AppText>
        )}
        {!blocked && status === 'error' ? (
          <Button label="Tentar novamente" variant="secondary" onPress={reload} />
        ) : null}
        {(ready ? editable : []).map((w) => (
          <Card key={w.id} onPress={() => add(w.id, w.title)} accessibilityLabel={`Adicionar em ${w.title}`}>
            <Row gap={spacing.md}>
              <Icon name="calendar-outline" color={colors.accent} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong" color={colors.textTitle}>
                  {w.title}
                </AppText>
                <AppText variant="small" color={colors.textSubtle}>
                  {w.status === 'ativo' ? 'Ativa' : 'Rascunho'} · {w.recipeIds.length}/{plannerRules.maxRecipes}{' '}
                  receitas
                </AppText>
              </View>
              <Icon name="add-circle" color={colors.textTitle} />
            </Row>
          </Card>
        ))}
        {ready ? <Button label="Criar nova semana" icon="add" variant="secondary" onPress={addToNew} /> : null}
        <Button label="Cancelar" variant="ghost" onPress={onClose} />
      </View>
    </Modal>
  );
}
