import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArrivalPicker, resolveArrival, type ArrivalChoice } from '@/components/arrival-picker';
import { FinishJobCard } from '@/components/finish-job-card';
import { LiveShareCard } from '@/components/live-share-card';
import { LocationCard } from '@/components/location-card';
import { ServiceIcon } from '@/components/service-icon';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { OfferStatusPill, RequestStatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { TripPlanCard } from '@/components/trip-plan-card';
import { getCategory, serviceLabel } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { firstName, formatArrival, formatPrice, formatRelative, formatTime } from '@/lib/format';
import { formatDistance, travelMinutesForKm } from '@/lib/geo';
import { LIMITS } from '@/lib/validation';
import { useSession } from '@/providers/auth-provider';

export default function JobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useSession();
  const { data: job, error } = useQuery((t) => api.getJob(t, id));
  // Solo responde si el trabajo está en curso y es mío; en otro caso se ignora.
  const { data: tracking } = useQuery((t) => api.getTracking(t, id));
  const offer = useAction(api.makeOffer);
  const withdraw = useAction(api.withdrawOffer);

  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState('');
  const [arrival, setArrival] = useState<ArrivalChoice>({ quick: 60, customTime: '' });
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const status = job?.status;
  useEffect(() => {
    api.markNotificationsRead(token, { requestId: id });
  }, [token, id, status]);

  if (error || !job) {
    return (
      <Screen>
        <EmptyState
          icon="clipboard-alert-outline"
          title="Este pedido no está disponible"
          body={error?.message ?? 'Puede que ya lo haya tomado otro prestador.'}
        />
      </Screen>
    );
  }

  const label = serviceLabel(job.category, job.subtype);
  const myOffer = job.myOffer;
  const released = !job.assignedToMe && myOffer?.status === 'released';
  const canOffer = job.status === 'open' && !released && (!myOffer || myOffer.status !== 'accepted');
  const showForm = canOffer && (!myOffer || myOffer.status !== 'pending' || editing);
  const [min, max] = getCategory(job.category).priceRange;
  // Elegido y todavía sin iniciar el viaje: la acción principal es "Iniciar viaje".
  const notStarted = !!job.plan && !job.plan.startedAt;

  function startEditing() {
    if (myOffer) {
      setPrice(String(myOffer.price));
      setNote(myOffer.note);
      setArrival({ quick: null, customTime: formatTime(myOffer.arrivalAt) });
    }
    setEditing(true);
  }

  async function submit() {
    setLocalError(null);
    const amount = Number(price.replace(/\D/g, ''));
    const arrivalAt = resolveArrival(arrival);
    if (!amount) return setLocalError('Ingresá el precio.');
    if (!arrivalAt) return setLocalError('Elegí a qué hora podés ir (por ejemplo 18:30).');
    const result = await offer.run(id, { price: amount, arrivalAt, note });
    if (result) setEditing(false);
  }

  async function withdrawOffer() {
    if (!myOffer) return;
    const ok = await confirmAction('Retirar oferta', 'El cliente ya no la va a ver.', 'Retirar');
    if (ok) await withdraw.run(myOffer.id);
  }

  const fields = offer.error?.fields;
  const formError = localError ?? (offer.error && !fields ? offer.error.message : null) ?? withdraw.error?.message;

  return (
    <Screen>
      <View style={styles.header}>
        <ServiceIcon category={job.category} subtype={job.subtype} size={52} />
        <View style={styles.flex}>
          <AppText variant="title">{label}</AppText>
          <AppText variant="caption">
            Pedido de {job.client.name}, {formatRelative(job.createdAt)}
          </AppText>
        </View>
      </View>
      <RequestStatusPill status={job.status} />
      <AppText>{job.description}</AppText>

      <Card>
        <View style={styles.factRow}>
          <MaterialCommunityIcons name="map-marker-radius-outline" size={20} color={Palette.overol} />
          <AppText variant="label" style={styles.flex}>
            {job.assignedToMe
              ? 'Ubicación exacta disponible en el mapa'
              : job.distanceKm !== null
                ? `Zona aproximada a ${formatDistance(job.distanceKm)} de vos`
                : 'Zona aproximada (activá tu ubicación para ver la distancia)'}
          </AppText>
        </View>
        {job.assignedToMe && job.addressNote ? (
          <AppText color={Palette.muted}>Referencia: {job.addressNote}</AppText>
        ) : null}
        {!job.assignedToMe ? (
          <AppText variant="caption">La dirección exacta se comparte solo si el cliente elige tu oferta.</AppText>
        ) : null}
      </Card>

      {job.assignedToMe && job.status === 'assigned' ? (
        <View style={styles.section}>
          <Card accent>
            <AppText variant="title">¡Te eligieron!</AppText>
            {myOffer ? (
              <AppText color={Palette.muted}>
                {formatPrice(myOffer.price)} en efectivo.
                {notStarted ? '' : ` Llegada ${formatArrival(myOffer.arrivalAt)}.`}
              </AppText>
            ) : null}
          </Card>
          {notStarted && job.plan ? (
            <TripPlanCard requestId={job.id} clientName={job.client.name} plan={job.plan} />
          ) : (
            <LiveShareCard requestId={job.id} clientName={job.client.name} live={tracking?.live ?? null} />
          )}
          {job.plan?.arrivedAt ? <FinishJobCard requestId={job.id} clientName={job.client.name} plan={job.plan} /> : null}
          <Button
            label="Abrir chat"
            variant={notStarted ? 'secondary' : 'primary'}
            icon="message-text-outline"
            onPress={() => router.push(`/chat/${job.id}`)}
          />
          <Button
            label="Ver mapa"
            variant={notStarted ? 'outline' : 'secondary'}
            icon="map-outline"
            onPress={() => router.push(`/map/${job.id}`)}
          />
        </View>
      ) : null}

      {job.assignedToMe && job.status === 'completed' ? (
        <Card>
          <AppText variant="heading">Trabajo terminado</AppText>
          <Button label="Ver conversación" variant="outline" compact onPress={() => router.push(`/chat/${job.id}`)} />
        </Card>
      ) : null}

      {!job.assignedToMe && myOffer && myOffer.status !== 'pending' ? (
        <Card>
          <OfferStatusPill status={myOffer.status} />
          <AppText color={Palette.muted}>
            {myOffer.status === 'released'
              ? `${firstName(job.client.name)} canceló con vos: no iniciaste el viaje a tiempo o no le servía el nuevo horario. El pedido volvió a recibir ofertas de otros prestadores.`
              : myOffer.status === 'expired' && job.status === 'open'
                ? 'Caducó porque se superponía con un trabajo que te aceptaron. Si te da el tiempo para un horario más tarde, podés mandar una oferta nueva.'
                : myOffer.status === 'expired'
                  ? 'Caducó porque se superponía con un trabajo que te aceptaron.'
                  : myOffer.status === 'rejected' && job.status === 'open'
                ? 'El pedido volvió a buscar prestadores: podés mandar una oferta nueva.'
                : myOffer.status === 'rejected'
                  ? 'El cliente eligió otra oferta o canceló el pedido.'
                  : 'Retiraste tu oferta.'}
          </AppText>
        </Card>
      ) : null}

      {myOffer && myOffer.status === 'pending' && !editing ? (
        <View style={styles.section}>
          <Card accent>
            <OfferStatusPill status="pending" />
            <AppText variant="price">{formatPrice(myOffer.price)}</AppText>
            <AppText variant="label">Llegada {formatArrival(myOffer.arrivalAt)}</AppText>
            {myOffer.note ? <AppText color={Palette.muted}>“{myOffer.note}”</AppText> : null}
          </Card>
          <AppText variant="caption">
            {job.offersCount > 1
              ? `El cliente está comparando ${job.offersCount} ofertas.`
              : 'Sos el primero en ofertar.'}{' '}
            Te avisamos cuando decida.
          </AppText>
          <Button label="Modificar oferta" variant="secondary" onPress={startEditing} />
          <Button label="Retirar oferta" variant="danger" onPress={withdrawOffer} loading={withdraw.pending} />
        </View>
      ) : null}

      {showForm ? (
        <View style={styles.section}>
          <AppText variant="title">{editing ? 'Modificar oferta' : 'Tu oferta'}</AppText>
          <LocationCard compact reason="Se comparte con el cliente solo si acepta tu oferta, para que vea cuándo llegás." />
          <TextField
            label="Precio total (efectivo)"
            prefix="$"
            value={price}
            onChangeText={(v) => setPrice(v.replace(/\D/g, '').slice(0, 8))}
            keyboardType="number-pad"
            placeholder={`${min} a ${max}`}
            error={fields?.price}
            hint="Incluí mano de obra y materiales si los llevás."
          />
          <ArrivalPicker
            label="¿A qué hora llegás?"
            hint="Es tu horario comprometido. Si no iniciás el viaje a tiempo, le avisamos al cliente y te pedimos que lo reprogrames."
            value={arrival}
            onChange={setArrival}
            error={fields?.arrivalAt}
            travelMinutes={job.distanceKm !== null ? travelMinutesForKm(job.distanceKm) : null}
          />
          <TextField
            label="Comentario (opcional)"
            value={note}
            onChangeText={setNote}
            placeholder="Ej: tengo los repuestos en la camioneta"
            maxLength={LIMITS.offerNoteMax}
            error={fields?.note}
          />
          {formError ? (
            <View style={styles.error} accessibilityLiveRegion="assertive">
              <AppText color={Palette.danger}>{formError}</AppText>
            </View>
          ) : null}
          <Button label={editing ? 'Guardar cambios' : 'Enviar oferta'} onPress={submit} loading={offer.pending} />
          {editing ? <Button label="Descartar cambios" variant="ghost" onPress={() => setEditing(false)} /> : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  flex: { flex: 1 },
  section: { gap: Spacing.md, marginTop: Spacing.sm },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  error: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
