import { StyleSheet, View } from 'react-native';

import { JobCard } from '@/components/job-card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Palette, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import type { JobPreview } from '@/lib/types';

/** Modo prestador: sus trabajos (en curso, ofertas enviadas y terminados). Los pedidos nuevos están en el inicio. */
export default function JobsScreen() {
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
      <Section title="En curso" jobs={inProgress} />
      <Section title="Esperando respuesta" jobs={myOffers} />
      <Section title="Terminados" jobs={finished} />
      <AppText variant="caption" color={Palette.muted}>
        Los pedidos nuevos de tus oficios aparecen en el inicio.
      </AppText>
    </Screen>
  );
}

function Section({ title, jobs }: { title: string; jobs: JobPreview[] }) {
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
