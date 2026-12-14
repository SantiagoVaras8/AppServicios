import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Fonts, Palette, Radius } from '@/constants/theme';
import type { ProviderStanding } from '@/lib/backend';

const STYLES: Record<ProviderStanding, { label: string; bg: string; fg: string }> = {
  active: { label: 'Activo', bg: Palette.okSoft, fg: Palette.ok },
  suspended: { label: 'Suspendido', bg: Palette.senalSoft, fg: '#9A3A0B' },
  banned: { label: 'Dado de baja', bg: Palette.dangerSoft, fg: Palette.danger },
  expired: { label: 'Antecedentes vencidos', bg: Palette.overolSoft, fg: Palette.overol },
};

export function StandingPill({ standing }: { standing: ProviderStanding }) {
  const s = STYLES[standing];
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
