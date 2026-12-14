import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { JobCard } from '@/components/job-card';
import { LiveDot } from '@/components/live-dot';
import { LocationCard } from '@/components/location-card';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { getCategory } from '@/constants/services';
import { Fonts, MaxContentWidth, Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { useNow } from '@/hooks/use-now';
import { api } from '@/lib/backend';
import { firstName, formatTime } from '@/lib/format';
import { useSession } from '@/providers/auth-provider';

function joinList(items: string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** Inicio en modo prestador: los pedidos de sus oficios que van llegando. */
export function ProviderHome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const now = useNow(15_000);
  // Se vuelve a consultar cada 30 s aunque no cambie nada: así se libera solo al terminar la hora de bloqueo.
  const tick = Math.floor(now / 30_000);
  const { data: feed } = useQuery((t) => {
    void tick;
    return api.listJobFeed(t);
  });
  const { data: requests } = useQuery(api.listMyRequests);
  const stop = useAction(api.setMode);

  const busy = feed?.busyUntil && feed.busyUntil > now ? feed.busyUntil : null;
  const inProgress = feed?.assigned.filter((j) => j.status === 'assigned') ?? [];
  const available = feed?.available ?? [];
  const myClientRequests = (requests ?? []).filter((r) => r.status === 'open' || r.status === 'assigned');
  const trades = joinList(user.trades.map((t) => getCategory(t).name.toLowerCase()));

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.board, { paddingTop: insets.top + Spacing.lg }]}>
          <View style={styles.inner}>
            <View style={styles.topRow}>
              <View style={styles.modeTag}>
                <MaterialCommunityIcons name="toolbox-outline" size={16} color="#FFFFFF" />
                <AppText style={styles.modeTagText}>Modo trabajo</AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dejar de trabajar"
                accessibilityHint="Volvés a la app para pedir servicios y no te llegan más pedidos"
                accessibilityState={{ busy: stop.pending }}
                disabled={stop.pending}
                onPress={() => stop.run('client')}
                style={({ pressed }) => [styles.stop, pressed && { opacity: 0.8 }]}>
                <MaterialCommunityIcons name="power" size={16} color={Palette.overol} />
                <AppText style={styles.stopText}>Dejar de trabajar</AppText>
              </Pressable>
            </View>
            {stop.error ? <AppText color="#FFFFFF">{stop.error.message}</AppText> : null}
            <AppText variant="label" color="rgba(255,255,255,0.75)">
              Hola, {firstName(user.name)}
            </AppText>
            <View style={styles.statusRow}>
              {busy ? (
                <MaterialCommunityIcons name="timer-sand" size={22} color="#FFFFFF" />
              ) : (
                <LiveDot />
              )}
              <AppText style={styles.status} accessibilityRole="header">
                {busy ? `Ocupado hasta las ${formatTime(busy)}` : 'Recibiendo pedidos'}
              </AppText>
            </View>
            <AppText color="rgba(255,255,255,0.85)">
              {busy
                ? 'Tenés un trabajo aceptado: desde una hora antes de llegar hasta 40 minutos después no te llegan pedidos nuevos.'
                : `Te avisamos de pedidos de ${trades} cerca tuyo.`}
            </AppText>
          </View>
        </View>

        <View style={[styles.inner, styles.body]}>
          <LocationCard compact reason="La usamos para mostrarte a qué distancia está cada pedido." />

          {inProgress.length ? (
            <View style={styles.section}>
              <AppText variant="title">En curso</AppText>
              {inProgress.map((j) => (
                <JobCard key={j.id} job={j} />
              ))}
            </View>
          ) : null}

          <View style={styles.section}>
            <AppText variant="title">
              {busy ? 'Pedidos en pausa' : available.length ? `Pedidos para vos (${available.length})` : 'Pedidos para vos'}
            </AppText>
            {busy ? (
              <AppText color={Palette.muted}>
                A las {formatTime(busy)} vuelven a aparecer acá los pedidos de tus oficios.
              </AppText>
            ) : available.length ? (
              available.map((j) => <JobCard key={j.id} job={j} />)
            ) : (
              <AppText color={Palette.muted}>
                Por ahora no hay pedidos de tus oficios cerca. Cuando llegue uno te avisamos al instante.
              </AppText>
            )}
          </View>

          {myClientRequests.length ? (
            <Card onPress={() => router.push(`/request/${myClientRequests[0].id}`)}>
              <View style={styles.noticeRow}>
                <MaterialCommunityIcons name="account-search-outline" size={22} color={Palette.overol} />
                <AppText variant="label" style={styles.flex}>
                  {myClientRequests.length === 1
                    ? 'Tenés un pedido activo como cliente.'
                    : `Tenés ${myClientRequests.length} pedidos activos como cliente.`}
                </AppText>
                <MaterialCommunityIcons name="chevron-right" size={22} color={Palette.muted} />
              </View>
            </Card>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.paper },
  scroll: { paddingBottom: Spacing.xxl },
  board: { backgroundColor: Palette.overol, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.md },
  body: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, gap: Spacing.lg },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  modeTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  modeTagText: { fontFamily: Fonts.semibold, fontSize: 14, color: '#FFFFFF', letterSpacing: 0.5 },
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
  stopText: { fontFamily: Fonts.semibold, fontSize: 14, color: Palette.overol },
  status: { fontFamily: Fonts.display, fontSize: 38, lineHeight: 42, color: '#FFFFFF', flexShrink: 1 },
  section: { gap: Spacing.md },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
});
