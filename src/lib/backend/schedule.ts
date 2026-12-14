import { estimateTravelMinutes } from '@/lib/geo';
import type { GeoPoint, Offer, UserRecord } from '@/lib/types';

import { db, getById } from './db';

/**
 * Agenda del prestador.
 *
 * Cada trabajo aceptado ocupa una franja: desde que sale hacia el cliente hasta 40 minutos después
 * del horario de llegada. Si el prestador marca el trabajo como terminado antes, la franja se libera.
 *
 * - Una oferta nueva no puede caer en una franja ocupada: entre un trabajo y otro tiene que darle el
 *   tiempo para terminar (40 min) y viajar de un cliente al otro.
 * - Al aceptarle una oferta, sus otras ofertas pendientes que ya no le dan los tiempos caducan.
 * - Mientras está por salir o trabajando no le llegan pedidos nuevos (ver `pauseUntil`).
 */

/** Tiempo que se reserva en lo del cliente desde el horario de llegada. */
export const JOB_BLOCK_MS = 40 * 60_000;
/** Deja de recibir pedidos este tiempo antes de llegar (o antes, si el viaje es más largo). */
export const PAUSE_BEFORE_MS = 60 * 60_000;

export type Commitment = {
  requestId: string;
  location: GeoPoint;
  arrivalAt: number;
  /** Hasta cuándo está ocupado en lo del cliente */
  endsAt: number;
};

/** Trabajos aceptados que todavía no terminaron, ordenados por horario. */
export function commitmentsOf(providerId: string, excludeRequestId?: string): Commitment[] {
  const { requests, offers } = db.read();
  const out: Commitment[] = [];
  for (const r of Object.values(requests)) {
    if (r.providerId !== providerId || r.status !== 'assigned' || r.id === excludeRequestId) continue;
    const offer = getById(offers, r.acceptedOfferId);
    if (!offer) continue;
    out.push({ requestId: r.id, location: r.location, arrivalAt: offer.arrivalAt, endsAt: offer.arrivalAt + JOB_BLOCK_MS });
  }
  return out.sort((a, b) => a.arrivalAt - b.arrivalAt);
}

const travelMs = (from: GeoPoint | null | undefined, to: GeoPoint) => estimateTravelMinutes(from, to) * 60_000;

export type Slot = { location: GeoPoint; arrivalAt: number };

/** El trabajo con el que choca este horario, o null si entra en la agenda. */
function conflictWith(commitments: Commitment[], slot: Slot) {
  for (const c of commitments) {
    // Termina el trabajo aceptado y le da el tiempo de viajar al nuevo...
    const fitsAfter = slot.arrivalAt >= c.endsAt + travelMs(c.location, slot.location);
    // ...o termina el nuevo y llega al aceptado a horario.
    const fitsBefore = slot.arrivalAt + JOB_BLOCK_MS + travelMs(slot.location, c.location) <= c.arrivalAt;
    if (!fitsAfter && !fitsBefore) return c;
  }
  return null;
}

export type ScheduleConflict = {
  commitment: Commitment;
  /** Primer horario de llegada que sí entra después de sus trabajos aceptados */
  freeFrom: number;
};

export function scheduleConflict(providerId: string, slot: Slot, excludeRequestId?: string): ScheduleConflict | null {
  const commitments = commitmentsOf(providerId, excludeRequestId);
  const first = conflictWith(commitments, slot);
  if (!first) return null;
  // Busca el primer horario libre (puede tener varios trabajos seguidos).
  let freeFrom = slot.arrivalAt;
  for (let guard = 0; guard <= commitments.length; guard++) {
    const c = conflictWith(commitments, { location: slot.location, arrivalAt: freeFrom });
    if (!c) break;
    freeFrom = c.endsAt + travelMs(c.location, slot.location);
  }
  return { commitment: first, freeFrom: Math.ceil(freeFrom / 60_000) * 60_000 };
}

/**
 * Hasta cuándo no le llegan pedidos nuevos: desde una hora antes de llegar (o desde que tiene que
 * salir, si el viaje es más largo) hasta 40 minutos después de llegar. Para un trabajo inmediato,
 * eso es desde que se lo aceptan. Trabajos encadenados extienden la pausa.
 */
export function pauseUntil(user: UserRecord, now = Date.now()): number | null {
  let until: number | null = null;
  for (const c of commitmentsOf(user.id)) {
    if (c.endsAt <= now) continue;
    const start = c.arrivalAt - Math.max(PAUSE_BEFORE_MS, travelMs(user.location, c.location));
    if (start <= now || (until !== null && start <= until)) until = Math.max(until ?? 0, c.endsAt);
  }
  return until;
}

/** Ofertas pendientes del prestador que ya no le dan los tiempos con sus trabajos aceptados. */
export function conflictingPendingOffers(providerId: string): Offer[] {
  const { requests, offers } = db.read();
  const commitments = commitmentsOf(providerId);
  if (!commitments.length) return [];
  return Object.values(offers).filter((o) => {
    if (o.providerId !== providerId || o.status !== 'pending') return false;
    const request = getById(requests, o.requestId);
    if (!request) return false;
    return !!conflictWith(commitments, { location: request.location, arrivalAt: o.arrivalAt });
  });
}
