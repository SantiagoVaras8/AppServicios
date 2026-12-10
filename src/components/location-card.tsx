import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { Palette } from '@/constants/theme';
import { useDeviceLocation } from '@/hooks/use-device-location';

type Props = {
  /** Texto que explica para qué se usa la ubicación en esta pantalla */
  reason: string;
  compact?: boolean;
};

export function LocationCard({ reason, compact }: Props) {
  const { status, locating, location, request, refresh, openSettings } = useDeviceLocation();

  if (status === 'granted' && location) {
    if (compact) return null;
    return (
      <Card>
        <View style={styles.row}>
          <MaterialCommunityIcons name="crosshairs-gps" size={22} color={Palette.ok} />
          <AppText variant="heading" style={styles.flex}>
            Ubicación activada
          </AppText>
          <Button label="Actualizar" variant="ghost" compact loading={locating} onPress={refresh} />
        </View>
        <AppText variant="caption">{reason}</AppText>
      </Card>
    );
  }

  if (status === 'checking' || (status === 'granted' && !location)) {
    return (
      <Card>
        <AppText variant="label">Buscando tu ubicación…</AppText>
      </Card>
    );
  }

  return (
    <Card accent>
      <View style={styles.row}>
        <MaterialCommunityIcons name="map-marker-alert-outline" size={22} color={Palette.senal} />
        <AppText variant="heading" style={styles.flex}>
          {status === 'denied' ? 'La ubicación está bloqueada' : 'Activá tu ubicación'}
        </AppText>
      </View>
      <AppText color={Palette.muted}>{reason}</AppText>
      {status === 'denied' ? (
        Platform.OS === 'web' ? (
          <AppText variant="caption">Habilitala desde el candado de la barra de direcciones del navegador.</AppText>
        ) : (
          <Button label="Abrir configuración" variant="secondary" icon="cog-outline" onPress={openSettings} />
        )
      ) : (
        <Button
          label={status === 'error' ? 'Reintentar' : 'Permitir ubicación'}
          variant="secondary"
          icon="crosshairs-gps"
          loading={locating}
          onPress={request}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
});
