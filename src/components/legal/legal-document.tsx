import { View } from 'react-native';

import { AppText, Card } from '@/components/ui/primitives';
import { parseLegalMarkdown, type Span } from '@/lib/legal-doc';
import { colors, spacing } from '@/theme/tokens';

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((s, i) =>
        s.bold ? (
          <AppText key={i} variant="bodyStrong">
            {s.text}
          </AppText>
        ) : (
          s.text
        ),
      )}
    </>
  );
}

/** Mostra um texto legal (Política, Termos, Regras) a partir do Markdown gerado. */
export function LegalDocument({ md }: { md: string }) {
  const blocks = parseLegalMarkdown(md);
  return (
    <View style={{ gap: spacing.md }}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'h1':
            return (
              <AppText key={i} variant="title" accessibilityRole="header">
                <Spans spans={b.spans} />
              </AppText>
            );
          case 'h2':
            return (
              <AppText key={i} variant="subtitle" accessibilityRole="header" style={{ marginTop: spacing.sm }}>
                <Spans spans={b.spans} />
              </AppText>
            );
          case 'li':
            return (
              <View key={i} style={{ flexDirection: 'row', gap: spacing.sm, paddingLeft: b.level ? spacing.lg : 0 }}>
                <AppText color={colors.textMuted}>{b.level ? '◦' : '•'}</AppText>
                <AppText color={colors.textMuted} style={{ flex: 1 }}>
                  <Spans spans={b.spans} />
                </AppText>
              </View>
            );
          case 'table':
            return (
              <View key={i} style={{ gap: spacing.sm }}>
                {b.rows.map((row, r) => (
                  <Card key={r} style={{ gap: spacing.xs }}>
                    {row.map((cell, c) => (
                      <AppText key={c} variant={c === 0 ? 'bodyStrong' : 'caption'} color={c === 0 ? undefined : colors.textMuted}>
                        {c === 0 ? cell : `${b.header[c]}: ${cell}`}
                      </AppText>
                    ))}
                  </Card>
                ))}
              </View>
            );
          default:
            return (
              <AppText key={i} color={colors.textMuted}>
                <Spans spans={b.spans} />
              </AppText>
            );
        }
      })}
    </View>
  );
}
