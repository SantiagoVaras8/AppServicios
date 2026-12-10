import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { AppText } from '@/components/ui/text';
import { Palette } from '@/constants/theme';
import { useGlide } from '@/hooks/use-glide';
import type { GeoPoint } from '@/lib/types';

import type { TrackingMapProps } from './tracking-map.types';

/**
 * Versión web (solo vista previa): react-native-maps no funciona en navegador,
 * así que se arma el mapa con teselas de OpenStreetMap y se ubican los pines a mano.
 * La vista queda fija mientras ambos puntos entren; se reencuadra si alguno sale
 * o si el prestador se acercó lo suficiente como para hacer zoom.
 */
const TILE = 256;
const MARGIN = 48;

type Size = { width: number; height: number };
type Viewport = Size & { zoom: number; originX: number; originY: number; bottomInset: number };

function project({ latitude, longitude }: GeoPoint, zoom: number) {
  const scale = TILE * 2 ** zoom;
  const lat = (latitude * Math.PI) / 180;
  return {
    x: ((longitude + 180) / 360) * scale,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * scale,
  };
}

function fitViewport(points: GeoPoint[], { width, height }: Size, bottomInset: number): Viewport {
  const usable = Math.max(120, height - bottomInset);
  let zoom = 3;
  for (let z = 17; z >= 3; z--) {
    const px = points.map((p) => project(p, z));
    const w = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
    const h = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
    if (w <= width * 0.65 && h <= usable * 0.6) {
      zoom = z;
      break;
    }
  }
  const px = points.map((p) => project(p, zoom));
  const cx = (Math.min(...px.map((p) => p.x)) + Math.max(...px.map((p) => p.x))) / 2;
  const cy = (Math.min(...px.map((p) => p.y)) + Math.max(...px.map((p) => p.y))) / 2;
  return { width, height, bottomInset, zoom, originX: cx - width / 2, originY: cy - usable / 2 };
}

function toScreen(vp: Viewport, p: GeoPoint) {
  const q = project(p, vp.zoom);
  return { x: q.x - vp.originX, y: q.y - vp.originY };
}

function fits(points: GeoPoint[], vp: Viewport) {
  return points.every((p) => {
    const { x, y } = project(p, vp.zoom);
    const sx = x - vp.originX;
    const sy = y - vp.originY;
    return sx >= MARGIN && sx <= vp.width - MARGIN && sy >= MARGIN && sy <= vp.height - vp.bottomInset - MARGIN;
  });
}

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
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const shown = useGlide(provider);

  const onLayout = (e: LayoutChangeEvent) =>
    setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });

  // Encuadre: se recalcula solo cuando hace falta (estado derivado, sin efectos).
  const ready = size.width > 0 && size.height > 0;
  const targets = provider ? [client, provider] : [client];
  const fit = ready ? fitViewport(targets, size, bottomInset) : null;
  const stale =
    !!fit &&
    (!viewport ||
      viewport.width !== size.width ||
      viewport.height !== size.height ||
      viewport.bottomInset !== bottomInset ||
      !fits(targets, viewport) ||
      fit.zoom > viewport.zoom + 1);
  if (stale && fit) setViewport(fit);
  const vp = stale ? fit : viewport;

  const tiles: { key: string; uri: string; left: number; top: number }[] = [];
  if (vp) {
    const max = 2 ** vp.zoom;
    for (let tx = Math.floor(vp.originX / TILE); tx <= Math.floor((vp.originX + vp.width) / TILE); tx++) {
      for (let ty = Math.floor(vp.originY / TILE); ty <= Math.floor((vp.originY + vp.height) / TILE); ty++) {
        if (ty < 0 || ty >= max) continue;
        const wrapped = ((tx % max) + max) % max;
        tiles.push({
          key: `${vp.zoom}-${tx}-${ty}`,
          uri: `https://tile.openstreetmap.org/${vp.zoom}/${wrapped}/${ty}.png`,
          left: tx * TILE - vp.originX,
          top: ty * TILE - vp.originY,
        });
      }
    }
  }

  const home = vp ? toScreen(vp, client) : null;
  const vehicle = vp && shown ? toScreen(vp, shown) : null;
  const trailPx = vp && trail.length > 1 ? trail.map((p) => toScreen(vp, p)) : [];
  const rotate = live && heading !== null ? heading : 0;

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {tiles.map((t) => (
        <Image key={t.key} source={{ uri: t.uri }} style={[styles.tile, { left: t.left, top: t.top }]} />
      ))}
      {home ? (
        <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
          {trailPx.length ? (
            <polyline
              points={trailPx.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={Palette.senal}
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.85}
            />
          ) : null}
          {vehicle ? (
            <line
              x1={vehicle.x}
              y1={vehicle.y}
              x2={home.x}
              y2={home.y}
              stroke={Palette.overol}
              strokeWidth={3}
              strokeDasharray="8 8"
            />
          ) : null}
        </svg>
      ) : null}
      {home ? (
        <View style={[styles.homePin, { left: home.x - 18, top: home.y - 44 }]} accessibilityLabel={clientLabel}>
          <View style={styles.home}>
            <MaterialCommunityIcons name="home-variant" size={20} color="#FFFFFF" />
          </View>
          <View style={styles.homeTip} />
        </View>
      ) : null}
      {vehicle ? (
        <View
          style={[styles.vehicle, !live && styles.vehicleIdle, { left: vehicle.x - 19, top: vehicle.y - 19 }]}
          accessibilityLabel={providerLabel}>
          <View style={{ transform: [{ rotate: `${rotate}deg` }] }}>
            <MaterialCommunityIcons
              name={live && heading !== null ? 'navigation' : 'account-hard-hat'}
              size={20}
              color="#FFFFFF"
            />
          </View>
        </View>
      ) : null}
      <View style={styles.attribution}>
        <AppText variant="caption" style={styles.attributionText}>
          © OpenStreetMap
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { position: 'absolute', width: TILE, height: TILE },
  homePin: { position: 'absolute', width: 36, alignItems: 'center' },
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
    position: 'absolute',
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
  attribution: {
    position: 'absolute',
    right: 6,
    top: 6,
    backgroundColor: 'rgba(255,255,255,0.8)',
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  attributionText: { fontSize: 11, color: Palette.ink },
});
