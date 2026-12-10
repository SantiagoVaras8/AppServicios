import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { api } from '@/lib/backend';
import type { GeoPoint } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';

export type LocationStatus = 'checking' | 'undetermined' | 'granted' | 'denied' | 'error';

/**
 * Permiso y lectura de la ubicación del dispositivo.
 * Se pide "mientras se usa la app" (foreground): no hace falta seguir al usuario en segundo plano.
 */
export function useDeviceLocation() {
  const { token, user } = useAuth();
  const [status, setStatus] = useState<LocationStatus>('checking');
  const [locating, setLocating] = useState(false);

  const refresh = useCallback(async (): Promise<GeoPoint | null> => {
    setLocating(true);
    try {
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      api.updateLocation(token, point);
      setStatus('granted');
      return point;
    } catch {
      setStatus('error');
      return null;
    } finally {
      setLocating(false);
    }
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    Location.getForegroundPermissionsAsync()
      .then((permission) => {
        if (cancelled) return;
        if (permission.granted) {
          setStatus('granted');
          refresh();
        } else {
          setStatus(permission.canAskAgain ? 'undetermined' : 'denied');
        }
      })
      .catch(() => !cancelled && setStatus('undetermined'));
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const request = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) return refresh();
      setStatus(permission.canAskAgain ? 'undetermined' : 'denied');
    } catch {
      setStatus('error');
    }
    return null;
  }, [refresh]);

  const openSettings = useCallback(() => {
    if (Platform.OS !== 'web') Linking.openSettings();
  }, []);

  return { status, locating, location: user?.location ?? null, request, refresh, openSettings };
}
