import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/ui/chip';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { formatTime } from '@/lib/format';

export const QUICK_TIMES = [30, 45, 60, 90, 120, 180];

export type ArrivalChoice = { quick: number | null; customTime: string };

function quickLabel(min: number) {
  if (min < 60) return `En ${min} min`;
  const h = min / 60;
  return `En ${h % 1 === 0 ? h : h.toFixed(1).replace('.', ',')} h`;
}

/** "18:30" -> próxima ocurrencia de esa hora (hoy o mañana). */
function parseTime(value: string, now: number): number | null {
  const match = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  const d = new Date(now);
  d.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (d.getTime() < now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Horario elegido (epoch ms), o null si no eligió o la hora escrita no es válida. */
export function resolveArrival(choice: ArrivalChoice, now = Date.now()) {
  if (choice.customTime.trim()) return parseTime(choice.customTime, now);
  return choice.quick ? now + choice.quick * 60_000 : null;
}

type Props = {
  label: string;
  value: ArrivalChoice;
  onChange: (value: ArrivalChoice) => void;
  options?: number[];
  error?: string;
  hint?: string;
  /** Minutos de viaje estimados hasta el cliente: avisa si el horario elegido no da. */
  travelMinutes?: number | null;
};

/** Elegir a qué hora llega: atajos ("En 45 min") o una hora escrita ("18:30"). */
export function ArrivalPicker({ label, value, onChange, options = QUICK_TIMES, error, hint, travelMinutes }: Props) {
  const now = useNow(30_000);
  const selected = resolveArrival(value, now);
  const earliest = travelMinutes ? now + travelMinutes * 60_000 : null;
  const tooSoon = selected !== null && earliest !== null && selected < earliest;

  return (
    <View style={styles.block}>
      <AppText variant="label">{label}</AppText>
      {hint ? <AppText variant="caption">{hint}</AppText> : null}
      <View style={styles.chips}>
        {options.map((m) => (
          <Chip
            key={m}
            role="radio"
            icon="clock-outline"
            label={quickLabel(m)}
            selected={value.quick === m && !value.customTime}
            onPress={() => onChange({ quick: m, customTime: '' })}
          />
        ))}
      </View>
      <TextField
        label="O escribí una hora"
        value={value.customTime}
        onChangeText={(customTime) => onChange({ ...value, customTime })}
        placeholder="18:30"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        error={error}
      />
      {travelMinutes ? (
        <AppText variant="caption" color={tooSoon ? Palette.danger : Palette.muted} accessibilityLiveRegion="polite">
          {tooSoon
            ? `Con unos ${travelMinutes} min de viaje no llegás antes de las ${formatTime(earliest!)}.`
            : `Viaje estimado hasta el cliente: unos ${travelMinutes} min.`}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
