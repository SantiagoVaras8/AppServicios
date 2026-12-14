import { StyleSheet, View } from 'react-native';

import { Fonts, Palette, Radius } from '@/constants/theme';
import type { OfferStatus, RequestStatus } from '@/lib/types';

import { AppText } from './text';

type Tone = 'live' | 'ok' | 'neutral' | 'muted' | 'danger';

const TONES: Record<Tone, { bg: string; fg: string }> = {
  live: { bg: Palette.senalSoft, fg: '#9A3A08' },
  ok: { bg: Palette.okSoft, fg: Palette.ok },
  neutral: { bg: Palette.overolSoft, fg: Palette.overol },
  muted: { bg: '#E3E7EC', fg: Palette.muted },
  danger: { bg: Palette.dangerSoft, fg: Palette.danger },
};

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  const t = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      <AppText style={[styles.label, { color: t.fg }]}>{label}</AppText>
    </View>
  );
}

export function RequestStatusPill({ status }: { status: RequestStatus }) {
  switch (status) {
    case 'open':
      return <Pill label="Recibiendo ofertas" tone="live" />;
    case 'assigned':
      return <Pill label="En curso" tone="ok" />;
    case 'completed':
      return <Pill label="Terminado" tone="neutral" />;
    case 'cancelled':
      return <Pill label="Cancelado" tone="muted" />;
  }
}

export function OfferStatusPill({ status }: { status: OfferStatus }) {
  switch (status) {
    case 'pending':
      return <Pill label="Esperando respuesta" tone="live" />;
    case 'accepted':
      return <Pill label="Aceptada" tone="ok" />;
    case 'rejected':
      return <Pill label="No elegida" tone="muted" />;
    case 'withdrawn':
      return <Pill label="Retirada" tone="muted" />;
    case 'released':
      return <Pill label="Cancelada por el cliente" tone="danger" />;
    case 'expired':
      return <Pill label="Caducó" tone="muted" />;
  }
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  label: { fontFamily: Fonts.semibold, fontSize: 13 },
});
