import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LocationCard } from '@/components/location-card';
import { RequestCard } from '@/components/request-card';
import { ServiceIcon } from '@/components/service-icon';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { SERVICE_CATEGORIES } from '@/constants/services';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { firstName } from '@/lib/format';
import { useSession } from '@/providers/auth-provider';

/** Inicio en modo cliente: los servicios en una fila horizontal y los pedidos en curso. */
export function ClientHome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { data: requests } = useQuery(api.listMyRequests);
  const { data: feed } = useQuery(api.listJobFeed);

  const active = (requests ?? []).filter((r) => r.status === 'open' || r.status === 'assigned');
  const myJobsInProgress = feed?.assigned.filter((j) => j.status === 'assigned') ?? [];
  const approved = user.approvedTrades.length > 0;

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: insets.top + Spacing.lg }}>
      <View style={styles.header}>
        <AppText variant="label" color={Palette.muted}>
          Hola, {firstName(user.name)}
        </AppText>
        <AppText variant="display" accessibilityRole="header">
          ¿Qué necesitás resolver?
        </AppText>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={TILE_WIDTH + Spacing.md}
        snapToAlignment="start"
        style={styles.rowBleed}
        contentContainerStyle={styles.row}
        accessibilityLabel="Servicios que podés pedir">
        {SERVICE_CATEGORIES.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={`Pedir ${c.name}. ${c.description}`}
            onPress={() => router.push({ pathname: '/request/new', params: { category: c.id } })}
            style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}>
            <ServiceIcon category={c.id} size={52} />
            <AppText style={styles.tileTitle}>{c.name}</AppText>
            <AppText variant="caption" numberOfLines={3}>
              {c.description}
            </AppText>
            <View style={styles.tileCta}>
              <AppText style={styles.tileCtaText}>Pedir</AppText>
              <MaterialCommunityIcons name="chevron-right" size={18} color={Palette.senal} />
            </View>
          </Pressable>
        ))}
      </ScrollView>

      <LocationCard
        compact
        reason="La usamos para avisar a los prestadores cercanos. Solo ven tu zona aproximada hasta que elegís una oferta."
      />

      {active.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="title">En curso</AppText>
          {active.map((r) => (
            <RequestCard key={r.id} item={r} />
          ))}
        </View>
      ) : (
        <AppText color={Palette.muted}>
          Elegí un servicio, contá qué pasa y recibí ofertas de prestadores cercanos. Pagás en efectivo al terminar.
        </AppText>
      )}

      <Card onPress={() => router.push('/account/provider')} accessibilityLabel={approved ? 'Empezar a trabajar' : 'Generá ganancias con tu oficio'}>
        <View style={styles.noticeRow}>
          <View style={styles.earnIcon}>
            <MaterialCommunityIcons name="cash-multiple" size={22} color="#FFFFFF" />
          </View>
          <View style={styles.flex}>
            <AppText variant="heading">{approved ? '¿Salís a trabajar?' : 'Generá ganancias con tu oficio'}</AppText>
            <AppText variant="caption">
              {approved
                ? 'Entrá al modo trabajo y empezá a recibir pedidos.'
                : 'Ofrecé tus servicios y recibí pedidos cerca tuyo.'}
            </AppText>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={Palette.muted} />
        </View>
      </Card>

      {myJobsInProgress.map((j) => (
        <Card key={j.id} onPress={() => router.push(`/job/${j.id}`)}>
          <View style={styles.noticeRow}>
            <MaterialCommunityIcons name="toolbox-outline" size={22} color={Palette.overol} />
            <AppText variant="label" style={styles.flex}>
              Tenés un trabajo en curso como prestador para {firstName(j.client.name)}.
            </AppText>
            <MaterialCommunityIcons name="chevron-right" size={22} color={Palette.muted} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const TILE_WIDTH = 156;

const styles = StyleSheet.create({
  header: { gap: 4 },
  rowBleed: { marginHorizontal: -Spacing.lg },
  row: { paddingHorizontal: Spacing.lg, gap: Spacing.md },
  tile: {
    width: TILE_WIDTH,
    backgroundColor: Palette.surface,
    borderRadius: Radius.tile,
    borderWidth: 1,
    borderColor: Palette.line,
    padding: Spacing.lg,
    gap: 6,
  },
  tilePressed: { borderColor: Palette.overol, transform: [{ scale: 0.98 }] },
  tileTitle: { fontFamily: Fonts.display, fontSize: 24, lineHeight: 28, marginTop: 6 },
  tileCta: { flexDirection: 'row', alignItems: 'center', marginTop: 'auto', paddingTop: 6 },
  tileCtaText: { fontFamily: Fonts.semibold, fontSize: 15, color: Palette.senal },
  section: { gap: Spacing.md },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  earnIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.senal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
});
