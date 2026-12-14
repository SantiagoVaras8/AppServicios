import type { GeoPoint, TrackPoint } from '@/lib/types';

/** Ubicación por defecto de la demo (Obelisco, CABA) si el usuario no comparte la suya. */
export const DEFAULT_LOCATION: GeoPoint = { latitude: -34.6037, longitude: -58.3816 };

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

export function distanceKm(a: GeoPoint, b: GeoPoint) {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Redondea a una grilla de ~1 km para no exponer la dirección exacta. */
export function approximate(point: GeoPoint): GeoPoint {
  return {
    latitude: Math.round(point.latitude * 100) / 100,
    longitude: Math.round(point.longitude * 100) / 100,
  };
}

/** Punto a `km` kilómetros en dirección `bearingDeg` (0 = norte). */
export function offsetPoint(point: GeoPoint, km: number, bearingDeg: number): GeoPoint {
  const d = km / EARTH_RADIUS_KM;
  const brng = toRad(bearingDeg);
  const lat1 = toRad(point.latitude);
  const lon1 = toRad(point.longitude);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng));
  const lon2 =
    lon1 +
    Math.atan2(Math.sin(brng) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { latitude: toDeg(lat2), longitude: toDeg(lon2) };
}

export function formatDistance(km: number) {
  if (km < 1) return `${Math.max(100, Math.round((km * 1000) / 100) * 100)} m`;
  return `${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km`;
}

export function isValidPoint(p: unknown): p is GeoPoint {
  if (!p || typeof p !== 'object') return false;
  const { latitude, longitude } = p as GeoPoint;
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

/** Rumbo de a hacia b en grados (0 = norte, 90 = este). */
export function bearingDeg(a: GeoPoint, b: GeoPoint) {
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

const DEFAULT_SPEED_KMH = 25;
/** Nunca se estima menos que esto: salir, subir al vehículo, estacionar. */
const MIN_TRAVEL_MINUTES = 5;
/** Sin ubicación del prestador se supone media hora de viaje. */
export const DEFAULT_TRAVEL_MINUTES = 30;
/** Tope de velocidad urbana para el cálculo: evita estimaciones optimistas por un tramo rápido. */
const MAX_SPEED_KMH = 60;
const ROAD_FACTOR = 1.3;

/**
 * Minutos estimados de llegada. Usa la velocidad observada en el último minuto
 * del recorrido; si el prestador está quieto o hay pocos datos, una velocidad urbana típica.
 */
export function estimateEtaMinutes(trail: TrackPoint[], destination: GeoPoint) {
  const last = trail[trail.length - 1];
  if (!last) return null;
  const remainingKm = distanceKm(last, destination) * ROAD_FACTOR;
  const recent = trail.filter((p) => last.t - p.t <= 60_000);
  let speed = DEFAULT_SPEED_KMH;
  if (recent.length >= 2) {
    let km = 0;
    for (let i = 1; i < recent.length; i++) km += distanceKm(recent[i - 1], recent[i]);
    const hours = (last.t - recent[0].t) / 3_600_000;
    const observed = hours > 0 ? km / hours : 0;
    if (observed > 5) speed = Math.min(observed, MAX_SPEED_KMH);
  }
  return Math.max(1, Math.round((remainingKm / speed) * 60));
}

/** Minutos de viaje para una distancia en línea recta, a velocidad urbana típica. */
export function travelMinutesForKm(km: number) {
  return Math.max(MIN_TRAVEL_MINUTES, Math.ceil(((km * ROAD_FACTOR) / DEFAULT_SPEED_KMH) * 60));
}

/** Minutos de viaje estimados entre dos puntos (antes de salir, sin datos en vivo). */
export function estimateTravelMinutes(from: GeoPoint | null | undefined, to: GeoPoint) {
  return from ? travelMinutesForKm(distanceKm(from, to)) : DEFAULT_TRAVEL_MINUTES;
}

/** `count` puntos equidistantes a lo largo de un recorrido (el último es el destino). */
export function pointsAlong(path: GeoPoint[], count: number): GeoPoint[] {
  const legs = path.slice(1).map((p, i) => distanceKm(path[i], p));
  const total = legs.reduce((sum, leg) => sum + leg, 0);
  if (total === 0 || count < 1) return [path[path.length - 1]];
  const out: GeoPoint[] = [];
  for (let k = 1; k <= count; k++) {
    let target = (total * k) / count;
    let i = 0;
    while (i < legs.length - 1 && target > legs[i]) {
      target -= legs[i];
      i++;
    }
    const f = legs[i] === 0 ? 1 : Math.min(1, target / legs[i]);
    const a = path[i];
    const b = path[i + 1];
    out.push({
      latitude: a.latitude + (b.latitude - a.latitude) * f,
      longitude: a.longitude + (b.longitude - a.longitude) * f,
    });
  }
  return out;
}
