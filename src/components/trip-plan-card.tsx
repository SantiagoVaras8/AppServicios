import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArrivalPicker, resolveArrival, type ArrivalChoice } from '@/components/arrival-picker';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { Palette, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-api';
import { useDeviceLocation } from '@/hooks/use-device-location';
import { useNow } from '@/hooks/use-now';
import { api, type TripPlan } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { firstName, formatArrival, formatMinutes, formatTime } from '@/lib/format';

const RESCHEDULE_TIMES = [15, 30, 45, 60, 90, 120];

type Props = {
  requestId: string;
  clientName: string;
  plan: TripPlan;
};

/**
 * Lado prestador, antes de salir: horario comprometido, hasta cuándo puede salir,
 * "Iniciar viaje" (desde ahí el cliente lo ve en el mapa) y "Reprogramar llegada".
 */
export function TripPlanCard({ requestId, clientName, plan }: Props) {
  const start = useAction(api.startTrip);
  const reschedule = useAction(api.rescheduleArrival);
  const now = useNow(15_000);
  // Ubicación al día para que el tiempo de viaje estimado sea el real.
  useDeviceLocation();
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<ArrivalChoice>({ quick: null, customTime: '' });
  const [localError, setLocalError] = useState<string | null>(null);
  const client = firstName(clientName);
  const leaveIn = Math.round((plan.departBy - now) / 60_000);
  const mustLeaveNow = !plan.late && leaveIn <= 0;
  const warning = plan.late || mustLeaveNow;

  async function startTrip() {
    const ok = await confirmAction(
      'Iniciar viaje',
      `${client} va a ver tu ubicación en tiempo real hasta que llegues.`,
      'Iniciar viaje',
    );
    if (ok) await start.run(requestId);
  }

  async function saveSchedule() {
    setLocalError(null);
    const arrivalAt = resolveArrival(choice);
    if (!arrivalAt) return setLocalError('Elegí a qué hora llegás (por ejemplo 18:30).');
    const result = await reschedule.run(requestId, arrivalAt);
    if (result) {
      setEditing(false);
      setChoice({ quick: null, customTime: '' });
    }
  }

  let title = `Tenés que estar ${formatArrival(plan.arrivalAt)}`;
  let body = `Viaje estimado: unos ${plan.travelMinutes} min. Salí antes de las ${formatTime(plan.departBy)} (en ${formatMinutes(leaveIn)}).`;
  if (plan.late) {
    title = plan.overdue ? `${client} te espera desde las ${formatTime(plan.arrivalAt)}` : `No llegás a las ${formatTime(plan.arrivalAt)}`;
    body = `Tenés unos ${plan.travelMinutes} min de camino y todavía no saliste. Le avisamos a ${client} que se reprograma: elegí un horario nuevo o salí ya.`;
  } else if (mustLeaveNow) {
    title = `Salí ya para llegar a las ${formatTime(plan.arrivalAt)}`;
    body = `Tenés unos ${plan.travelMinutes} min de viaje. Si no llegás, reprogramá el horario.`;
  }

  const fieldError = reschedule.error?.fields?.arrivalAt;
  const error = localError ?? (reschedule.error && !fieldError ? reschedule.error.message : null) ?? start.error?.message;

  return (
    <View style={styles.section}>
      <Card accent={warning}>
        <View style={styles.row}>
          <MaterialCommunityIcons
            name={warning ? 'clock-alert-outline' : 'clock-outline'}
            size={22}
            color={warning ? Palette.danger : Palette.overol}
          />
          <AppText variant="heading" style={styles.flex} accessibilityLiveRegion="polite">
            {title}
          </AppText>
        </View>
        <AppText color={warning ? Palette.ink : Palette.muted}>{body}</AppText>
        <AppText variant="caption">{client} va a ver tu ubicación recién cuando inicies el viaje.</AppText>
      </Card>

      {error ? (
        <View style={styles.error} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{error}</AppText>
        </View>
      ) : null}

      <Button label="Iniciar viaje" icon="navigation-variant-outline" onPress={startTrip} loading={start.pending} />

      {editing ? (
        <Card>
          <ArrivalPicker
            label="¿A qué hora llegás?"
            hint={`${client} recibe un aviso con el horario nuevo.`}
            options={RESCHEDULE_TIMES}
            value={choice}
            onChange={setChoice}
            error={fieldError}
            travelMinutes={plan.travelMinutes}
          />
          <Button label="Guardar nuevo horario" variant="secondary" onPress={saveSchedule} loading={reschedule.pending} />
          <Button label="Descartar" variant="ghost" onPress={() => setEditing(false)} />
        </Card>
      ) : (
        <Button
          label="Reprogramar llegada"
          variant={plan.late ? 'secondary' : 'outline'}
          icon="calendar-clock"
          onPress={() => setEditing(true)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  error: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
