import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { formatAgo } from '@/lib/format';
import { reportReasonLabel } from '@/lib/reports';

/** Denuncias: las abiertas primero, y dentro de ellas las graves. */
export default function ReportsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const { data, error } = useQuery(api.listReports);
  const all = data ?? [];
  const list = all.filter((r) => r.status === filter);

  return (
    <Screen>
      <View style={styles.filters} accessibilityRole="radiogroup">
        <Chip role="radio" label={`Abiertas (${all.filter((r) => r.status === 'open').length})`} selected={filter === 'open'} onPress={() => setFilter('open')} />
        <Chip role="radio" label="Resueltas" selected={filter === 'resolved'} onPress={() => setFilter('resolved')} />
      </View>
      {error ? <AppText color={Palette.danger}>{error.message}</AppText> : null}
      {!list.length ? (
        <EmptyState
          icon="flag-checkered"
          title={filter === 'open' ? 'No hay denuncias abiertas' : 'Todavía no hay denuncias resueltas'}
          body="Las denuncias las hacen los clientes desde el pedido."
        />
      ) : (
        list.map((r) => (
          <Card
            key={r.id}
            onPress={() => router.push({ pathname: '/review/provider/[id]', params: { id: r.reportedId } })}
            accessibilityLabel={`Denuncia ${r.serious ? 'grave ' : ''}contra ${r.reportedName}`}>
            <View style={styles.row}>
              {r.serious && r.status === 'open' ? (
                <View style={styles.serious}>
                  <MaterialCommunityIcons name="alert" size={14} color="#FFFFFF" />
                  <AppText style={styles.seriousText}>GRAVE</AppText>
                </View>
              ) : null}
              <AppText variant="heading" style={styles.flex}>
                {reportReasonLabel(r.reason)}
              </AppText>
              <MaterialCommunityIcons name="chevron-right" size={22} color={Palette.muted} />
            </View>
            <AppText variant="label">
              Contra {r.reportedName} · {r.service}
            </AppText>
            <AppText variant="caption" numberOfLines={2}>
              “{r.description}”
            </AppText>
            <AppText variant="caption">
              De {r.reporterName}, {formatAgo(r.createdAt)}
              {r.status === 'resolved' ? ` · ${r.resolution === 'dismissed' ? 'Desestimada' : 'Con medida'}` : ''}
            </AppText>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  serious: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.danger,
    borderRadius: Radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  seriousText: { fontFamily: Fonts.semibold, fontSize: 11, color: '#FFFFFF' },
});
