import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { LocationCard } from '@/components/location-card';
import { ModeSwitch } from '@/components/mode-switch';
import { TradePicker } from '@/components/trade-picker';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import type { ServiceCategoryId } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { useSession } from '@/providers/auth-provider';

export default function ProfileScreen() {
  const { user, signOut, resetDemo } = useSession();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [isProvider, setIsProvider] = useState(user.isProvider);
  const [trades, setTrades] = useState<ServiceCategoryId[]>(user.trades);
  const [saved, setSaved] = useState<string | null>(null);
  const save = useAction(api.updateProfile);

  const dataChanged = name.trim() !== user.name || phone.trim() !== user.phone;
  const tradesChanged =
    isProvider !== user.isProvider ||
    trades.length !== user.trades.length ||
    trades.some((t) => !user.trades.includes(t));

  async function saveData() {
    setSaved(null);
    if (await save.run({ name, phone })) setSaved('data');
  }

  async function saveTrades() {
    setSaved(null);
    if (await save.run({ isProvider, trades: isProvider ? trades : user.trades })) setSaved('trades');
  }

  async function reset() {
    const ok = await confirmAction(
      'Borrar datos de la demo',
      'Se borran todas las cuentas, pedidos y chats guardados en este dispositivo. No se puede deshacer.',
      'Borrar todo',
    );
    if (ok) await resetDemo();
  }

  return (
    <Screen>
      <Card>
        <AppText variant="title">{user.name}</AppText>
        <AppText color={Palette.muted}>{user.email}</AppText>
      </Card>

      <View style={styles.section}>
        <AppText variant="title">Modo de la app</AppText>
        <AppText color={Palette.muted}>
          {user.isProvider
            ? 'Usás la app de a un modo por vez: para pedir servicios o para trabajar. En modo cliente no te llegan pedidos de trabajo.'
            : 'Para usar el modo Trabajar, activá abajo los oficios que hacés.'}
        </AppText>
        <ModeSwitch />
      </View>

      <View style={styles.section}>
        <AppText variant="title">Tus datos</AppText>
        <TextField label="Nombre y apellido" value={name} onChangeText={setName} error={save.error?.fields?.name} />
        <TextField
          label="Teléfono"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          error={save.error?.fields?.phone}
        />
        {dataChanged ? <Button label="Guardar datos" variant="secondary" onPress={saveData} loading={save.pending} /> : null}
        {saved === 'data' && !dataChanged ? <AppText color={Palette.ok}>Datos guardados.</AppText> : null}
      </View>

      <View style={styles.section}>
        <AppText variant="title">Ofrecer servicios</AppText>
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <AppText variant="heading">Ofrezco mis servicios</AppText>
            <AppText variant="caption">Habilita el modo Trabajar: recibís pedidos de tus oficios cerca tuyo.</AppText>
          </View>
          <Switch
            accessibilityLabel="Ofrezco mis servicios"
            value={isProvider}
            onValueChange={setIsProvider}
            trackColor={{ true: Palette.overol, false: Palette.line }}
            thumbColor="#FFFFFF"
          />
        </View>
        {isProvider ? <TradePicker value={trades} onChange={setTrades} error={save.error?.fields?.trades} /> : null}
        {tradesChanged ? (
          <Button label="Guardar cambios de oficios" variant="secondary" onPress={saveTrades} loading={save.pending} />
        ) : null}
        {saved === 'trades' && !tradesChanged ? <AppText color={Palette.ok}>Oficios guardados.</AppText> : null}
      </View>

      <View style={styles.section}>
        <AppText variant="title">Ubicación</AppText>
        <LocationCard reason="Se usa para avisar a prestadores cercanos y mostrar el recorrido cuando hay un trabajo en curso. Solo mientras usás la app." />
      </View>

      <View style={styles.section}>
        <AppText variant="title">Pagos</AppText>
        <AppText color={Palette.muted}>Por ahora todos los trabajos se pagan en efectivo al prestador.</AppText>
      </View>

      <View style={styles.section}>
        <Button label="Cerrar sesión" variant="outline" icon="logout" onPress={signOut} />
        <Button label="Borrar datos de la demo" variant="danger" icon="delete-outline" onPress={reset} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  flex: { flex: 1 },
});
