import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import { AppText } from '@/components/ui/text';
import { Fonts, Palette } from '@/constants/theme';
import { useGlide } from '@/hooks/use-glide';

import type { TrackingMapProps } from './tracking-map.types';

/**
 * Mapa nativo con el prestador en movimiento: el ícono gira según el rumbo y se desliza
 * entre ubicaciones. La cámara sigue a ambos hasta que el usuario mueve el mapa;
 * ahí aparece "Centrar" para volver a seguirlos.
 */
export function TrackingMap({
  client,
  provider,
  heading,
  trail,
  live,
  clientLabel,
  providerLabel,
  bottomInset,
}: TrackingMapProps) {
  const ref = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [follow, setFollow] = useState(true);
  const shown = useGlide(provider);

  const { latitude: cLat, longitude: cLon } = client;
  const pLat = provider?.latitude;
  const pLon = provider?.longitude;
  useEffect(() => {
    if (!ready || !follow) return;
    const points = [{ latitude: cLat, longitude: cLon }];
    if (pLat !== undefined && pLon !== undefined) points.push({ latitude: pLat, longitude: pLon });
    ref.current?.fitToCoordinates(points, {
      edgePadding: { top: 90, right: 70, bottom: bottomInset + 50, left: 70 },
      animated: true,
    });
  }, [ready, follow, cLat, cLon, pLat, pLon, bottomInset]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={ref}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...client, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
        onMapReady={() => setReady(true)}
        onPanDrag={() => setFollow(false)}
        onRegionChangeComplete={(_, details) => {
          if (details?.isGesture) setFollow(false);
        }}
        toolbarEnabled={false}>
        {trail.length > 1 ? (
          <Polyline coordinates={trail} strokeColor={Palette.senal} strokeWidth={5} lineCap="round" />
        ) : null}
        {shown ? (
          <Polyline
            coordinates={[shown, client]}
            strokeColor={Palette.overol}
            strokeWidth={3}
            lineDashPattern={[8, 8]}
          />
        ) : null}

        <Marker coordinate={client} title={clientLabel} anchor={{ x: 0.5, y: 1 }}>
          <View>
            <View style={styles.home}>
              <MaterialCommunityIcons name="home-variant" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.homeTip} />
          </View>
        </Marker>

        {shown ? (
          <Marker
            coordinate={shown}
            title={providerLabel}
            anchor={{ x: 0.5, y: 0.5 }}
            flat
            rotation={live && heading !== null ? heading : 0}>
            <View style={[styles.vehicle, !live && styles.vehicleIdle]}>
              <MaterialCommunityIcons
                name={live && heading !== null ? 'navigation' : 'account-hard-hat'}
                size={20}
                color="#FFFFFF"
              />
            </View>
          </Marker>
        ) : null}
      </MapView>

      {!follow ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Centrar el mapa"
          onPress={() => setFollow(true)}
          style={({ pressed }) => [styles.recenter, pressed && { opacity: 0.85 }]}>
          <MaterialCommunityIcons name="crosshairs-gps" size={18} color={Palette.overol} />
          <AppText style={styles.recenterText}>Centrar</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  home: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.overol,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeTip: {
    alignSelf: 'center',
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: Palette.overol,
  },
  vehicle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.senal,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleIdle: { backgroundColor: Palette.muted },
  recenter: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.line,
  },
  recenterText: { fontFamily: Fonts.medium, fontSize: 15, color: Palette.overol },
});
