import { firstName } from '@/lib/format';
import { bearingDeg, distanceKm, estimateEtaMinutes, isValidPoint } from '@/lib/geo';
import type { GeoPoint, LiveTrackingRecord, PublicProfile, ServiceRequest, UserRecord } from '@/lib/types';

import { requireMember as requireActor, toPublicProfile } from './auth';
import { addSystemMessage } from './chat';
import { db, getById } from './db';
import { ApiError } from './errors';
import { pushNotification } from './notifications';
import { planFor, tripOf, type TripPlan } from './trip-plan';

/**
 * Seguimiento en vivo "tipo Uber": cuando el prestador elegido toca "Iniciar viaje",
 * comparte su ubicación y el cliente lo ve acercarse.
 *
 * Reglas (las mismas que aplicaría el servidor):
 * - Solo el prestador elegido puede publicar ubicación, solo con el pedido en curso y el viaje iniciado.
 * - Antes de iniciar el viaje el cliente no ve nada de la ubicación del prestador.
 * - Solo el cliente y el prestador de ese pedido pueden leerla.
 * - Al terminar el trabajo el recorrido se borra.
 */

/** Actualizaciones más seguidas que esto se ignoran (protege batería y base). */
const MIN_INTERVAL_MS = 1_000;
/** Un salto que implique ir más rápido que esto se descarta (GPS falso o error). */
const MAX_SPEED_KMH = 180;
/** Margen por el error normal del GPS, que "salta" unos metros sin moverse. */
const GPS_NOISE_KM = 0.1;
/** El prestador tiene que estar razonablemente cerca del trabajo. */
const MAX_DISTANCE_FROM_JOB_KM = 150;
const TRAIL_MAX_POINTS = 60;
const ARRIVAL_RADIUS_KM = 0.1;
/** "Llegué" a mano: si el GPS reciente lo ubica más lejos que esto, no se acepta. */
const MANUAL_ARRIVAL_MAX_KM = 0.5;
/** Un punto GPS más viejo que esto ya no sirve para confirmar ni para desmentir la llegada. */
const GPS_FRESH_MS = 2 * 60_000;
/** Sin noticias del prestador en este tiempo, la UI lo marca como desactualizado. */
export const STALE_AFTER_MS = 60_000;

const notFound = () => new ApiError('No encontramos ese pedido.', 'not_found');

function profileOf(userId: string): PublicProfile {
  const user = db.read().users[userId];
  if (!user) return { id: userId, name: 'Usuario', isProvider: false, trades: [], jobsDone: 0 };
  return toPublicProfile(user);
}

/** ~1 m de precisión alcanza: no guardamos más de lo necesario. */
function roundPoint(p: GeoPoint): GeoPoint {
  return {
    latitude: Math.round(p.latitude * 1e5) / 1e5,
    longitude: Math.round(p.longitude * 1e5) / 1e5,
  };
}

/** Pedido en curso asignado a este prestador; para cualquier otro, "no encontrado". */
function getMyDelivery(actor: UserRecord, requestId: string): ServiceRequest {
  const request = getById(db.read().requests, requestId);
  if (!request || !request.providerId || request.providerId !== actor.id) throw notFound();
  if (request.status !== 'assigned') {
    throw new ApiError('Este trabajo ya no está en curso: dejamos de compartir tu ubicación.', 'conflict');
  }
  if (!tripOf(request)?.startedAt) {
    throw new ApiError('Iniciá el viaje para compartir tu ubicación con el cliente.', 'conflict');
  }
  return request;
}

function markArrival(request: ServiceRequest, actor: UserRecord, now: number, method: 'gps' | 'manual') {
  // Queda registrado en el viaje (el seguimiento se borra al terminar): de acá cuentan los 15 min.
  db.write((s) => {
    const r = s.requests[request.id];
    const trip = tripOf(r);
    if (trip && !trip.arrivedAt) r.trip = { ...trip, arrivedAt: now, arrivalMethod: method };
  });
  const name = firstName(actor.name);
  pushNotification(request.clientId, {
    kind: 'provider_arrived',
    title: `${name} llegó`,
    // Sin GPS que lo confirme, el cliente lo sabe: si no es cierto, puede avisar o denunciar.
    body: method === 'gps' ? 'Tu prestador está en la puerta.' : `${name} avisó que está en la puerta. Si no es así, escribile por el chat.`,
    requestId: request.id,
  });
  addSystemMessage(
    request.id,
    method === 'gps' ? `${name} llegó a la dirección.` : `${name} avisó que llegó (sin ubicación GPS que lo confirme).`,
  );
}

export type LivePointInput = { latitude: number; longitude: number; heading?: number | null };

export function shareLiveLocationAs(actor: UserRecord, requestId: string, input: LivePointInput) {
  const request = getMyDelivery(actor, requestId);
  if (!isValidPoint(input)) throw new ApiError('Ubicación inválida.', 'invalid');
  const point = roundPoint(input);

  if (distanceKm(point, request.location) > MAX_DISTANCE_FROM_JOB_KM) {
    throw new ApiError('Tu ubicación está demasiado lejos del trabajo.', 'invalid');
  }

  const now = Date.now();
  const existing = getById(db.read().tracking, request.id);
  if (existing && now - existing.updatedAt < MIN_INTERVAL_MS) return existing;

  if (existing) {
    // Lo máximo que pudo moverse desde el último punto aceptado. Como se mide contra ese punto,
    // si el GPS se corrige de golpe el margen crece con el tiempo y el seguimiento se recupera solo.
    const hours = (now - existing.updatedAt) / 3_600_000;
    if (distanceKm(existing.location, point) > GPS_NOISE_KM + MAX_SPEED_KMH * hours) {
      throw new ApiError('Descartamos una ubicación imposible (salto demasiado grande).', 'invalid');
    }
  }

  let heading: number | null = existing?.heading ?? null;
  if (typeof input.heading === 'number' && Number.isFinite(input.heading) && input.heading >= 0) {
    heading = input.heading % 360;
  } else if (existing && distanceKm(existing.location, point) > 0.005) {
    heading = bearingDeg(existing.location, point);
  }

  const arrivedNow = !existing?.arrivedAt && distanceKm(point, request.location) <= ARRIVAL_RADIUS_KM;

  const record = db.write((s) => {
    const trail = [...(existing?.trail ?? []), { ...point, t: now }].slice(-TRAIL_MAX_POINTS);
    const next: LiveTrackingRecord = {
      requestId: request.id,
      providerId: actor.id,
      location: point,
      heading: heading === null ? null : Math.round(heading),
      updatedAt: now,
      trail,
      arrivedAt: existing?.arrivedAt ?? (arrivedNow ? now : null),
    };
    s.tracking[request.id] = next;
    return next;
  });

  if (arrivedNow) markArrival(request, actor, now, 'gps');
  return record;
}

export function shareLiveLocation(token: string | null, requestId: string, input: LivePointInput) {
  return shareLiveLocationAs(requireActor(token), requestId, input);
}

/** El prestador avisa a mano que llegó (si el GPS no lo detectó). */
export function markArrivedAs(actor: UserRecord, requestId: string) {
  const request = getMyDelivery(actor, requestId);
  const existing = getById(db.read().tracking, request.id);
  if (existing?.arrivedAt) return existing;
  const now = Date.now();
  // Si su propio GPS reciente lo ubica lejos, no puede decir que llegó (y empezar a contar los 15 min).
  const fresh = !!existing && now - existing.updatedAt < GPS_FRESH_MS;
  if (fresh) {
    const km = distanceKm(existing.location, request.location);
    if (km > MANUAL_ARRIVAL_MAX_KM) {
      throw new ApiError(
        `Tu ubicación te marca a ${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km de la dirección. Cuando estés en la puerta se marca sola.`,
        'conflict',
      );
    }
  }
  const record = db.write((s) => {
    const next: LiveTrackingRecord = existing
      ? { ...existing, arrivedAt: now }
      : {
          requestId: request.id,
          providerId: actor.id,
          // Sin datos de GPS: si avisa que llegó, está en la dirección del cliente.
          location: request.location,
          heading: null,
          updatedAt: now,
          trail: [],
          arrivedAt: now,
        };
    s.tracking[request.id] = next;
    return next;
  });
  markArrival(request, actor, now, fresh ? 'gps' : 'manual');
  return record;
}

export function markArrived(token: string | null, requestId: string) {
  return markArrivedAs(requireActor(token), requestId);
}

/** Trabajos para los que este prestador tiene que compartir su ubicación ahora (viaje iniciado, sin llegar). */
export function listActiveDeliveries(token: string | null) {
  const actor = requireActor(token);
  const { requests, tracking } = db.read();
  return Object.values(requests)
    .filter((r) => r.providerId === actor.id && r.status === 'assigned' && !!tripOf(r)?.startedAt)
    .filter((r) => !getById(tracking, r.id)?.arrivedAt)
    .map((r) => r.id)
    .sort();
}

export function clearTracking(requestId: string) {
  if (!getById(db.read().tracking, requestId)) return;
  db.write((s) => {
    delete s.tracking[requestId];
  });
}

/* ------------------------------------------------------------------ */
/* Lectura (cliente y prestador del pedido)                            */
/* ------------------------------------------------------------------ */

export type LiveInfo = {
  location: GeoPoint;
  heading: number | null;
  updatedAt: number;
  trail: GeoPoint[];
  arrivedAt: number | null;
  /** Distancia en línea recta hasta el cliente */
  distanceKm: number;
  etaMinutes: number | null;
};

export type Tracking = {
  request: ServiceRequest;
  role: 'client' | 'provider';
  client: PublicProfile;
  provider: PublicProfile;
  clientLocation: GeoPoint;
  /** Ubicación del prestador: solo en vivo, desde que inicia el viaje. Antes, null. */
  providerLocation: GeoPoint | null;
  live: LiveInfo | null;
  /** Horario comprometido de llegada */
  arrivalAt: number | null;
  price: number | null;
  /** Viaje: si salió, hora límite para salir, atrasos */
  plan: TripPlan | null;
};

export function getTracking(token: string | null, requestId: string): Tracking {
  const actor = requireActor(token);
  const request = getById(db.read().requests, requestId);
  if (!request) throw notFound();
  const isClient = request.clientId === actor.id;
  const isProvider = !!request.providerId && request.providerId === actor.id;
  if (!isClient && !isProvider) throw notFound();
  if (!request.providerId || request.status !== 'assigned') {
    throw new ApiError('El mapa solo está disponible mientras el trabajo está en curso.', 'conflict');
  }

  const { offers, tracking } = db.read();
  const offer = request.acceptedOfferId ? getById(offers, request.acceptedOfferId) : undefined;
  const plan = planFor(request);
  // Sin viaje iniciado no se expone ninguna ubicación del prestador.
  const record = plan?.startedAt ? getById(tracking, request.id) : undefined;

  const live: LiveInfo | null = record
    ? {
        location: record.location,
        heading: record.heading,
        updatedAt: record.updatedAt,
        trail: record.trail.map(({ latitude, longitude }) => ({ latitude, longitude })),
        arrivedAt: record.arrivedAt,
        distanceKm: distanceKm(record.location, request.location),
        etaMinutes: record.arrivedAt ? 0 : estimateEtaMinutes(record.trail, request.location),
      }
    : null;

  return {
    request,
    role: isClient ? 'client' : 'provider',
    client: profileOf(request.clientId),
    provider: profileOf(request.providerId),
    clientLocation: request.location,
    providerLocation: live?.location ?? null,
    live,
    arrivalAt: offer?.arrivalAt ?? null,
    price: offer?.price ?? null,
    plan,
  };
}
