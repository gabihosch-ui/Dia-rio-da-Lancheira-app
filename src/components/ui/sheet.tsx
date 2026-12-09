import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout, radius, spacing } from '@/theme/tokens';

import { AppText, Divider, Icon, Row, type IconName } from './primitives';

/** Painel que sobe da parte de baixo da tela (igual no iOS, Android e web). */
export function BottomSheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable
          style={{ flex: 1, backgroundColor: colors.overlay }}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Fechar"
        />
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            paddingTop: spacing.lg,
            paddingHorizontal: spacing.lg,
            paddingBottom: Math.max(insets.bottom, spacing.lg),
            gap: spacing.md,
            width: '100%',
            maxWidth: layout.maxContentWidth,
            alignSelf: 'center',
          }}>
          {title ? <AppText variant="subtitle">{title}</AppText> : null}
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface SheetAction {
  label: string;
  icon: IconName;
  onPress: () => void;
  danger?: boolean;
}

/** Lista de ações (ex.: menu "..." de uma publicação). */
export function ActionSheet({
  visible,
  onClose,
  title,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  actions: SheetAction[];
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      <View>
        {actions.map((a, i) => (
          <View key={a.label}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              onPress={() => {
                onClose();
                a.onPress();
              }}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              style={({ pressed }) => ({ minHeight: layout.minTouchTarget, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
              <Row gap={spacing.md}>
                <Icon name={a.icon} color={a.danger ? colors.danger : colors.textTitle} />
                <AppText variant="bodyStrong" color={a.danger ? colors.danger : colors.textTitle}>
                  {a.label}
                </AppText>
              </Row>
            </Pressable>
          </View>
        ))}
      </View>
    </BottomSheet>
  );
}
