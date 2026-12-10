import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { AppText } from '@/components/ui/primitives';
import type { LegalDocId } from '@/content/legal-texts';
import { colors } from '@/theme/tokens';

/** Link dentro de um texto que abre o documento legal no próprio app (funciona sem login). */
export function LegalLink({ doc, children }: { doc: LegalDocId; children: ReactNode }) {
  return (
    <AppText
      accessibilityRole="link"
      color={colors.accent}
      style={{ textDecorationLine: 'underline', fontWeight: '700' }}
      onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc } })}>
      {children}
    </AppText>
  );
}
