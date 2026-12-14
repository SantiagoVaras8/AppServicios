import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckRow } from '@/components/ui/check-row';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { ApiError, errorMessage } from '@/lib/backend';
import { RETENTION } from '@/lib/legal';
import { useSession } from '@/providers/auth-provider';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const WHAT_HAPPENS: { icon: IconName; text: string }[] = [
  { icon: 'logout', text: 'Se cierra tu sesión y no vas a poder volver a entrar con esta cuenta.' },
  { icon: 'close-circle-outline', text: 'Se cancelan tus pedidos abiertos y se retiran tus ofertas.' },
  { icon: 'account-off-outline', text: 'Tu nombre, email, teléfono y ubicación se borran en el momento.' },
  {
    icon: 'file-clock-outline',
    text: `Las fotos de tu DNI y tus documentos se eliminan a los ${RETENTION.deletedAccountDays} días (o cuando se resuelva una denuncia abierta, si la hubiera).`,
  },
  { icon: 'message-outline', text: 'Tus mensajes en chats con otras personas quedan, firmados como "Cuenta eliminada".' },
];

/** Borrar la cuenta desde la app (Ley 25.326, y requisito de Google Play y App Store). */
export function DeleteAccountForm() {
  const router = useRouter();
  const { user, deleteAccount } = useSession();
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<{ message: string; password?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const needsPassword = user.authMethod === 'password';
  const ready = confirmed && (!needsPassword || password.length > 0);

  async function submit() {
    if (!ready) return;
    setLoading(true);
    setError(null);
    try {
      await deleteAccount(password);
      // El layout raíz lleva a la pantalla de inicio al quedar sin sesión.
    } catch (e) {
      setError({
        message: errorMessage(e),
        password: e instanceof ApiError ? e.fields?.password : undefined,
      });
      setLoading(false);
    }
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button
            label="Borrar mi cuenta"
            variant="danger"
            icon="delete-forever-outline"
            onPress={submit}
            loading={loading}
            disabled={!ready}
            accessibilityHint={ready ? undefined : 'Primero confirmá que entendés lo que pasa'}
          />
          <Button label="Cancelar" variant="ghost" compact onPress={() => router.back()} disabled={loading} />
        </View>
      }>
      <AppText variant="display" accessibilityRole="header">
        Borrar tu cuenta
      </AppText>
      <Card>
        <AppText variant="heading">Qué pasa al borrarla</AppText>
        {WHAT_HAPPENS.map((item) => (
          <View key={item.icon} style={styles.factRow}>
            <MaterialCommunityIcons name={item.icon} size={20} color={Palette.overol} />
            <AppText variant="label" style={styles.flex}>
              {item.text}
            </AppText>
          </View>
        ))}
      </Card>
      <AppText variant="caption">
        Si tenés un trabajo en curso (como cliente o como prestador), primero terminalo o cancelalo.
      </AppText>

      <CheckRow
        checked={confirmed}
        onPress={() => setConfirmed((v) => !v)}
        label="Entiendo que no se puede deshacer y quiero borrar mi cuenta."
      />
      {needsPassword ? (
        <TextField
          label="Tu contraseña"
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setError(null);
          }}
          secure
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          hint="La pedimos para que nadie pueda borrar tu cuenta con el teléfono desbloqueado."
          error={error?.password}
        />
      ) : null}

      {error && !error.password ? (
        <View style={styles.formError} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{error.message}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: Spacing.sm },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  formError: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
