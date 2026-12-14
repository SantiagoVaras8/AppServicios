import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Fonts, Palette, Radius } from '@/constants/theme';
import type { ApplicationStatus } from '@/lib/types';

const STYLES: Record<ApplicationStatus, { label: string; bg: string; fg: string }> = {
  pending: { label: 'Por revisar', bg: Palette.senalSoft, fg: '#9A3A0B' },
  changes_requested: { label: 'Esperando cambios', bg: Palette.overolSoft, fg: Palette.overol },
  approved: { label: 'Aprobada', bg: Palette.okSoft, fg: Palette.ok },
  rejected: { label: 'Rechazada', bg: Palette.dangerSoft, fg: Palette.danger },
  withdrawn: { label: 'Retirada', bg: Palette.paper, fg: Palette.muted },
};

export function StatusPill({ status }: { status: ApplicationStatus }) {
  const s = STYLES[status];
  return (
    <View style={[styles.pill, { backgroundColor: s.bg }]}>
      <AppText style={[styles.text, { color: s.fg }]}>{s.label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.pill },
  text: { fontFamily: Fonts.semibold, fontSize: 12 },
});
