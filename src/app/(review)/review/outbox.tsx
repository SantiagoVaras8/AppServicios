import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { Palette, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { formatAgo } from '@/lib/format';

/**
 * Solo demo: muestra los emails y SMS que el sistema mandaría.
 * En producción los despacha el servidor y este listado no existe en la app.
 */
export default function OutboxScreen() {
  const { data } = useQuery(api.listOutbox);
  const messages = data ?? [];

  return (
    <Screen>
      <Card accent>
        <AppText variant="caption">
          Demo: estos mensajes todavía no salen de verdad. Cuando conectemos el servidor se van a mandar por email y SMS
          tal cual se ven acá.
        </AppText>
      </Card>
      {!messages.length ? (
        <EmptyState icon="email-outline" title="Todavía no se envió nada" body="Acá aparecen los avisos al equipo y a los trabajadores." />
      ) : (
        messages.map((m) => (
          <Card key={m.id}>
            <View style={styles.row}>
              <MaterialCommunityIcons
                name={m.channel === 'email' ? 'email-outline' : 'message-processing-outline'}
                size={20}
                color={Palette.overol}
              />
              <AppText variant="label" style={styles.flex} numberOfLines={1}>
                {m.channel === 'email' ? 'Email' : 'SMS'} a {m.to}
              </AppText>
              <AppText variant="caption">{formatAgo(m.createdAt)}</AppText>
            </View>
            {m.subject ? <AppText variant="heading">{m.subject}</AppText> : null}
            <AppText color={Palette.muted}>{m.body}</AppText>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
