import { Image } from 'expo-image';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { AppText, Badge, Icon, Row } from '@/components/ui/primitives';
import type { RecipeSummary } from '@/domain/models';
import type { RecipeSeal } from '@/lib/recipes';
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
  /** Selo na foto: ver `recipeSeal`. */
  seal: RecipeSeal;
  favorite?: boolean;
  /** Toque no coração: favorita ou desfavorita sem abrir a receita. */
  onToggleFavorite: () => void;
}

/** Cartão vertical, usado em carrosséis e grades. */
export function RecipeCard({
  recipe,
  onPress,
  seal,
  favorite = false,
  onToggleFavorite,
  width,
}: CardProps & { width?: number }) {
  return (
    <View style={width ? { width } : null}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${recipe.title}. ${recipe.prepMinutes} minutos. ${seal ? SEAL_LABEL[seal] : ''}`}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
        <View>
          <RecipeCover recipe={recipe} height={120} />
          {seal ? <SealBadge seal={seal} /> : null}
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
export function RecipeRow({ recipe, onPress, seal, favorite = false, onToggleFavorite }: CardProps) {
  return (
    <View>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${recipe.title}. ${recipe.prepMinutes} minutos. ${seal ? SEAL_LABEL[seal] : ''}`}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}>
        <View style={{ width: ROW_COVER, height: ROW_COVER }}>
          <RecipeCover recipe={recipe} height={ROW_COVER} />
          {seal ? <SealBadge seal={seal} /> : null}
        </View>
        <View style={{ flex: 1, gap: 6, justifyContent: 'center' }}>
          <Row gap={6} wrap>
            {recipe.isOfficial ? <Badge label="Oficial" tone="accent" icon="checkmark-circle" /> : null}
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

const SEAL_LABEL = { free: 'Receita grátis.', club: 'Exclusiva do Clube.' } as const;

/** Selo no canto de baixo da foto (o coração fica no de cima). */
function SealBadge({ seal }: { seal: 'free' | 'club' }) {
  const free = seal === 'free';
  return (
    <View style={[styles.seal, { backgroundColor: free ? colors.sealFree : colors.button }]}>
      <Icon name={free ? 'gift' : 'lock-closed'} size={12} color={colors.textOnButton} />
      <AppText variant="small" color={colors.textOnButton} style={{ fontWeight: '700' }}>
        {free ? 'Grátis' : 'Clube'}
      </AppText>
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
  seal: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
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
