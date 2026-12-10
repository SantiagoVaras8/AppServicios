import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LiveDot } from '@/components/live-dot';
import { OfferCard } from '@/components/offer-card';
import { ServiceIcon } from '@/components/service-icon';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { RequestStatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { serviceLabel } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api, type LiveInfo, type OfferView } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { formatAgo, formatArrival, formatMinutes, formatPrice, formatRelative, formatTime } from '@/lib/format';
import { formatDistance } from '@/lib/geo';
import { useNow } from '@/hooks/use-now';
import { isStale, tripStage } from '@/lib/trip';
import { useSession } from '@/providers/auth-provider';

type Sort = 'arrival' | 'price' | 'recent';

export default function RequestDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useSession();
  const { data, error } = useQuery((t) => api.getRequestDetail(t, id));
  // Ubicación en vivo del prestador (solo existe con el pedido en curso).
  const { data: tracking } = useQuery((t) => api.getTracking(t, id));
  const now = useNow(5_000);
  const accept = useAction(api.acceptOffer);
  const cancel = useAction(api.cancelRequest);
  const complete = useAction(api.completeRequest);
  const [sort, setSort] = useState<Sort>('arrival');
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const offersCount = data?.offers.length ?? 0;
  useEffect(() => {
    api.markNotificationsRead(token, { requestId: id });
  }, [token, id, offersCount]);

  if (error || !data) {
    return (
      <Screen>
        <EmptyState icon="clipboard-alert-outline" title="No encontramos este pedido" body={error?.message ?? ''} />
      </Screen>
    );
  }

  const { request, offers, acceptedOffer } = data;
  const label = serviceLabel(request.category, request.subtype);
  const pending = offers.filter((o) => o.status === 'pending');
  const sorted = [...pending].sort((a, b) =>
    sort === 'price' ? a.price - b.price : sort === 'arrival' ? a.arrivalAt - b.arrivalAt : b.createdAt - a.createdAt,
  );
  // Solo se destaca una oferta si es la única con el mejor valor (sin empates).
  const uniqueBest = (values: number[]) => {
    if (values.length < 2) return null;
    const best = Math.min(...values);
    return values.filter((v) => v === best).length === 1 ? best : null;
  };
  const cheapest = uniqueBest(pending.map((o) => o.price));
  const soonest = uniqueBest(pending.map((o) => o.arrivalAt));

  function highlightFor(o: OfferView) {
    const tags = [o.price === cheapest ? 'Más barata' : null, o.arrivalAt === soonest ? 'Llega antes' : null];
    return tags.filter(Boolean).join(' y ') || null;
  }

  async function acceptOffer(o: OfferView) {
    const ok = await confirmAction(
      'Aceptar oferta',
      `${o.provider.name} por ${formatPrice(o.price)} en efectivo, llegada ${formatArrival(o.arrivalAt)}. Las demás ofertas se descartan.`,
      'Aceptar',
    );
    if (!ok) return;
    setAcceptingId(o.id);
    const result = await accept.run(o.id, { price: o.price, arrivalAt: o.arrivalAt });
    setAcceptingId(null);
    if (result) router.push(`/chat/${request.id}`);
  }

  async function cancelRequest() {
    const ok = await confirmAction('Cancelar pedido', 'Se descartan las ofertas recibidas.', 'Cancelar pedido');
    if (ok) await cancel.run(request.id);
  }

  async function completeRequest() {
    const ok = await confirmAction(
      'Marcar como terminado',
      'Confirmá que el trabajo está hecho y que ya pagaste en efectivo.',
      'Terminado',
    );
    if (ok) await complete.run(request.id);
  }

  const actionError = accept.error ?? cancel.error ?? complete.error;

  return (
    <Screen>
      <View style={styles.header}>
        <ServiceIcon category={request.category} subtype={request.subtype} size={52} />
        <View style={styles.flex}>
          <AppText variant="title">{label}</AppText>
          <AppText variant="caption">Publicado {formatRelative(request.createdAt)}</AppText>
        </View>
      </View>
      <RequestStatusPill status={request.status} />
      <AppText>{request.description}</AppText>

      {actionError ? (
        <View style={styles.error} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{actionError.message}</AppText>
        </View>
      ) : null}

      {request.status === 'open' ? (
        <View style={styles.section}>
          <View style={styles.liveRow} accessibilityLiveRegion="polite">
            <LiveDot />
            <AppText variant="title" style={styles.flex}>
              {pending.length === 0
                ? 'Buscando prestadores'
                : `${pending.length} ${pending.length === 1 ? 'oferta' : 'ofertas'}`}
            </AppText>
          </View>
          {pending.length === 0 ? (
            <AppText color={Palette.muted}>
              Avisamos a los prestadores cercanos. Las ofertas van a ir apareciendo acá a medida que lleguen.
            </AppText>
          ) : (
            <>
              <View style={styles.sortRow} accessibilityRole="radiogroup" accessibilityLabel="Ordenar ofertas">
                <Chip role="radio" label="Llega antes" selected={sort === 'arrival'} onPress={() => setSort('arrival')} icon="clock-outline" />
                <Chip role="radio" label="Más barata" selected={sort === 'price'} onPress={() => setSort('price')} icon="cash" />
                <Chip role="radio" label="Recientes" selected={sort === 'recent'} onPress={() => setSort('recent')} icon="history" />
              </View>
              {sorted.map((o) => (
                <OfferCard
                  key={o.id}
                  offer={o}
                  highlight={highlightFor(o)}
                  onAccept={() => acceptOffer(o)}
                  accepting={acceptingId === o.id}
                />
              ))}
            </>
          )}
          <Button label="Cancelar pedido" variant="danger" onPress={cancelRequest} loading={cancel.pending} />
        </View>
      ) : null}

      {request.status === 'assigned' && acceptedOffer ? (
        <View style={styles.section}>
          <Card accent>
            <AppText variant="caption">Elegiste a</AppText>
            <AppText variant="title">{acceptedOffer.provider.name}</AppText>
            <View style={styles.factRow}>
              <MaterialCommunityIcons name="cash" size={20} color={Palette.overol} />
              <AppText variant="label">{formatPrice(acceptedOffer.price)} en efectivo</AppText>
            </View>
            <View style={styles.factRow}>
              <MaterialCommunityIcons name="clock-outline" size={20} color={Palette.overol} />
              <AppText variant="label">Llega {formatArrival(acceptedOffer.arrivalAt)}</AppText>
            </View>
          </Card>
          <TripLine tracking={tracking?.live ?? null} now={now} />
          <Button
            label="Seguir en el mapa"
            icon="map-marker-path"
            onPress={() => router.push(`/map/${request.id}`)}
          />
          <Button
            label="Abrir chat"
            variant="secondary"
            icon="message-text-outline"
            onPress={() => router.push(`/chat/${request.id}`)}
          />
          <Button label="Marcar como terminado" variant="outline" onPress={completeRequest} loading={complete.pending} />
        </View>
      ) : null}

      {request.status === 'completed' && acceptedOffer ? (
        <Card>
          <AppText variant="heading">Trabajo terminado con {acceptedOffer.provider.name}</AppText>
          <AppText color={Palette.muted}>Pagaste {formatPrice(acceptedOffer.price)} en efectivo.</AppText>
          <Button label="Ver conversación" variant="outline" compact onPress={() => router.push(`/chat/${request.id}`)} />
        </Card>
      ) : null}

      {request.status === 'cancelled' ? (
        <AppText color={Palette.muted}>Cancelaste este pedido. Podés publicar uno nuevo desde el inicio.</AppText>
      ) : null}
    </Screen>
  );
}

/** Resumen del viaje del prestador, en una línea, como en las apps de viajes. */
function TripLine({ tracking: live, now }: { tracking: LiveInfo | null; now: number }) {
  const stage = tripStage(live);
  let text = 'Todavía no salió. Cuando esté en camino lo vas a ver en el mapa.';
  if (live && stage === 'arrived' && live.arrivedAt) text = `Llegó a las ${formatTime(live.arrivedAt)}: está en la puerta.`;
  else if (live && isStale(live, now)) text = `Sin señal desde ${formatAgo(live.updatedAt, now)}.`;
  else if (live && stage === 'arriving') text = `Está a la vuelta (${formatDistance(live.distanceKm)}).`;
  else if (live) {
    text = live.etaMinutes
      ? `En camino: llega en ${formatMinutes(live.etaMinutes)} (a ${formatDistance(live.distanceKm)}).`
      : `En camino, a ${formatDistance(live.distanceKm)}.`;
  }
  const moving = !!live && !live.arrivedAt && !isStale(live, now);
  return (
    <View style={styles.liveRow} accessibilityLiveRegion="polite">
      {moving ? (
        <LiveDot />
      ) : (
        <MaterialCommunityIcons
          name={stage === 'arrived' ? 'check-circle' : 'clock-outline'}
          size={18}
          color={stage === 'arrived' ? Palette.ok : Palette.muted}
        />
      )}
      <AppText variant="label" style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  flex: { flex: 1 },
  section: { gap: Spacing.md, marginTop: Spacing.sm },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  error: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
