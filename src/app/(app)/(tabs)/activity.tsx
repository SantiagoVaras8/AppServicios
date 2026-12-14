import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { JobCard } from '@/components/job-card';
import { RequestCard } from '@/components/request-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Palette, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import type { JobPreview } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

/** Actividad: tus pedidos como cliente o, en modo trabajo, tus ofertas y trabajos. */
export default function ActivityScreen() {
  const { user } = useSession();
  return user.mode === 'provider' ? <ProviderActivity /> : <ClientActivity />;
}

function ClientActivity() {
  const router = useRouter();
  const { data } = useQuery(api.listMyRequests);
  const { data: feed } = useQuery(api.listJobFeed);
  const requests = data ?? [];
  const active = requests.filter((r) => r.status === 'open' || r.status === 'assigned');
  const past = requests.filter((r) => r.status === 'completed' || r.status === 'cancelled');
  // Un trabajo aceptado sigue visible aunque haya dejado de trabajar: tiene que poder terminarlo.
  const jobsInProgress = feed?.assigned.filter((j) => j.status === 'assigned') ?? [];

  if (!requests.length && !jobsInProgress.length) {
    return (
      <Screen>
        <EmptyState
          icon="clipboard-text-outline"
          title="Todavía no pediste nada"
          body="Cuando pidas un servicio vas a ver acá las ofertas que te lleguen y el estado del trabajo."
          action={<Button label="Ver servicios" onPress={() => router.navigate('/services')} />}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <JobSection title="Trabajos en curso como prestador" jobs={jobsInProgress} />
      {active.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="title">En curso</AppText>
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

function ProviderActivity() {
  const { data: feed } = useQuery(api.listJobFeed);
  const inProgress = feed?.assigned.filter((j) => j.status === 'assigned') ?? [];
  const finished = feed?.assigned.filter((j) => j.status !== 'assigned') ?? [];
  const myOffers = feed?.myOffers.filter((j) => j.myOffer?.status === 'pending') ?? [];

  if (!inProgress.length && !finished.length && !myOffers.length) {
    return (
      <Screen>
        <EmptyState
          icon="toolbox-outline"
          title="Todavía no tenés trabajos"
          body="Cuando mandes una oferta desde el inicio la vas a ver acá, y también los trabajos que te acepten."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <JobSection title="En curso" jobs={inProgress} />
      <JobSection title="Esperando respuesta" jobs={myOffers} />
      <JobSection title="Terminados" jobs={finished} />
      <AppText variant="caption" color={Palette.muted}>
        Los pedidos nuevos de tus oficios aparecen en el inicio.
      </AppText>
    </Screen>
  );
}

function JobSection({ title, jobs }: { title: string; jobs: JobPreview[] }) {
  if (!jobs.length) return null;
  return (
    <View style={styles.section}>
      <AppText variant="title">{title}</AppText>
      {jobs.map((j) => (
        <JobCard key={j.id} job={j} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.md },
});
