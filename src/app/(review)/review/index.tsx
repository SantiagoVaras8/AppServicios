import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { StatusPill } from '@/components/review/status-pill';
import { AppText } from '@/components/ui/text';
import { getCategory } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api, type ApplicationSummary } from '@/lib/backend';
import { formatAgo } from '@/lib/format';
import { useSession } from '@/providers/auth-provider';

type Filter = 'pending' | 'changes_requested' | 'resolved';


const FILTERS: { id: Filter; label: string }[] = [
  { id: 'pending', label: 'Por revisar' },
  { id: 'changes_requested', label: 'Esperando cambios' },
  { id: 'resolved', label: 'Resueltas' },
];

function matches(a: ApplicationSummary, filter: Filter) {
  if (filter === 'resolved') return a.status === 'approved' || a.status === 'rejected' || a.status === 'withdrawn';
  return a.status === filter;
}

export default function ReviewQueueScreen() {
  const router = useRouter();
  const { user, signOut } = useSession();
  const [filter, setFilter] = useState<Filter>('pending');
  const { data, error } = useQuery(api.listApplications);
  const { data: reports } = useQuery(api.listReports);
  const openReports = reports?.filter((r) => r.status === 'open').length ?? 0;
  const seriousReports = reports?.filter((r) => r.status === 'open' && r.serious).length ?? 0;
  const all = data ?? [];
  const list = all.filter((a) => matches(a, filter));
  // Por revisar: las más viejas primero (orden de llegada). Resueltas: las más recientes primero.
  if (filter !== 'pending') list.reverse();

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="label" color={Palette.muted}>
            {user.name}
          </AppText>
          <AppText variant="caption">Panel interno del equipo de revisión</AppText>
        </View>
        <Button label="Salir" variant="ghost" compact icon="logout" onPress={signOut} />
      </View>

      <View style={styles.navRow}>
        <Button
          label={`Denuncias${openReports ? ` (${openReports})` : ''}`}
          variant={seriousReports ? 'primary' : 'outline'}
          compact
          icon="flag-outline"
          style={styles.flex}
          onPress={() => router.push('/review/reports')}
        />
        <Button
          label="Prestadores"
          variant="outline"
          compact
          icon="account-hard-hat-outline"
          style={styles.flex}
          onPress={() => router.push('/review/providers')}
        />
      </View>
      <Button label="Ver emails y SMS enviados" variant="outline" compact icon="email-fast-outline" onPress={() => router.push('/review/outbox')} />

      <View style={styles.filters} accessibilityRole="radiogroup">
        {FILTERS.map((f) => (
          <Chip
            key={f.id}
            role="radio"
            label={`${f.label} (${all.filter((a) => matches(a, f.id)).length})`}
            selected={filter === f.id}
            onPress={() => setFilter(f.id)}
          />
        ))}
      </View>

      {error ? <AppText color={Palette.danger}>{error.message}</AppText> : null}

      {!list.length ? (
        <EmptyState
          icon="inbox-outline"
          title="No hay solicitudes acá"
          body={filter === 'pending' ? 'Cuando un trabajador envíe una solicitud, aparece en esta lista.' : 'Todavía no hay solicitudes en este estado.'}
        />
      ) : (
        list.map((a) => (
          <Card key={a.id} onPress={() => router.push({ pathname: "/review/[id]", params: { id: a.id } })} accessibilityLabel={`Solicitud de ${a.applicantName}`}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppText variant="heading">{a.applicantName}</AppText>
                <AppText variant="caption">
                  {a.trades.map((t) => getCategory(t).trade).join(', ')} · {a.workCity}
                </AppText>
              </View>
              <StatusPill status={a.status} />
              <MaterialCommunityIcons name="chevron-right" size={22} color={Palette.muted} />
            </View>
            <AppText variant="caption">Enviada {formatAgo(a.submittedAt)}</AppText>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  navRow: { flexDirection: 'row', gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
