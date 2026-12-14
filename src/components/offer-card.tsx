import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { Palette, Spacing } from '@/constants/theme';
import type { OfferView } from '@/lib/backend';
import { firstName, formatArrival, formatPrice, minutesUntil } from '@/lib/format';
import { formatDistance } from '@/lib/geo';

type Props = {
  offer: OfferView;
  onAccept?: () => void;
  accepting?: boolean;
  highlight?: string | null;
  /** El prestador tomó otro trabajo y ya no llega a este horario: se muestra apagada y sin "Aceptar". */
  expired?: boolean;
};

export function OfferCard({ offer, onAccept, accepting, highlight, expired }: Props) {
  const minutes = minutesUntil(offer.arrivalAt);
  const trackRecord =
    offer.provider.jobsDone > 0
      ? `${offer.provider.jobsDone} ${offer.provider.jobsDone === 1 ? 'trabajo hecho' : 'trabajos hechos'} en la app`
      : 'Nuevo en la app';

  return (
    <Card style={expired ? { ...styles.card, ...styles.expired } : styles.card}>
      {expired ? (
        <View style={styles.expiredTag}>
          <MaterialCommunityIcons name="clock-remove-outline" size={16} color={Palette.muted} />
          <AppText variant="label" color={Palette.muted}>
            Caducó
          </AppText>
        </View>
      ) : null}
      {highlight && !expired ? (
        <View style={styles.highlight}>
          <AppText variant="label" color="#9A3A08">
            {highlight}
          </AppText>
        </View>
      ) : null}
      <View style={styles.top}>
        <View style={styles.flex}>
          <AppText variant="heading">{offer.provider.name}</AppText>
          <AppText variant="caption">
            {trackRecord}
            {offer.distanceKm !== null ? `. Está a ${formatDistance(offer.distanceKm)}` : ''}
          </AppText>
        </View>
        <AppText variant="price" accessibilityLabel={`Precio ${formatPrice(offer.price)} en efectivo`}>
          {formatPrice(offer.price)}
        </AppText>
      </View>

      <View style={styles.arrival}>
        <MaterialCommunityIcons name="clock-outline" size={18} color={Palette.overol} />
        <AppText variant="label">
          Llega {formatArrival(offer.arrivalAt)}
          {minutes > 0 && minutes < 180 ? ` (en ${minutes} min)` : ''}
        </AppText>
      </View>

      {offer.note ? <AppText color={Palette.muted}>“{offer.note}”</AppText> : null}

      {expired ? (
        <AppText variant="caption" color={Palette.muted}>
          {firstName(offer.provider.name)} tomó otro trabajo y ya no llega a este horario.
        </AppText>
      ) : null}

      {onAccept && !expired ? (
        <Button label="Aceptar oferta" onPress={onAccept} loading={accepting} style={styles.button} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md, overflow: 'hidden' },
  highlight: { alignSelf: 'flex-start', backgroundColor: '#FDE6D8', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  flex: { flex: 1 },
  arrival: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  button: { marginTop: 2 },
  expired: { opacity: 0.65 },
  expiredTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
