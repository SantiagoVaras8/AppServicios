import * as Location from 'expo-location';
import { useEffect } from 'react';

import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { liveSharing, useLiveSharing } from '@/lib/live-sharing';
import { useAuth } from '@/providers/auth-provider';

/**
 * Sin interfaz. Mientras el usuario tenga un trabajo aceptado en camino, sigue el GPS
 * y publica su ubicación para que el cliente lo vea acercarse.
 * Se detiene solo al llegar, al terminar el trabajo o al cerrar sesión.
 *
 * Usa el permiso "mientras se usa la app": con la app en segundo plano el sistema
 * deja de entregar ubicaciones (para eso haría falta el permiso "siempre" y un dev build).
 */
export function LiveLocationSharer() {
  const { token } = useAuth();
  const { data: active } = useQuery(api.listActiveDeliveries);
  const { attempt } = useLiveSharing();
  const key = active?.join(',') ?? '';

  useEffect(() => {
    if (!key || !token) {
      liveSharing.setStatus('idle');
      return;
    }
    const ids = key.split(',');
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    const publish = (coords: Location.LocationObjectCoords) => {
      for (const id of ids) {
        try {
          api.shareLiveLocation(token, id, {
            latitude: coords.latitude,
            longitude: coords.longitude,
            heading: coords.heading,
          });
        } catch {
          // Un punto descartado (salto imposible, trabajo recién terminado) no corta el seguimiento.
        }
      }
    };

    (async () => {
      liveSharing.setStatus('starting');
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled) return;
        if (!permission.granted) {
          liveSharing.setStatus('no_permission');
          return;
        }
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 3_000, distanceInterval: 10 },
          (position) => {
            liveSharing.setStatus('active');
            publish(position.coords);
          },
          () => liveSharing.setStatus('error'),
        );
        if (cancelled) {
          sub.remove();
          return;
        }
        subscription = sub;
        // Primer punto enseguida, sin esperar a que el GPS detecte movimiento.
        // Solo si es reciente y precisa: un punto viejo haría parecer un salto imposible al siguiente.
        const first = await Location.getLastKnownPositionAsync({ maxAge: 30_000, requiredAccuracy: 100 }).catch(
          () => null,
        );
        if (!cancelled && first) {
          liveSharing.setStatus('active');
          publish(first.coords);
        }
      } catch {
        if (!cancelled) liveSharing.setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [key, token, attempt]);

  return null;
}
