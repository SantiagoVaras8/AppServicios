import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { StandingPill } from '@/components/review/standing-pill';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { getCategory } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';

/** Prestadores aprobados (y los suspendidos o dados de baja). Los que tienen denuncias abiertas van primero. */
export default function ProvidersScreen() {
  const router = useRouter();
  const { data, error } = useQuery(api.listProviders);
  const list = data ?? [];

  return (
    <Screen>
      {error ? <AppText color={Palette.danger}>{error.message}</AppText> : null}
      {!list.length ? (
        <EmptyState icon="account-hard-hat-outline" title="Todavía no hay prestadores" body="Aparecen acá cuando aprobás una solicitud." />
      ) : (
        list.map((p) => (
          <Card
            key={p.id}
            onPress={() => router.push({ pathname: '/review/provider/[id]', params: { id: p.id } })}
            accessibilityLabel={`Prestador ${p.name}`}>
            <View style={styles.row}>
              <AppText variant="heading" style={styles.flex}>
                {p.name}
              </AppText>
              <StandingPill standing={p.standing} />
              <MaterialCommunityIcons name="chevron-right" size={22} color={Palette.muted} />
            </View>
            <AppText variant="caption">
              {p.trades.map((t) => getCategory(t).trade).join(', ') || 'Sin oficios aprobados'}
            </AppText>
            {p.openReports ? (
              <AppText variant="label" color={p.seriousReports ? Palette.danger : Palette.ink}>
                {p.openReports} denuncia{p.openReports === 1 ? '' : 's'} abierta{p.openReports === 1 ? '' : 's'}
                {p.seriousReports ? ` (${p.seriousReports} grave${p.seriousReports === 1 ? '' : 's'})` : ''}
              </AppText>
            ) : null}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
