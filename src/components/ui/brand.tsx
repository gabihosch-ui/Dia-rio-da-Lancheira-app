import { Image, Pressable, View } from 'react-native';

import { colors, radius, spacing } from '@/theme/tokens';

import { AppText, Icon, Row } from './primitives';

/** Proporção da logo oficial (assets/brand/logo.svg, 452 × 190). */
const LOGO_RATIO = 452 / 190;

/**
 * Logo oficial do Diário da Lancheira, com fundo transparente.
 * Arquivos em assets/brand/ (SVG vetorizado + PNG @1x/@2x/@3x gerados a partir dele).
 * Não redesenhar nem trocar as cores da logo.
 */
export function Logo({ width = 200 }: { width?: number }) {
  return (
    <Image
      source={require('../../../assets/brand/logo.png')}
      accessibilityRole="image"
      accessibilityLabel="Diário da Lancheira"
      resizeMode="contain"
      style={{ width, height: width / LOGO_RATIO }}
    />
  );
}

/** Aviso fixo de que o conteúdo é demonstrativo (Fase 1). */
export function DemoNotice({ text, onPress }: { text: string; onPress?: () => void }) {
  const content = (
    <Row gap={spacing.sm} style={{ alignItems: 'flex-start' }}>
      <Icon name="flask-outline" size={18} color={colors.textMuted} />
      <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
        {text}
      </AppText>
    </Row>
  );
  const style = {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: spacing.md,
  };
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={style}>
      {content}
    </Pressable>
  );
}
