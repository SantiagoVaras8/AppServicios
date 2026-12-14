import { estimateTravelMinutes } from '@/lib/geo';
import type { Offer, ServiceRequest, TripState } from '@/lib/types';

import { db, getById } from './db';

/**
 * Puntualidad del prestador elegido.
 *
 * El horario de la oferta es el horario comprometido. Con la distancia hasta el cliente se estima
 * el tiempo de viaje, y de ahí la hora límite para salir:
 *
 *     salir antes de = horario comprometido − tiempo de viaje
 *
 * Si llega esa hora y no inició el viaje, ya no llega a horario: se avisa al cliente que se
 * reprograma y al prestador que elija un horario nuevo.
 */

/** Margen después de aceptar (o reprogramar) antes de avisar: tiempo para leer y tocar "Iniciar viaje". */
export const LATE_GRACE_MS = 2 * 60_000;
/** Cada cuánto se le recuerda al prestador que reprograme si no hace nada. */
export const REMIND_EVERY_MS = 10 * 60_000;
/**
 * Desde que llega, recién a los 15 minutos puede marcar el trabajo como terminado:
 * ningún trabajo real dura menos, y evita que se marque "terminado" apenas llega.
 */
export const MIN_WORK_MS = 15 * 60_000;
/**
 * Inició el viaje pero no llega: pasados 45 minutos del horario comprometido sin llegar, el cliente
 * puede cancelar con él y volver a recibir ofertas (si no, el pedido quedaría en curso para siempre).
 */
export const NO_SHOW_GRACE_MS = 45 * 60_000;

/** Estado inicial del viaje al aceptar una oferta. */
export function newTrip(now: number): TripState {
  return {
    assignedAt: now,
    startedAt: null,
    lateNoticeAt: null,
    remindedAt: null,
    overdueNoticeAt: null,
    reschedules: 0,
    rescheduledAt: null,
  };
}

/**
 * Viaje de un pedido asignado. Los pedidos aceptados antes de existir "Iniciar viaje"
 * compartían la ubicación desde el principio: se los toma como viaje ya iniciado.
 */
export function tripOf(request: ServiceRequest): TripState | null {
  if (request.trip) return request.trip;
  if (!request.providerId) return null;
  return { ...newTrip(request.updatedAt), startedAt: request.updatedAt };
}

/** Hora de llegada: la guardada en el viaje o, en viajes anteriores a este campo, la del seguimiento. */
export function arrivedAtOf(request: ServiceRequest): number | null {
  return request.trip?.arrivedAt ?? getById(db.read().tracking, request.id)?.arrivedAt ?? null;
}

export function acceptedOfferOf(request: ServiceRequest): Offer | undefined {
  return request.acceptedOfferId ? getById(db.read().offers, request.acceptedOfferId) : undefined;
}

/** Lo que cliente y prestador ven del viaje mientras el trabajo está asignado. */
export type TripPlan = {
  /** Horario comprometido de llegada */
  arrivalAt: number;
  startedAt: number | null;
  /** Minutos de viaje estimados desde la última ubicación conocida del prestador */
  travelMinutes: number;
  /** Hora límite para salir y llegar a horario */
  departBy: number;
  /** No salió a tiempo: ya se avisó a ambos que se reprograma */
  late: boolean;
  /** Pasó el horario comprometido y todavía no salió */
  overdue: boolean;
  reschedules: number;
  /** Inició el viaje, pasaron 45 min del horario y no llegó (o marcó "Llegué" sin GPS que lo confirme) */
  noShow: boolean;
  /** El cliente puede cancelar con este prestador y volver a recibir ofertas */
  canRelease: boolean;
  /** Cuándo llegó a lo del cliente (null si todavía no llegó) */
  arrivedAt: number | null;
  /** Desde cuándo el prestador puede marcar el trabajo como terminado (null si todavía no llegó) */
  canCompleteAt: number | null;
};

/** Última ubicación conocida del prestador; si no hay, la que tenía al ofertar. */
function providerLocationOf(request: ServiceRequest, offer: Offer) {
  const provider = request.providerId ? getById(db.read().users, request.providerId) : undefined;
  return provider?.location ?? offer.providerLocation;
}

export function planFor(request: ServiceRequest, now = Date.now()): TripPlan | null {
  if (request.status !== 'assigned') return null;
  const trip = tripOf(request);
  const offer = acceptedOfferOf(request);
  if (!trip || !offer) return null;
  const travelMinutes = estimateTravelMinutes(providerLocationOf(request, offer), request.location);
  const notStarted = !trip.startedAt;
  const overdue = notStarted && now >= offer.arrivalAt;
  const arrivedAt = arrivedAtOf(request);
  // Una llegada marcada a mano sin GPS que la confirme no impide cancelar: si no, alcanzaría con
  // apagar el GPS y tocar "Llegué" para retener al cliente hasta el cierre automático.
  const unconfirmedArrival = arrivedAt === null || trip.arrivalMethod === 'manual';
  const noShow = !notStarted && unconfirmedArrival && now >= offer.arrivalAt + NO_SHOW_GRACE_MS;
  return {
    arrivalAt: offer.arrivalAt,
    startedAt: trip.startedAt,
    travelMinutes,
    departBy: offer.arrivalAt - travelMinutes * 60_000,
    late: notStarted && !!trip.lateNoticeAt,
    overdue,
    reschedules: trip.reschedules,
    noShow,
    canRelease: (notStarted && (trip.reschedules > 0 || overdue)) || noShow,
    arrivedAt,
    canCompleteAt: arrivedAt !== null ? arrivedAt + MIN_WORK_MS : null,
  };
}

/** Desde cuándo corresponde avisar que no llega (con margen tras aceptar o reprogramar). */
export function lateNoticeDue(trip: TripState, plan: TripPlan) {
  const since = Math.max(trip.assignedAt, trip.rescheduledAt ?? 0);
  return Math.max(plan.departBy, since + LATE_GRACE_MS);
}
