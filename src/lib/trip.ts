import { STALE_AFTER_MS, type LiveInfo } from '@/lib/backend';

/** Etapas del viaje del prestador hacia el cliente. */
export type TripStage = 'not_started' | 'starting' | 'on_the_way' | 'arriving' | 'arrived';

const ARRIVING_KM = 0.3;

/**
 * not_started: todavía no tocó "Iniciar viaje" (el cliente no ve su ubicación).
 * starting: inició el viaje pero todavía no llegó su primera ubicación.
 */
export function tripStage(live: LiveInfo | null, startedAt: number | null | undefined): TripStage {
  if (live?.arrivedAt) return 'arrived';
  if (!startedAt) return 'not_started';
  if (!live) return 'starting';
  if (live.distanceKm <= ARRIVING_KM) return 'arriving';
  return 'on_the_way';
}

/** Hace rato que no llega una ubicación nueva (sin señal, app cerrada, etc.). */
export function isStale(live: LiveInfo | null, now: number) {
  return !!live && !live.arrivedAt && now - live.updatedAt > STALE_AFTER_MS;
}
