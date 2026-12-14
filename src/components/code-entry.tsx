import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { api, type ChannelStatus } from '@/lib/backend';
import type { ContactChannel } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

type Props = {
  channel: ContactChannel;
  pending: ChannelStatus['pending'];
  /** Envía (o reenvía) el código */
  onSend: () => Promise<unknown>;
  sending: boolean;
  /** Confirma el código. Devuelve true si salió bien (para limpiar el campo). */
  onConfirm: (code: string) => Promise<boolean>;
  confirming: boolean;
  error?: string | null;
};

/** Campo para el código de 6 números, con reenvío (cuenta regresiva) y la ayuda de la demo. */
export function CodeEntry({ channel, pending, onSend, sending, onConfirm, confirming, error }: Props) {
  const { token } = useSession();
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const now = useNow(1000);
  const wait = pending ? Math.max(0, Math.ceil((pending.resendAt - now) / 1000)) : 0;

  async function send() {
    setDevCode(null);
    await onSend();
  }

  async function confirm() {
    if (await onConfirm(code)) setCode('');
  }

  if (!pending) {
    return (
      <View style={styles.block}>
        {error ? (
          <AppText color={Palette.danger} accessibilityLiveRegion="assertive">
            {error}
          </AppText>
        ) : null}
        <Button
          label={channel === 'email' ? 'Enviarme el código por email' : 'Enviarme el código por SMS'}
          icon={channel === 'email' ? 'email-fast-outline' : 'message-processing-outline'}
          onPress={send}
          loading={sending}
        />
      </View>
    );
  }

  return (
    <View style={styles.block}>
      <AppText color={Palette.muted}>
        {channel === 'email' ? 'Te mandamos un código de 6 números a ' : 'Te mandamos un SMS con un código de 6 números al '}
        <AppText variant="label">{pending.target}</AppText>. Vence en 10 minutos.
      </AppText>
      <TextField
        label="Código"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete={channel === 'phone' ? 'sms-otp' : 'one-time-code'}
        textContentType="oneTimeCode"
        maxLength={6}
        placeholder="000000"
        error={error}
        returnKeyType="done"
        onSubmitEditing={() => code.length === 6 && confirm()}
      />
      <Button label="Confirmar" onPress={confirm} loading={confirming} disabled={code.length !== 6} />
      <Button
        label={wait > 0 ? `Reenviar código en ${wait} s` : 'Reenviar código'}
        variant="ghost"
        compact
        onPress={send}
        loading={sending}
        disabled={wait > 0}
      />

      {__DEV__ ? (
        <Card>
          <AppText variant="caption">
            Solo en la demo: el {channel === 'email' ? 'email' : 'SMS'} no sale de verdad. En la app publicada esto no
            aparece.
          </AppText>
          {devCode ? (
            <AppText variant="heading" selectable>
              Código: {devCode}
            </AppText>
          ) : (
            <Button
              label="Ver el código enviado"
              variant="outline"
              compact
              icon="eye-outline"
              onPress={() => setDevCode(api.devPeekCode(token, channel) ?? 'no encontrado')}
            />
          )}
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.md },
});
