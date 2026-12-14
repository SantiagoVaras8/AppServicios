import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LiveDot } from '@/components/live-dot';
import { TrackingMap } from '@/components/tracking-map';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Fonts, MaxContentWidth, Palette, Radius, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { useNow } from '@/hooks/use-now';
import { api, type Tracking } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { firstName, formatAgo, formatArrival, formatMinutes, formatTime } from '@/lib/format';
import { formatDistance } from '@/lib/geo';
import { isStale, tripStage } from '@/lib/trip';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type Copy = { status: string; icon: IconName | 'live'; tone: string; title: string; body: string };

/** Textos del panel según quién mira y en qué etapa está el viaje. */
function describe(data: Tracking, now: number): Copy {
  const live = data.live;
  const plan = data.plan;
  const stage = tripStage(live, plan?.startedAt);
  const provider = firstName(data.provider.name);
  const client = firstName(data.client.name);
  const isClient = data.role === 'client';
  const eta = live?.etaMinutes ? formatMinutes(live.etaMinutes) : null;
  const scheduled = data.arrivalAt ? formatArrival(data.arrivalAt) : 'pronto';

  if (stage === 'arrived' && live?.arrivedAt) {
    return {
      status: isClient ? 'Llegó' : 'Llegaste',
      icon: 'check-circle',
      tone: Palette.ok,
      title: isClient ? `${provider} está en la puerta` : `Llegaste a lo de ${client}`,
      body: `Llegada a las ${formatTime(live.arrivedAt)}.`,
    };
  }

  if (stage === 'not_started') {
    const delayed = !!plan && (plan.late || plan.overdue);
    if (delayed) {
      return {
        status: 'Demorado',
        icon: 'clock-alert-outline',
        tone: Palette.danger,
        title: isClient ? `${provider} no llega ${scheduled}` : `No llegás ${scheduled}`,
        body: isClient
          ? 'Todavía no salió. Le pedimos que reprograme el horario y te avisamos el nuevo.'
          : `Tenés unos ${plan.travelMinutes} min de viaje. Reprogramá el horario desde el pedido o iniciá el viaje ya.`,
      };
    }
    return {
      status: 'Esperando salida',
      icon: 'clock-outline',
      tone: Palette.muted,
      title: isClient ? `${provider} llega ${scheduled}` : `Tenés que estar ${scheduled}`,
      body: isClient
        ? 'Cuando inicie el viaje vas a ver su ubicación en tiempo real.'
        : plan
          ? `Viaje estimado: unos ${plan.travelMinutes} min, salí antes de las ${formatTime(plan.departBy)}. ${client} te ve recién cuando inicies el viaje.`
          : `${client} te ve recién cuando inicies el viaje.`,
    };
  }

  if (stage === 'starting') {
    return {
      status: 'En camino',
      icon: 'live',
      tone: Palette.senal,
      title: isClient ? `${provider} salió para allá` : 'Iniciaste el viaje',
      body: isClient
        ? 'Esperando su primera ubicación…'
        : 'Activando tu ubicación en vivo. Si no aparece, revisá el permiso de ubicación en el pedido.',
    };
  }

  if (live && isStale(live, now)) {
    return {
      status: 'Sin señal',
      icon: 'signal-off',
      tone: Palette.muted,
      title: isClient ? `${provider} llega ${scheduled}` : `Vas a lo de ${client}`,
      body: isClient
        ? `La última ubicación es de ${formatAgo(live.updatedAt, now)}. Puede que esté sin datos; escribile por el chat.`
        : `Tu última ubicación enviada es de ${formatAgo(live.updatedAt, now)}. Abrí la app para seguir compartiéndola.`,
    };
  }

  if (live && (stage === 'on_the_way' || stage === 'arriving')) {
    const where = `A ${formatDistance(live.distanceKm)}. Actualizado ${formatAgo(live.updatedAt, now)}.`;
    if (stage === 'arriving') {
      return {
        status: 'Llegando',
        icon: 'live',
        tone: Palette.senal,
        title: isClient ? `${provider} está a la vuelta` : 'Estás a la vuelta',
        body: where,
      };
    }
    return {
      status: 'En camino',
      icon: 'live',
      tone: Palette.senal,
      title: isClient
        ? eta
          ? `${provider} llega en ${eta}`
          : `${provider} está en camino`
        : eta
          ? `Llegás en ${eta}`
          : `Vas a lo de ${client}`,
      body: isClient ? where : `${where} ${client} ve tu ubicación en vivo.`,
    };
  }

  return {
    status: 'En camino',
    icon: 'live',
    tone: Palette.senal,
    title: isClient ? `${provider} está en camino` : `Vas a lo de ${client}`,
    body: isClient ? 'Esperando su ubicación…' : `${client} ve tu ubicación en vivo.`,
  };
}

export default function MapScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, error } = useQuery((t) => api.getTracking(t, id));
  const now = useNow(5_000);
  const [panelHeight, setPanelHeight] = useState(260);
  const start = useAction(api.startTrip);

  if (error || !data) {
    return (
      <Screen>
        <EmptyState
          icon="map-marker-off-outline"
          title="Mapa no disponible"
          body={error?.message ?? 'El mapa se habilita cuando hay un trabajo en curso.'}
        />
      </Screen>
    );
  }

  const isClient = data.role === 'client';
  const copy = describe(data, now);
  const canStart = !isClient && !!data.plan && !data.plan.startedAt;

  async function startTrip() {
    const ok = await confirmAction(
      'Iniciar viaje',
      `${firstName(data!.client.name)} va a ver tu ubicación en tiempo real hasta que llegues.`,
      'Iniciar viaje',
    );
    if (ok) await start.run(id);
  }
  const providerLabel = isClient ? firstName(data.provider.name) : 'Vos';
  const { latitude, longitude } = data.clientLocation;

  return (
    <View style={styles.root}>
      <TrackingMap
        client={data.clientLocation}
        provider={data.providerLocation}
        heading={data.live?.heading ?? null}
        trail={data.live?.arrivedAt ? [] : (data.live?.trail ?? [])}
        live={!!data.live && !data.live.arrivedAt && !isStale(data.live, now)}
        clientLabel={isClient ? 'Tu dirección' : `Dirección de ${firstName(data.client.name)}`}
        providerLabel={providerLabel}
        bottomInset={panelHeight}
      />

      <SafeAreaView edges={['bottom']} style={styles.panelWrap} pointerEvents="box-none">
        <View style={styles.panel} onLayout={(e) => setPanelHeight(Math.round(e.nativeEvent.layout.height))}>
          <View style={styles.statusRow} accessibilityLiveRegion="polite">
            {copy.icon === 'live' ? (
              <LiveDot />
            ) : (
              <MaterialCommunityIcons name={copy.icon} size={18} color={copy.tone} />
            )}
            <AppText style={[styles.status, { color: copy.tone }]}>{copy.status}</AppText>
          </View>
          <AppText variant="title">{copy.title}</AppText>
          <AppText color={Palette.muted}>{copy.body}</AppText>

          <View style={styles.legend}>
            <LegendItem icon="home-variant" color={Palette.overol} label="Lugar del trabajo" />
            {data.providerLocation ? (
              <LegendItem icon="navigation" color={Palette.senal} label={providerLabel} />
            ) : null}
          </View>

          {canStart ? (
            <Button
              label="Iniciar viaje"
              icon="navigation-variant-outline"
              onPress={startTrip}
              loading={start.pending}
            />
          ) : null}
          {start.error ? <AppText color={Palette.danger}>{start.error.message}</AppText> : null}

          <View style={styles.actions}>
            <Button
              label="Abrir chat"
              variant={canStart ? 'secondary' : 'primary'}
              icon="message-text-outline"
              onPress={() => router.push(`/chat/${id}`)}
              style={styles.flex}
            />
            {isClient ? null : (
              <Button
                label="Cómo llegar"
                variant="secondary"
                icon="navigation-variant-outline"
                onPress={() =>
                  Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`)
                }
                style={styles.flex}
              />
            )}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function LegendItem({ icon, color, label }: { icon: IconName; color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendIcon, { backgroundColor: color }]}>
        <MaterialCommunityIcons name={icon} size={12} color="#FFFFFF" />
      </View>
      <AppText variant="caption">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.overolSoft },
  flex: { flex: 1 },
  panelWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  panel: {
    width: '100%',
    maxWidth: MaxContentWidth,
    backgroundColor: Palette.surface,
    borderTopLeftRadius: Radius.tile,
    borderTopRightRadius: Radius.tile,
    borderWidth: 1,
    borderColor: Palette.line,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { fontFamily: Fonts.medium, fontSize: 15 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, marginVertical: Spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendIcon: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: Spacing.sm },
});
