import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { distanceKm } from '@/lib/geo';
import type { GeoPoint } from '@/lib/types';

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((value) => {
    reduceMotion = value;
  })
  .catch(() => {});

/** Saltos más grandes que esto no se animan (primer punto, reconexión). */
const MAX_GLIDE_KM = 2;

/**
 * Mueve un punto suavemente hacia su nuevo valor, como el autito en las apps de viajes:
 * las ubicaciones llegan cada pocos segundos y el ícono se desliza entre una y otra.
 */
export function useGlide(target: GeoPoint | null, durationMs = 1_200): GeoPoint | null {
  const [shown, setShown] = useState<GeoPoint | null>(target);
  const lastRef = useRef<GeoPoint | null>(target);
  const lat = target?.latitude;
  const lon = target?.longitude;

  useEffect(() => {
    const to = lat !== undefined && lon !== undefined ? { latitude: lat, longitude: lon } : null;
    const from = lastRef.current;
    let frame = 0;

    const jump = () => {
      lastRef.current = to;
      setShown(to);
    };

    if (!to || !from || reduceMotion || distanceKm(from, to) > MAX_GLIDE_KM) {
      frame = requestAnimationFrame(jump);
      return () => cancelAnimationFrame(frame);
    }

    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / durationMs);
      const eased = 1 - (1 - t) ** 2;
      const point = {
        latitude: from.latitude + (to.latitude - from.latitude) * eased,
        longitude: from.longitude + (to.longitude - from.longitude) * eased,
      };
      lastRef.current = point;
      setShown(point);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [lat, lon, durationMs]);

  return shown;
}
