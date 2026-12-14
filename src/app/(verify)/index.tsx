import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CodeEntry } from '@/components/code-entry';
import { IdPhotoCapture } from '@/components/id-photo-capture';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckRow } from '@/components/ui/check-row';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api } from '@/lib/backend';
import { firstName } from '@/lib/format';
import type { IdPhoto } from '@/lib/id-photo';
import { LEGAL_VERSION } from '@/lib/legal';
import type { ContactChannel } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

/**
 * Antes de entrar a la app: DNI (cuentas creadas antes de pedirlo) y confirmación de email y teléfono.
 * Al completar todo, el layout raíz deja pasar a (app). El backend exige lo mismo en cada operación.
 */
export default function VerifyScreen() {
  const { user } = useSession();
  if (user.consent?.version !== LEGAL_VERSION) return <ConsentStep updated={!!user.consent} />;
  return user.identity ? <ContactVerification /> : <IdentityStep />;
}

/* ---------------- Consentimiento (cuentas viejas o textos nuevos) ---------------- */

function ConsentStep({ updated }: { updated: boolean }) {
  const router = useRouter();
  const { signOut } = useSession();
  const accept = useAction(api.acceptLegalTerms);
  const [terms, setTerms] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const fields = accept.error?.fields;

  return (
    <Screen
      footer={
        <View style={styles.footerColumn}>
          <Button
            label="Aceptar y seguir"
            onPress={() => accept.run({ acceptTerms: terms, acceptSensitiveData: sensitive })}
            loading={accept.pending}
          />
          <Button label="Cerrar sesión" variant="ghost" compact onPress={signOut} />
        </View>
      }>
      <AppText variant="display" accessibilityRole="header">
        {updated ? 'Actualizamos los términos' : 'Antes de seguir'}
      </AppText>
      <AppText color={Palette.muted}>
        {updated
          ? 'Cambiaron los Términos o la Política de privacidad. Leelos y aceptalos para seguir usando la app.'
          : 'Para seguir usando la app necesitamos que aceptes los Términos y nos des tu consentimiento para verificar tu identidad.'}
      </AppText>
      <CheckRow
        checked={terms}
        onPress={() => setTerms((v) => !v)}
        label="Leí y acepto los Términos y condiciones y la Política de privacidad."
        error={fields?.acceptTerms}>
        <View style={styles.row}>
          <Button
            label="Términos"
            variant="ghost"
            compact
            icon="file-document-outline"
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}
          />
          <Button
            label="Privacidad"
            variant="ghost"
            compact
            icon="shield-account-outline"
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}
          />
        </View>
      </CheckRow>
      <CheckRow
        checked={sensitive}
        onPress={() => setSensitive((v) => !v)}
        label="Doy mi consentimiento expreso para que se usen las fotos de mi DNI y mis datos biométricos (verificación facial) solo para verificar mi identidad."
        error={fields?.acceptSensitiveData}
      />
    </Screen>
  );
}

/* ---------------- DNI (cuentas viejas) ---------------- */

function IdentityStep() {
  const { user, signOut } = useSession();
  const [front, setFront] = useState<IdPhoto | null>(null);
  const [back, setBack] = useState<IdPhoto | null>(null);
  const submit = useAction(api.submitIdentity);
  const fields = submit.error?.fields;

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button
            label="Enviar fotos"
            onPress={() => front && back && submit.run({ idFront: front.base64, idBack: back.base64 })}
            loading={submit.pending}
            disabled={!front || !back}
            accessibilityHint={front && back ? undefined : 'Primero cargá las dos fotos del DNI'}
          />
          <Button label="Cerrar sesión" variant="ghost" compact onPress={signOut} />
        </View>
      }>
      <AppText variant="title">Hola, {firstName(user.name)}</AppText>
      <AppText color={Palette.muted}>
        Ahora todas las cuentas tienen que estar asociadas a una persona real. Para seguir usando la app, sacale una foto
        a los dos lados de tu DNI.
      </AppText>

      <IdPhotoCapture side="front" value={front} onChange={setFront} error={fields?.idFront} />
      <IdPhotoCapture side="back" value={back} onChange={setBack} error={fields?.idBack} />

      <View style={styles.factRow}>
        <MaterialCommunityIcons name="shield-lock-outline" size={20} color={Palette.muted} />
        <AppText variant="caption" style={styles.flex}>
          Las fotos se usan solo para verificar tu identidad y nunca se muestran a otros usuarios.
        </AppText>
      </View>

      {submit.error && !fields?.idFront && !fields?.idBack ? (
        <View style={styles.formError} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{submit.error.message}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

/* ---------------- Email y teléfono ---------------- */

const COPY: Record<ContactChannel, { title: string; body: string; fix: string; fieldLabel: string }> = {
  email: {
    title: 'Confirmá tu email',
    body: 'Así sabemos que el email es tuyo: por ahí te llegan los avisos importantes de tu cuenta.',
    fix: '¿El email está mal escrito?',
    fieldLabel: 'Email correcto',
  },
  phone: {
    title: 'Confirmá tu teléfono',
    body: 'Te mandamos un código por SMS. Es el número al que te avisamos de tus pedidos y de tu alta como prestador.',
    fix: '¿El número está mal?',
    fieldLabel: 'Teléfono correcto',
  },
};

function ContactVerification() {
  const router = useRouter();
  const { signOut } = useSession();
  const { data: status } = useQuery(api.getContactStatus);
  const send = useAction(api.sendVerificationCode);
  const confirm = useAction(api.confirmVerificationCode);
  const correct = useAction(api.correctUnverifiedContact);
  const [fixing, setFixing] = useState(false);
  const [newValue, setNewValue] = useState('');
  const autoSent = useRef<Partial<Record<ContactChannel, boolean>>>({});

  const channel: ContactChannel = status && !status.email.verified ? 'email' : 'phone';
  const current = status?.[channel];

  // El primer código de cada paso se manda solo (una vez por pantalla). Los reenvíos tienen espera en el backend.
  useEffect(() => {
    if (!current || current.verified || current.pending || autoSent.current[channel]) return;
    autoSent.current[channel] = true;
    void send.run(channel);
  }, [channel, current, send]);

  if (!status || !current) return <Screen>{null}</Screen>;

  const copy = COPY[channel];
  const error = confirm.error?.fields?.code ?? confirm.error?.message ?? send.error?.message ?? null;

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          <Button label="Cerrar sesión" variant="ghost" compact onPress={signOut} />
          <Button label="Borrar mi cuenta" variant="ghost" compact onPress={() => router.push('/delete')} />
        </View>
      }>
      <View style={styles.progress} accessibilityLabel={`Paso ${channel === 'email' ? 1 : 2} de 2`}>
        <ProgressItem label="Email" done={status.email.verified} current={channel === 'email'} />
        <View style={styles.progressLine} />
        <ProgressItem label="Teléfono" done={status.phone.verified} current={channel === 'phone'} />
      </View>

      <AppText variant="display" accessibilityRole="header">
        {copy.title}
      </AppText>
      <AppText color={Palette.muted}>{copy.body}</AppText>

      <CodeEntry
        key={`${channel}:${current.pending?.target ?? ''}`}
        channel={channel}
        pending={current.pending}
        onSend={() => send.run(channel)}
        sending={send.pending}
        onConfirm={async (code) => {
          send.clearError();
          return !!(await confirm.run(channel, code));
        }}
        confirming={confirm.pending}
        error={error}
      />

      <Card>
        {fixing ? (
          <View style={styles.block}>
            <TextField
              label={copy.fieldLabel}
              value={newValue}
              onChangeText={(v) => {
                setNewValue(v);
                correct.clearError();
              }}
              keyboardType={channel === 'email' ? 'email-address' : 'phone-pad'}
              autoCapitalize="none"
              autoComplete={channel === 'email' ? 'email' : 'tel'}
              error={correct.error?.fields?.value ?? correct.error?.message}
            />
            <View style={styles.row}>
              <Button label="Cancelar" variant="outline" compact onPress={() => setFixing(false)} style={styles.flex} />
              <Button
                label="Guardar y enviar código"
                compact
                loading={correct.pending}
                disabled={!newValue.trim()}
                onPress={async () => {
                  if (await correct.run(channel, newValue)) {
                    setFixing(false);
                    confirm.clearError();
                    send.clearError();
                  }
                }}
                style={styles.flex}
              />
            </View>
          </View>
        ) : (
          <View style={styles.row}>
            <AppText variant="label" style={styles.flex}>
              {copy.fix} <AppText variant="caption">({current.target})</AppText>
            </AppText>
            <Button
              label="Corregir"
              variant="outline"
              compact
              onPress={() => {
                setNewValue('');
                correct.clearError();
                setFixing(true);
              }}
            />
          </View>
        )}
      </Card>
    </Screen>
  );
}

function ProgressItem({ label, done, current }: { label: string; done: boolean; current: boolean }) {
  const color = done ? Palette.ok : current ? Palette.senal : Palette.line;
  return (
    <View style={styles.progressItem}>
      <View style={[styles.progressDot, { backgroundColor: color }]}>
        <MaterialCommunityIcons name={done ? 'check' : current ? 'circle-medium' : 'circle-outline'} size={16} color="#FFFFFF" />
      </View>
      <AppText variant="label" color={done || current ? Palette.ink : Palette.muted}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  footerColumn: { gap: Spacing.sm },
  block: { gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  formError: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  progressItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  progressLine: { flex: 1, height: 2, backgroundColor: Palette.line },
});
