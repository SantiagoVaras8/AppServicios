import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-api';
import { useNow } from '@/hooks/use-now';
import { api, type TripPlan } from '@/lib/backend';
import { firstName, formatTime } from '@/lib/format';

type Props = {
  requestId: string;
  clientName: string;
  plan: TripPlan;
};

/**
 * Lado prestador, ya en lo del cliente: cierra el trabajo con el código de 4 números que le da el cliente.
 * Se habilita a los 15 minutos de haber llegado (el servidor vuelve a controlarlo todo).
 */
export function FinishJobCard({ requestId, clientName, plan }: Props) {
  const finish = useAction(api.completeJob);
  const now = useNow(15_000);
  const [code, setCode] = useState('');
  if (plan.arrivedAt === null || plan.canCompleteAt === null) return null;
  const ready = now >= plan.canCompleteAt;
  const client = firstName(clientName);

  return (
    <Card>
      <View style={styles.row}>
        <MaterialCommunityIcons name="hammer-wrench" size={22} color={Palette.overol} />
        <AppText variant="heading" style={styles.flex}>
          {ready ? '¿Terminaste?' : 'Trabajando'}
        </AppText>
      </View>
      <AppText color={Palette.muted}>
        {ready
          ? `Pedile a ${client} el código de 4 números que le aparece en el pedido e ingresalo acá para cerrar el trabajo.`
          : `Cuando termines, ${client} te va a dar un código de 4 números para cerrar el trabajo. Podés ingresarlo desde las ${formatTime(plan.canCompleteAt)} (15 minutos después de llegar).`}
      </AppText>
      {ready ? (
        <TextField
          label="Código del cliente"
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 4))}
          keyboardType="number-pad"
          maxLength={4}
          placeholder="0000"
          error={finish.error?.message}
        />
      ) : null}
      <Button
        label="Marcar trabajo como terminado"
        icon="check-circle-outline"
        onPress={() => finish.run(requestId, code)}
        disabled={!ready || code.length !== 4}
        loading={finish.pending}
        accessibilityHint={ready ? 'Necesita el código de 4 números del cliente' : `Disponible desde las ${formatTime(plan.canCompleteAt)}`}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
});
