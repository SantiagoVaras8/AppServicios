import { STALE_AFTER_MS, type LiveInfo } from '@/lib/backend';

/** Etapas del viaje del prestador hacia el cliente. */
export type TripStage = 'waiting' | 'on_the_way' | 'arriving' | 'arrived';

const ARRIVING_KM = 0.3;

export function tripStage(live: LiveInfo | null): TripStage {
  if (!live) return 'waiting';
  if (live.arrivedAt) return 'arrived';
  if (live.distanceKm <= ARRIVING_KM) return 'arriving';
  return 'on_the_way';
}

/** Hace rato que no llega una ubicación nueva (sin señal, app cerrada, etc.). */
export function isStale(live: LiveInfo | null, now: number) {
  return !!live && !live.arrivedAt && now - live.updatedAt > STALE_AFTER_MS;
}
