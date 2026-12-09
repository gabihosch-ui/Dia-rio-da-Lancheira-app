import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { BottomSheet } from '@/components/ui/sheet';
import { AppText, Button, Chip, Row } from '@/components/ui/primitives';
import type { ReportReason, ReportTarget } from '@/domain/models';
import { COMMUNITY_LIMITS, REPORT_REASONS } from '@/lib/community';
import { notify } from '@/lib/notify';
import { services } from '@/services';
import { colors, radius, spacing } from '@/theme/tokens';

const TARGET_LABEL: Record<ReportTarget['type'], string> = {
  publicacao: 'Denunciar publicação',
  comentario: 'Denunciar comentário',
  perfil: 'Denunciar perfil',
};

/** Denúncia com motivo. A moderação recebe no painel; quem foi denunciado não sabe quem denunciou. */
export function ReportSheet({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);

  function close() {
    setReason(null);
    setDetails('');
    onClose();
  }

  async function send() {
    if (!target || !reason) return;
    setSending(true);
    try {
      await services.community.report(target, reason, details.trim());
      close();
      notify('Denúncia enviada', 'Obrigado! A equipe de moderação vai analisar. Quem você denunciou não fica sabendo que foi você.');
    } catch (e) {
      notify('Não foi possível', e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setSending(false);
    }
  }

  return (
    <BottomSheet visible={!!target} onClose={close} title={target ? TARGET_LABEL[target.type] : undefined}>
      <AppText color={colors.textMuted}>Qual é o problema?</AppText>
      <Row gap={spacing.sm} wrap>
        {REPORT_REASONS.map((r) => (
          <Chip key={r.id} label={r.label} selected={reason === r.id} onPress={() => setReason(r.id)} />
        ))}
      </Row>
      <View style={{ gap: spacing.xs }}>
        <TextInput
          value={details}
          onChangeText={(t) => setDetails(t.slice(0, COMMUNITY_LIMITS.reportDetailsMax))}
          placeholder="Detalhes (opcional)"
          placeholderTextColor={colors.textSubtle}
          multiline
          accessibilityLabel="Detalhes da denúncia"
          style={{
            minHeight: 80,
            borderWidth: 1.5,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            fontSize: 16,
            color: colors.text,
            textAlignVertical: 'top',
          }}
        />
      </View>
      <Button label="Enviar denúncia" icon="flag" fullWidth disabled={!reason} loading={sending} onPress={send} />
    </BottomSheet>
  );
}
