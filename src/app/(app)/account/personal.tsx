import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CodeEntry } from '@/components/code-entry';
import { LocationCard } from '@/components/location-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { useSession } from '@/providers/auth-provider';

/** Cuenta > Datos personales. */
export default function PersonalDataScreen() {
  const { user } = useSession();
  const [name, setName] = useState(user.name);
  const [saved, setSaved] = useState(false);
  const save = useAction(api.updateProfile);

  const changed = name.trim() !== user.name;

  async function submit() {
    setSaved(false);
    if (await save.run({ name })) setSaved(true);
  }

  return (
    <Screen>
      <View style={styles.section}>
        <TextField label="Nombre y apellido" value={name} onChangeText={setName} error={save.error?.fields?.name} />
        {changed ? <Button label="Guardar nombre" variant="secondary" onPress={submit} loading={save.pending} /> : null}
        {saved && !changed ? <AppText color={Palette.ok}>Datos guardados.</AppText> : null}
      </View>

      <View style={styles.section}>
        <VerifiedField label="Email" value={user.email} hint="El email no se puede cambiar desde la app." />
        <PhoneField />
      </View>

      <View style={styles.section}>
        <AppText variant="title">Ubicación</AppText>
        <LocationCard reason="Se usa para avisar a prestadores cercanos y mostrar el recorrido cuando hay un trabajo en curso. Solo mientras usás la app." />
      </View>
    </Screen>
  );
}

function VerifiedField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.verified}>
      <View style={styles.flex}>
        <AppText variant="label" color={Palette.muted}>
          {label}
        </AppText>
        <AppText variant="heading">{value}</AppText>
        {hint ? <AppText variant="caption">{hint}</AppText> : null}
      </View>
      <View style={styles.badge}>
        <MaterialCommunityIcons name="check-decagram" size={14} color={Palette.ok} />
        <AppText variant="caption" color={Palette.ok}>
          Verificado
        </AppText>
      </View>
    </View>
  );
}

/** El teléfono nuevo se guarda recién al confirmar el código que le llega por SMS. */
function PhoneField() {
  const { user } = useSession();
  const { data: status } = useQuery(api.getContactStatus);
  const request = useAction(api.requestPhoneChange);
  const confirm = useAction(api.confirmVerificationCode);
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState('');
  const [done, setDone] = useState(false);
  // Para reenviar hace falta el número (el backend solo devuelve los últimos 4 dígitos).
  const [askNumber, setAskNumber] = useState(false);
  const pending = status?.phone.pending?.purpose === 'change' ? status.phone.pending : null;

  if (!editing) {
    return (
      <View style={styles.block}>
        <VerifiedField label="Teléfono" value={user.phone} hint="No se muestra a otros usuarios." />
        {done ? <AppText color={Palette.ok}>Teléfono actualizado.</AppText> : null}
        <Button
          label={pending ? 'Ingresar el código del teléfono nuevo' : 'Cambiar teléfono'}
          variant="outline"
          compact
          icon="phone-refresh-outline"
          onPress={() => {
            setPhone('');
            setDone(false);
            setAskNumber(false);
            request.clearError();
            confirm.clearError();
            setEditing(true);
          }}
        />
      </View>
    );
  }

  return (
    <Card>
      <AppText variant="heading">Cambiar teléfono</AppText>
      {pending && !askNumber ? (
        <CodeEntry
          channel="phone"
          pending={pending}
          onSend={async () => {
            if (phone) await request.run(phone);
            else setAskNumber(true);
          }}
          sending={request.pending}
          onConfirm={async (code) => {
            const ok = !!(await confirm.run('phone', code));
            if (ok) {
              setEditing(false);
              setDone(true);
            }
            return ok;
          }}
          confirming={confirm.pending}
          error={confirm.error?.fields?.code ?? confirm.error?.message ?? request.error?.message}
        />
      ) : (
        <>
          <TextField
            label="Teléfono nuevo"
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              request.clearError();
              confirm.clearError();
            }}
            keyboardType="phone-pad"
            autoComplete="tel"
            placeholder="11 2345 6789"
            hint="Te mandamos un código por SMS a este número. Hasta que lo confirmes, sigue el teléfono actual."
            error={request.error?.fields?.phone ?? request.error?.message ?? confirm.error?.fields?.code ?? confirm.error?.message}
          />
          <Button
            label="Enviar código"
            onPress={async () => {
              if (await request.run(phone)) setAskNumber(false);
            }}
            loading={request.pending}
            disabled={!phone.trim()}
          />
        </>
      )}
      <Button label="Cancelar" variant="ghost" compact onPress={() => setEditing(false)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: Spacing.md },
  block: { gap: Spacing.sm },
  verified: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2 },
});
