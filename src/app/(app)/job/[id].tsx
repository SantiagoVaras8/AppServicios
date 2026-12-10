import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LiveShareCard } from '@/components/live-share-card';
import { LocationCard } from '@/components/location-card';
import { ServiceIcon } from '@/components/service-icon';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { OfferStatusPill, RequestStatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { getCategory, serviceLabel } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { formatArrival, formatPrice, formatRelative, formatTime } from '@/lib/format';
import { formatDistance } from '@/lib/geo';
import { LIMITS } from '@/lib/validation';
import { useSession } from '@/providers/auth-provider';

const QUICK_TIMES = [30, 45, 60, 90, 120, 180];

function quickLabel(min: number) {
  if (min < 60) return `En ${min} min`;
  const h = min / 60;
  return `En ${h % 1 === 0 ? h : h.toFixed(1).replace('.', ',')} h`;
}

/** "18:30" -> próxima ocurrencia de esa hora (hoy o mañana). */
function parseTime(value: string): number | null {
  const match = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  const d = new Date();
  d.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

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
  const [quick, setQuick] = useState<number | null>(60);
  const [customTime, setCustomTime] = useState('');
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
  const canOffer = job.status === 'open' && (!myOffer || myOffer.status !== 'accepted');
  const showForm = canOffer && (!myOffer || myOffer.status !== 'pending' || editing);
  const [min, max] = getCategory(job.category).priceRange;

  function startEditing() {
    if (myOffer) {
      setPrice(String(myOffer.price));
      setNote(myOffer.note);
      setQuick(null);
      setCustomTime(formatTime(myOffer.arrivalAt));
    }
    setEditing(true);
  }

  async function submit() {
    setLocalError(null);
    const amount = Number(price.replace(/\D/g, ''));
    const arrivalAt = customTime.trim() ? parseTime(customTime) : quick ? Date.now() + quick * 60_000 : null;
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
                {formatPrice(myOffer.price)} en efectivo. Llegada {formatArrival(myOffer.arrivalAt)}.
              </AppText>
            ) : null}
          </Card>
          <LiveShareCard requestId={job.id} clientName={job.client.name} live={tracking?.live ?? null} />
          <Button label="Abrir chat" icon="message-text-outline" onPress={() => router.push(`/chat/${job.id}`)} />
          <Button label="Ver mapa" variant="secondary" icon="map-outline" onPress={() => router.push(`/map/${job.id}`)} />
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
            {myOffer.status === 'rejected'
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
          <View style={styles.block}>
            <AppText variant="label">¿Cuándo podés ir?</AppText>
            <View style={styles.chips}>
              {QUICK_TIMES.map((m) => (
                <Chip
                  key={m}
                  role="radio"
                  icon="clock-outline"
                  label={quickLabel(m)}
                  selected={quick === m && !customTime}
                  onPress={() => {
                    setQuick(m);
                    setCustomTime('');
                  }}
                />
              ))}
            </View>
            <TextField
              label="O elegí una hora"
              value={customTime}
              onChangeText={setCustomTime}
              placeholder="18:30"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              error={fields?.arrivalAt}
            />
          </View>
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
  block: { gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  error: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
