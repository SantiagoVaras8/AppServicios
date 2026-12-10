import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { LiveDot } from '@/components/live-dot';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { Palette, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-api';
import { useNow } from '@/hooks/use-now';
import { api, type LiveInfo } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { firstName, formatAgo, formatTime } from '@/lib/format';
import { formatDistance } from '@/lib/geo';
import { liveSharing, useLiveSharing } from '@/lib/live-sharing';

type Props = {
  requestId: string;
  clientName: string;
  live: LiveInfo | null;
};

/** Lado prestador: estado del envío de su ubicación en vivo y botón para avisar que llegó. */
export function LiveShareCard({ requestId, clientName, live }: Props) {
  const { status } = useLiveSharing();
  const arrive = useAction(api.markArrived);
  const now = useNow(5_000);
  const client = firstName(clientName);

  if (live?.arrivedAt) {
    return (
      <Card>
        <View style={styles.row}>
          <MaterialCommunityIcons name="check-circle" size={22} color={Palette.ok} />
          <AppText variant="heading" style={styles.flex}>
            Llegaste a las {formatTime(live.arrivedAt)}
          </AppText>
        </View>
        <AppText variant="caption">Le avisamos a {client}. Ya no compartimos tu ubicación.</AppText>
      </Card>
    );
  }

  async function askPermission() {
    const permission = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (permission?.granted) liveSharing.retry();
    else if (permission && !permission.canAskAgain && Platform.OS !== 'web') Linking.openSettings();
  }

  async function markArrived() {
    const ok = await confirmAction('Avisar que llegaste', `Le vamos a avisar a ${client} que estás en la puerta.`, 'Avisar');
    if (ok) await arrive.run(requestId);
  }

  return (
    <View style={styles.section}>
      {status === 'no_permission' || status === 'error' ? (
        <Card accent>
          <View style={styles.row}>
            <MaterialCommunityIcons name="map-marker-alert-outline" size={22} color={Palette.senal} />
            <AppText variant="heading" style={styles.flex}>
              {status === 'error' ? 'No pudimos leer tu GPS' : 'Activá tu ubicación'}
            </AppText>
          </View>
          <AppText color={Palette.muted}>
            Así {client} ve en el mapa que vas en camino y cuánto te falta.
          </AppText>
          {status === 'error' ? (
            <Button label="Reintentar" variant="secondary" icon="refresh" onPress={() => liveSharing.retry()} />
          ) : (
            <Button label="Permitir ubicación" variant="secondary" icon="crosshairs-gps" onPress={askPermission} />
          )}
          {Platform.OS === 'web' ? (
            <AppText variant="caption">Si el navegador no pregunta, habilitala desde el candado de la barra de direcciones.</AppText>
          ) : null}
        </Card>
      ) : (
        <Card>
          <View style={styles.row}>
            {status === 'active' ? <LiveDot /> : <MaterialCommunityIcons name="crosshairs" size={18} color={Palette.muted} />}
            <AppText variant="heading" style={styles.flex}>
              {status === 'active' ? 'Compartiendo tu ubicación en vivo' : 'Activando tu ubicación en vivo…'}
            </AppText>
          </View>
          <AppText variant="caption">
            {live
              ? `Estás a ${formatDistance(live.distanceKm)} de ${client}. Última actualización ${formatAgo(live.updatedAt, now)}.`
              : `${client} va a ver en el mapa cómo te acercás.`}{' '}
            Se deja de compartir cuando llegás o termina el trabajo.
          </AppText>
        </Card>
      )}
      <Button
        label="Avisar que llegué"
        variant="outline"
        icon="map-marker-check-outline"
        loading={arrive.pending}
        onPress={markArrived}
      />
      {arrive.error ? <AppText color={Palette.danger}>{arrive.error.message}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
});
