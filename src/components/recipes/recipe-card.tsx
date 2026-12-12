import { Image } from 'expo-image';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { AppText, Badge, Icon, Row } from '@/components/ui/primitives';
import type { RecipeSummary } from '@/domain/models';
import { colors, coverTints, radius, shadow, spacing } from '@/theme/tokens';

function tintFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return coverTints[h % coverTints.length];
}

/**
 * Capa da receita. Sem foto real, mostra um espaço reservado colorido.
 * Na Fase 4 as fotos virão do armazenamento (URLs assinadas quando exclusivas).
 */
export function RecipeCover({
  recipe,
  height = 140,
  rounded = true,
}: {
  recipe: Pick<RecipeSummary, 'id' | 'coverEmoji' | 'coverUri' | 'title'>;
  height?: number;
  rounded?: boolean;
}) {
  const r = rounded ? radius.lg : 0;
  if (recipe.coverUri) {
    return (
      <Image
        source={{ uri: recipe.coverUri }}
        style={{ height, borderRadius: r, width: '100%' }}
        contentFit="cover"
        accessibilityLabel={`Foto: ${recipe.title}`}
      />
    );
  }
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Foto ilustrativa: ${recipe.title}`}
      style={{
        height,
        borderRadius: r,
        backgroundColor: tintFor(recipe.id),
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <AppText style={{ fontSize: height * 0.38, lineHeight: height * 0.5 }}>{recipe.coverEmoji}</AppText>
      {height >= 100 ? (
        <View style={styles.photoTag}>
          <AppText variant="small" color={colors.textSubtle} style={{ fontSize: 10 }}>
            foto ilustrativa
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function Meta({ recipe }: { recipe: RecipeSummary }) {
  return (
    <Row gap={spacing.md} wrap>
      <Row gap={4}>
        <Icon name="time-outline" size={14} color={colors.textMuted} />
        <AppText variant="small" color={colors.textMuted}>
          {recipe.prepMinutes} min
        </AppText>
      </Row>
      <Row gap={4}>
        <Icon name="restaurant-outline" size={14} color={colors.textMuted} />
        <AppText variant="small" color={colors.textMuted}>
          {recipe.yieldLabel}
        </AppText>
      </Row>
      {recipe.freezable ? (
        <Row gap={4}>
          <Icon name="snow-outline" size={14} color={colors.info} />
          <AppText variant="small" color={colors.textMuted}>
            Congela
          </AppText>
        </Row>
      ) : null}
    </Row>
  );
}

/** Lado da foto na linha do catálogo. */
const ROW_COVER = 104;
const HEART_SIZE = 34;

interface CardProps {
  recipe: RecipeSummary;
  onPress: () => void;
  locked: boolean;
  favorite?: boolean;
  /** Toque no coração: favorita ou desfavorita sem abrir a receita. */
  onToggleFavorite: () => void;
}

/** Cartão vertical, usado em carrosséis e grades. */
export function RecipeCard({
  recipe,
  onPress,
  locked,
  favorite = false,
  onToggleFavorite,
  width,
}: CardProps & { width?: number }) {
  return (
    <View style={width ? { width } : null}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${recipe.title}. ${recipe.prepMinutes} minutos. ${locked ? 'Exclusiva do Clube.' : ''}`}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
        <View>
          <RecipeCover recipe={recipe} height={120} />
          {locked ? <LockBadge /> : null}
        </View>
        <View style={{ gap: 6, padding: spacing.md }}>
          {recipe.isOfficial ? <Badge label="Oficial" tone="accent" icon="checkmark-circle" /> : null}
          <AppText variant="bodyStrong" color={colors.textTitle} numberOfLines={2}>
            {recipe.title}
          </AppText>
          <Meta recipe={recipe} />
        </View>
      </Pressable>
      <FavoriteButton
        title={recipe.title}
        favorite={favorite}
        onPress={onToggleFavorite}
        style={{ top: 6, right: 6 }}
      />
    </View>
  );
}

/** Linha horizontal, usada na lista do catálogo. */
export function RecipeRow({ recipe, onPress, locked, favorite = false, onToggleFavorite }: CardProps) {
  return (
    <View>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${recipe.title}. ${recipe.prepMinutes} minutos. ${locked ? 'Exclusiva do Clube.' : ''}`}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}>
        <View style={{ width: ROW_COVER }}>
          <RecipeCover recipe={recipe} height={ROW_COVER} />
          {locked ? <LockBadge /> : null}
        </View>
        <View style={{ flex: 1, gap: 6, justifyContent: 'center' }}>
          <Row gap={6} wrap>
            {recipe.isOfficial ? <Badge label="Oficial" tone="accent" icon="checkmark-circle" /> : null}
            {!recipe.isExclusive ? <Badge label="Amostra grátis" tone="success" /> : null}
          </Row>
          <AppText variant="bodyStrong" color={colors.textTitle} numberOfLines={2}>
            {recipe.title}
          </AppText>
          <AppText variant="caption" color={colors.textMuted} numberOfLines={2}>
            {recipe.shortDescription}
          </AppText>
          <Meta recipe={recipe} />
        </View>
      </Pressable>
      <FavoriteButton
        title={recipe.title}
        favorite={favorite}
        onPress={onToggleFavorite}
        style={{ top: spacing.sm + 6, left: spacing.sm + ROW_COVER - HEART_SIZE - 6 }}
      />
    </View>
  );
}

function LockBadge() {
  return (
    <View style={[styles.floating, { left: 6 }]} accessibilityLabel="Exclusiva do Clube">
      <Icon name="lock-closed" size={14} color={colors.textTitle} />
    </View>
  );
}

/** Fica ao lado (e não dentro) do botão do cartão, para os dois toques não se misturarem. */
function FavoriteButton({
  title,
  favorite,
  onPress,
  style,
}: {
  title: string;
  favorite: boolean;
  onPress: () => void;
  style: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: favorite }}
      accessibilityLabel={favorite ? `Remover ${title} das favoritas` : `Favoritar ${title}`}
      style={({ pressed }) => [styles.heart, style, pressed && { opacity: 0.6 }]}>
      <Icon
        name={favorite ? 'heart' : 'heart-outline'}
        size={19}
        color={favorite ? colors.highlight : colors.textTitle}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.sm,
    ...shadow.card,
  },
  floating: {
    position: 'absolute',
    top: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heart: {
    position: 'absolute',
    width: HEART_SIZE,
    height: HEART_SIZE,
    borderRadius: HEART_SIZE / 2,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoTag: { position: 'absolute', bottom: 4, right: 8 },
});
