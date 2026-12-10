import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { RequestCard } from '@/components/request-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';

export default function RequestsScreen() {
  const router = useRouter();
  const { data } = useQuery(api.listMyRequests);
  const requests = data ?? [];
  const active = requests.filter((r) => r.status === 'open' || r.status === 'assigned');
  const past = requests.filter((r) => r.status === 'completed' || r.status === 'cancelled');

  if (!requests.length) {
    return (
      <Screen>
        <EmptyState
          icon="clipboard-text-outline"
          title="Todavía no pediste nada"
          body="Cuando pidas un servicio vas a ver acá las ofertas que te lleguen y el estado del trabajo."
          action={<Button label="Pedir un servicio" onPress={() => router.navigate('/')} />}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      {active.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="title">Activos</AppText>
          {active.map((r) => (
            <RequestCard key={r.id} item={r} />
          ))}
        </View>
      ) : null}
      {past.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="title">Anteriores</AppText>
          {past.map((r) => (
            <RequestCard key={r.id} item={r} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.md },
});
