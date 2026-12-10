import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ServiceIcon } from '@/components/service-icon';
import { Card } from '@/components/ui/card';
import { RequestStatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { serviceLabel } from '@/constants/services';
import { Palette } from '@/constants/theme';
import type { MyRequestItem } from '@/lib/backend';
import { formatRelative } from '@/lib/format';

export function RequestCard({ item }: { item: MyRequestItem }) {
  const router = useRouter();
  const label = serviceLabel(item.category, item.subtype);

  let detail = formatRelative(item.createdAt);
  if (item.status === 'open') {
    detail =
      item.pendingOffers === 0
        ? 'Esperando ofertas'
        : `${item.pendingOffers} ${item.pendingOffers === 1 ? 'oferta' : 'ofertas'} para revisar`;
  } else if (item.provider) {
    detail = `Con ${item.provider.name}`;
  }

  return (
    <Card
      accent={item.status === 'open' && item.pendingOffers > 0}
      onPress={() => router.push(`/request/${item.id}`)}
      accessibilityLabel={`${label}. ${detail}`}>
      <View style={styles.row}>
        <ServiceIcon category={item.category} subtype={item.subtype} size={40} />
        <View style={styles.flex}>
          <AppText variant="heading">{label}</AppText>
          <AppText variant="caption" numberOfLines={1}>
            {item.description}
          </AppText>
        </View>
      </View>
      <View style={styles.meta}>
        <RequestStatusPill status={item.status} />
        <AppText variant="label" color={item.pendingOffers > 0 ? Palette.ink : Palette.muted}>
          {detail}
        </AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
});
