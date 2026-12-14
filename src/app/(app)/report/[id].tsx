import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { MODERATION_LIMITS, REPORT_REASONS } from '@/lib/reports';
import type { ReportReason } from '@/lib/types';

/** Denunciar al prestador de un pedido. La revisa una persona del equipo; el prestador no sabe quién lo denunció. */
export default function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, error } = useQuery((t) => api.getReportState(t, id));
  const send = useAction(api.createReport);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [description, setDescription] = useState('');
  const [sent, setSent] = useState<{ serious: boolean } | null>(null);

  if (sent) {
    return (
      <Screen footer={<Button label="Listo" onPress={() => router.back()} />}>
        <EmptyState
          icon="shield-check-outline"
          title="Recibimos tu denuncia"
          body="Una persona del equipo la va a revisar. El prestador no sabe quién lo denunció. Te avisamos por email cuando esté revisada."
        />
        {sent.serious ? <EmergencyCard /> : null}
      </Screen>
    );
  }

  if (error || !data?.canReport || data.existing?.status === 'open') {
    return (
      <Screen>
        <EmptyState
          icon="flag-off-outline"
          title={data?.existing ? 'Ya denunciaste este pedido' : 'No se puede denunciar este pedido'}
          body={data?.existing ? 'El equipo lo está revisando.' : (error?.message ?? 'En este pedido no hay un prestador asignado.')}
        />
      </Screen>
    );
  }

  const serious = REPORT_REASONS.find((r) => r.id === reason)?.serious ?? false;
  const fields = send.error?.fields;
  const length = description.trim().length;

  async function submit() {
    if (!reason) return;
    const result = await send.run(id, { reason, description });
    if (result) setSent({ serious: result.serious });
  }

  return (
    <Screen
      footer={
        <Button
          label="Enviar denuncia"
          icon="send-outline"
          onPress={submit}
          loading={send.pending}
          disabled={!reason || length < MODERATION_LIMITS.descriptionMin}
          accessibilityHint={!reason ? 'Primero elegí un motivo' : undefined}
        />
      }>
      <AppText color={Palette.muted}>
        Contanos qué pasó con {data.providerName ?? 'el prestador'}. Una persona del equipo revisa cada denuncia y decide
        si lo suspende o lo da de baja. No le decimos quién lo denunció.
      </AppText>

      <View style={styles.block}>
        <AppText variant="heading">Motivo</AppText>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {REPORT_REASONS.map((r) => (
            <Chip
              key={r.id}
              role="radio"
              label={r.label}
              selected={reason === r.id}
              onPress={() => {
                setReason(r.id);
                send.clearError();
              }}
            />
          ))}
        </View>
        {fields?.reason ? <AppText color={Palette.danger}>{fields.reason}</AppText> : null}
      </View>

      {serious ? <EmergencyCard /> : null}

      <TextField
        label="Qué pasó"
        value={description}
        onChangeText={(v) => {
          setDescription(v);
          send.clearError();
        }}
        multiline
        maxLength={MODERATION_LIMITS.descriptionMax}
        placeholder="Contá con tus palabras qué pasó, cuándo y si hubo testigos."
        hint={`${length}/${MODERATION_LIMITS.descriptionMax}. Mínimo ${MODERATION_LIMITS.descriptionMin} caracteres.`}
        error={fields?.description}
      />

      {send.error && !fields ? (
        <View style={styles.formError} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{send.error.message}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

function EmergencyCard() {
  return (
    <Card accent>
      <View style={styles.row}>
        <MaterialCommunityIcons name="alarm-light-outline" size={22} color={Palette.danger} />
        <AppText variant="heading" style={styles.flex}>
          Si estás en peligro, llamá al 911
        </AppText>
      </View>
      <AppText color={Palette.muted}>
        Esta denuncia no reemplaza la denuncia policial. Si fuiste víctima de un delito, hacela también en la comisaría o
        en la fiscalía.
      </AppText>
      <Button label="Llamar al 911" variant="danger" icon="phone" onPress={() => Linking.openURL('tel:911')} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  formError: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
