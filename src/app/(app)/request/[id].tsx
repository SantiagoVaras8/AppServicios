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
import { api, type LiveInfo, type OfferView, type TripPlan } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { firstName, formatAgo, formatArrival, formatMinutes, formatPrice, formatRelative, formatTime } from '@/lib/format';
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
  const release = useAction(api.releaseProvider);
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

  const { request, offers, acceptedOffer, plan, completionCode } = data;
  const label = serviceLabel(request.category, request.subtype);
  const pending = offers.filter((o) => o.status === 'pending');
  // Caducadas: el prestador tomó otro trabajo que se superpone. Si mandó una nueva, se muestra solo la nueva.
  const expired = offers.filter(
    (o) => o.status === 'expired' && !pending.some((p) => p.provider.id === o.provider.id),
  );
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

  async function releaseProvider(name: string) {
    const ok = await confirmAction(
      `Cancelar con ${name}`,
      'Tu pedido vuelve a recibir ofertas de otros prestadores.',
      'Cancelar con el prestador',
    );
    if (ok) await release.run(request.id);
  }

  const actionError = accept.error ?? cancel.error ?? release.error;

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
          {expired.map((o) => (
            <OfferCard key={o.id} offer={o} expired />
          ))}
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
              <AppText variant="label">
                Llega {formatArrival(acceptedOffer.arrivalAt)}
                {plan?.reschedules ? ' (reprogramado)' : ''}
              </AppText>
            </View>
          </Card>
          <TripLine
            live={tracking?.live ?? null}
            plan={plan}
            provider={firstName(acceptedOffer.provider.name)}
            now={now}
          />
          {plan?.canRelease ? (
            <Card>
              <AppText color={Palette.muted}>
                {plan.noShow && plan.arrivedAt !== null
                  ? `${firstName(acceptedOffer.provider.name)} marcó que llegó, pero sin GPS que lo confirme. Si no está en tu domicilio, podés cancelar con él.`
                  : plan.noShow
                  ? `Pasaron más de 45 minutos del horario y ${firstName(acceptedOffer.provider.name)} todavía no llegó.`
                  : plan.overdue
                    ? `Pasó el horario y ${firstName(acceptedOffer.provider.name)} todavía no salió.`
                    : `${firstName(acceptedOffer.provider.name)} cambió el horario de llegada.`}{' '}
                Podés seguir esperando o cancelar con este prestador y volver a recibir ofertas.
              </AppText>
              <Button
                label="Cancelar con el prestador y buscar otro"
                variant="danger"
                icon="account-cancel-outline"
                onPress={() => releaseProvider(firstName(acceptedOffer.provider.name))}
                loading={release.pending}
              />
            </Card>
          ) : null}
          <Button
            label={plan?.startedAt ? 'Seguir en el mapa' : 'Ver mapa'}
            icon="map-marker-path"
            onPress={() => router.push(`/map/${request.id}`)}
          />
          <Button
            label="Abrir chat"
            variant="secondary"
            icon="message-text-outline"
            onPress={() => router.push(`/chat/${request.id}`)}
          />
          {completionCode ? (
            <CompletionCodeCard code={completionCode} provider={firstName(acceptedOffer.provider.name)} />
          ) : null}
        </View>
      ) : null}

      {request.status === 'completed' && acceptedOffer ? (
        <Card>
          <AppText variant="heading">Trabajo terminado con {acceptedOffer.provider.name}</AppText>
          <AppText color={Palette.muted}>
            {request.trip?.completionMethod === 'auto'
              ? `Se cerró solo: pasaron 4 horas desde que llegó sin que se ingresara tu código. Precio acordado: ${formatPrice(acceptedOffer.price)} en efectivo. Si el trabajo no quedó terminado, podés denunciarlo desde acá.`
              : `Precio acordado: ${formatPrice(acceptedOffer.price)} en efectivo. Si hubo algún problema, podés denunciarlo desde acá.`}
          </AppText>
          <Button label="Ver conversación" variant="outline" compact onPress={() => router.push(`/chat/${request.id}`)} />
        </Card>
      ) : null}

      {request.status === 'cancelled' ? (
        <AppText color={Palette.muted}>Cancelaste este pedido. Podés publicar uno nuevo desde el inicio.</AppText>
      ) : null}

      <ReportLink requestId={request.id} />
    </Screen>
  );
}

/** Denunciar al prestador de este pedido (asignado, o con el que se canceló). */
/** Código para cerrar el trabajo: el cliente se lo dice al prestador cuando terminó. */
function CompletionCodeCard({ code, provider }: { code: string; provider: string }) {
  return (
    <Card>
      <View style={styles.factRow}>
        <MaterialCommunityIcons name="shield-key-outline" size={22} color={Palette.overol} />
        <AppText variant="heading" style={styles.flex}>
          Código para cerrar el trabajo
        </AppText>
      </View>
      <AppText variant="price" style={styles.code} accessibilityLabel={`Código ${code.split('').join(' ')}`}>
        {code}
      </AppText>
      <AppText color={Palette.muted}>
        Dáselo a {provider} recién cuando el trabajo esté terminado: con este código lo marca como terminado. No lo compartas
        antes. Si no se ingresa, el pedido se cierra solo 4 horas después de que llegó.
      </AppText>
    </Card>
  );
}

function ReportLink({ requestId }: { requestId: string }) {
  const router = useRouter();
  const { data } = useQuery((t) => api.getReportState(t, requestId));
  if (!data?.canReport) return null;
  if (data.existing) {
    return (
      <View style={styles.reportRow}>
        <MaterialCommunityIcons name="flag-outline" size={18} color={Palette.muted} />
        <AppText variant="caption" style={styles.flex}>
          {data.existing.status === 'open'
            ? 'Denunciaste a este prestador. El equipo lo está revisando.'
            : 'Tu denuncia ya fue revisada por el equipo.'}
        </AppText>
      </View>
    );
  }
  return (
    <Button
      label={`Denunciar a ${data.providerName ?? 'el prestador'}`}
      variant="ghost"
      compact
      icon="flag-outline"
      onPress={() => router.push({ pathname: '/report/[id]', params: { id: requestId } })}
    />
  );
}

type TripLineProps = { live: LiveInfo | null; plan: TripPlan | null; provider: string; now: number };

/** Resumen del viaje del prestador, en una línea, como en las apps de viajes. */
function TripLine({ live, plan, provider, now }: TripLineProps) {
  const stage = tripStage(live, plan?.startedAt);
  const delayed = stage === 'not_started' && !!(plan?.late || plan?.overdue);
  let text = 'Todavía no salió. Cuando inicie el viaje lo vas a ver en el mapa en tiempo real.';
  if (delayed && plan?.overdue) text = `Pasó el horario y ${provider} todavía no salió.`;
  else if (delayed && plan) {
    text = `Se reprograma: ${provider} no llega ${formatArrival(plan.arrivalAt)}. Le pedimos un horario nuevo y te avisamos.`;
  } else if (stage === 'starting') text = `${provider} salió para allá. Esperando su ubicación…`;
  else if (live && stage === 'arrived' && live.arrivedAt) text = `Llegó a las ${formatTime(live.arrivedAt)}: está en la puerta.`;
  else if (live && isStale(live, now)) text = `Sin señal desde ${formatAgo(live.updatedAt, now)}.`;
  else if (live && stage === 'arriving') text = `Está a la vuelta (${formatDistance(live.distanceKm)}).`;
  else if (live) {
    text = live.etaMinutes
      ? `En camino: llega en ${formatMinutes(live.etaMinutes)} (a ${formatDistance(live.distanceKm)}).`
      : `En camino, a ${formatDistance(live.distanceKm)}.`;
  }
  const moving = stage === 'starting' || (!!live && !live.arrivedAt && !isStale(live, now));
  return (
    <View style={styles.liveRow} accessibilityLiveRegion="polite">
      {moving ? (
        <LiveDot />
      ) : (
        <MaterialCommunityIcons
          name={stage === 'arrived' ? 'check-circle' : delayed ? 'clock-alert-outline' : 'clock-outline'}
          size={18}
          color={stage === 'arrived' ? Palette.ok : delayed ? Palette.danger : Palette.muted}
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
  reportRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  section: { gap: Spacing.md, marginTop: Spacing.sm },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  code: { fontSize: 40, letterSpacing: 12, textAlign: 'center' },
  error: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
