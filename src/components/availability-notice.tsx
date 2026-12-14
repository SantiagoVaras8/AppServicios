import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';

/**
 * Aviso de que la app funciona las 24 horas. Es informativo: el trabajador decide
 * cuándo está en modo trabajo, pero tiene que saber que mientras lo esté los pedidos
 * pueden llegar a cualquier hora.
 */
export function AvailabilityNotice({ compact }: { compact?: boolean }) {
  return (
    <View style={styles.box} accessibilityRole="summary">
      <View style={styles.row}>
        <View style={styles.badge}>
          <AppText style={styles.badgeText}>24 h</AppText>
        </View>
        <AppText variant="heading" style={styles.flex}>
          Esta app funciona las 24 horas
        </AppText>
      </View>
      <AppText color={Palette.ink}>
        Mientras estés en modo trabajo te pueden llegar pedidos a cualquier hora: de noche, los fines de semana y los
        feriados.
      </AppText>
      {compact ? null : (
        <View style={styles.row}>
          <MaterialCommunityIcons name="power" size={18} color={Palette.overol} />
          <AppText variant="caption" color={Palette.ink} style={styles.flex}>
            Si en algún momento no podés atender, tocá “Dejar de trabajar” y no te llegan más pedidos hasta que vuelvas.
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: Radius.card,
    backgroundColor: Palette.senalSoft,
    borderWidth: 1,
    borderColor: '#F6B98F',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    backgroundColor: Palette.senal,
  },
  badgeText: { fontFamily: Fonts.display, fontSize: 18, lineHeight: 20, color: Palette.ink },
});
