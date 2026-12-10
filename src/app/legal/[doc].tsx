import { Stack, useLocalSearchParams } from 'expo-router';

import { LegalDocument } from '@/components/legal/legal-document';
import { AppText, Screen } from '@/components/ui/primitives';
import { LEGAL_DOCS, type LegalDocId } from '@/content/legal-texts';

/** Política de privacidade, Termos de uso e Regras da comunidade dentro do app (com ou sem login). */
export default function LegalDocScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const entry = doc && doc in LEGAL_DOCS ? LEGAL_DOCS[doc as LegalDocId] : null;
  return (
    <Screen hasHeader>
      <Stack.Screen options={{ title: entry?.titulo ?? 'Documento' }} />
      {entry ? <LegalDocument md={entry.md} /> : <AppText>Documento não encontrado.</AppText>}
    </Screen>
  );
}
