import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View, type TextInputInstance } from 'react-native';

import { IdPhotoCapture } from '@/components/id-photo-capture';
import { Button } from '@/components/ui/button';
import { CheckRow } from '@/components/ui/check-row';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Palette, Spacing } from '@/constants/theme';
import { Card } from '@/components/ui/card';
import { ApiError, errorMessage } from '@/lib/backend';
import { DEFAULT_LOCATION } from '@/lib/geo';
import type { IdPhoto } from '@/lib/id-photo';
import type { GeoPoint } from '@/lib/types';
import { validateEmail, validateName, validatePassword, validatePhone } from '@/lib/validation';
import { useAuth } from '@/providers/auth-provider';

type Errors = Partial<
  Record<
    | 'name'
    | 'email'
    | 'phone'
    | 'password'
    | 'confirm'
    | 'acceptTerms'
    | 'acceptSensitiveData'
    | 'idFront'
    | 'idBack'
    | 'location'
    | 'form',
    string
  >
>;
const STEP_ONE_FIELDS = ['name', 'email', 'phone', 'password', 'confirm', 'acceptTerms'] as const;
const STEP_TWO_FIELDS = ['acceptSensitiveData', 'idFront', 'idBack'] as const;
const STEP_TITLES = { 1: 'Crear cuenta', 2: 'Tu DNI', 3: 'Tu ubicación' } as const;

type LocationState = 'idle' | 'asking' | 'ready' | 'denied' | 'blocked' | 'error';

/**
 * Solo en la vista previa web de desarrollo: el navegador embebido a veces no da GPS.
 * En el teléfono (y en cualquier build de producción) no existe esta salida.
 */
const ALLOW_PREVIEW_LOCATION = Platform.OS === 'web' && __DEV__;

export default function RegisterScreen() {
  const { signUp } = useAuth();
  const navigation = useNavigation();
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptSensitiveData, setAcceptSensitiveData] = useState(false);
  const [idFront, setIdFront] = useState<IdPhoto | null>(null);
  const [idBack, setIdBack] = useState<IdPhoto | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [location, setLocation] = useState<GeoPoint | null>(null);
  const [locationState, setLocationState] = useState<LocationState>('idle');

  const emailRef = useRef<TextInputInstance>(null);
  const phoneRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    navigation.setOptions({ title: STEP_TITLES[step] });
  }, [navigation, step]);

  // En los pasos 2 y 3, "atrás" vuelve al paso anterior en lugar de salir del registro.
  usePreventRemove(step > 1 && !loading, () => setStep((s) => (s === 3 ? 2 : 1)));

  function validateStepOne(): Errors {
    const e: Errors = {};
    const checks = {
      name: validateName(name),
      email: validateEmail(email),
      phone: validatePhone(phone),
      password: validatePassword(password),
      confirm: password !== confirm ? 'Las contraseñas no coinciden.' : null,
      acceptTerms: acceptTerms ? null : 'Tenés que aceptar los Términos y la Política de privacidad.',
    };
    for (const [key, value] of Object.entries(checks)) if (value) e[key as keyof Errors] = value;
    return e;
  }

  function next() {
    const e = validateStepOne();
    setErrors(e);
    if (!Object.keys(e).length) setStep(2);
  }

  function toLocationStep() {
    const e: Errors = {};
    if (!acceptSensitiveData) e.acceptSensitiveData = 'Sin este consentimiento no podemos verificar tu identidad.';
    if (!idFront) e.idFront = 'Falta la foto del frente del DNI.';
    if (!idBack) e.idBack = 'Falta la foto del dorso del DNI.';
    setErrors(e);
    if (!Object.keys(e).length) setStep(3);
  }

  function setPhoto(side: 'idFront' | 'idBack', photo: IdPhoto | null) {
    (side === 'idFront' ? setIdFront : setIdBack)(photo);
    setErrors(({ [side]: _cleared, form: _form, ...rest }) => rest);
  }

  async function askLocation() {
    setLocationState('asking');
    setErrors({});
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationState(permission.canAskAgain ? 'denied' : 'blocked');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setLocationState('ready');
    } catch {
      setLocationState('error');
    }
  }

  async function submit() {
    if (!idFront || !idBack) {
      setStep(2);
      return;
    }
    if (!location) {
      setErrors({ location: 'Para crear la cuenta tenés que permitir el acceso a tu ubicación.' });
      return;
    }
    setLoading(true);
    setErrors({});
    try {
      await signUp({
        name,
        email,
        phone,
        password,
        acceptTerms,
        acceptSensitiveData,
        idFront: idFront.base64,
        idBack: idBack.base64,
        location,
      });
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        setErrors({ ...e.fields, form: e.message });
        if (STEP_ONE_FIELDS.some((f) => e.fields?.[f])) setStep(1);
        else if (STEP_TWO_FIELDS.some((f) => e.fields?.[f])) setStep(2);
      } else {
        setErrors({ form: errorMessage(e) });
      }
    } finally {
      setLoading(false);
    }
  }

  if (step === 1) {
    return (
      <Screen footer={<Button label="Continuar" onPress={next} />}>
        <AppText variant="caption">Paso 1 de 3</AppText>
        <TextField
          label="Nombre y apellido"
          value={name}
          onChangeText={setName}
          error={errors.name}
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          onSubmitEditing={() => emailRef.current?.focus()}
        />
        <TextField
          ref={emailRef}
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          placeholder="nombre@correo.com"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => phoneRef.current?.focus()}
        />
        <TextField
          ref={phoneRef}
          label="Teléfono"
          value={phone}
          onChangeText={setPhone}
          error={errors.phone}
          hint="No se muestra a otros usuarios. La coordinación es por el chat de la app."
          placeholder="11 2345 6789"
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <TextField
          ref={passwordRef}
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          error={errors.password}
          hint="Mínimo 8 caracteres, con letras y números."
          secure
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
        />
        <TextField
          ref={confirmRef}
          label="Repetí la contraseña"
          value={confirm}
          onChangeText={setConfirm}
          error={errors.confirm}
          secure
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={next}
        />
        <CheckRow
          checked={acceptTerms}
          onPress={() => {
            setAcceptTerms((v) => !v);
            setErrors(({ acceptTerms: _a, ...rest }) => rest);
          }}
          label="Leí y acepto los Términos y condiciones y la Política de privacidad."
          error={errors.acceptTerms}>
          <View style={styles.legalLinks}>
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
      </Screen>
    );
  }

  if (step === 3) {
    const ready = locationState === 'ready' && !!location;
    return (
      <Screen
        footer={
          <View style={styles.footerRow}>
            <Button label="Volver" variant="outline" onPress={() => setStep(2)} style={styles.back} />
            <Button
              label="Crear cuenta"
              onPress={submit}
              loading={loading}
              disabled={!ready}
              accessibilityHint={ready ? undefined : 'Primero permití el acceso a tu ubicación'}
              style={styles.flex}
            />
          </View>
        }>
        <AppText variant="caption">Paso 3 de 3</AppText>
        <View style={styles.locationHero}>
          <View style={[styles.locationIcon, ready && styles.locationIconReady]}>
            <MaterialCommunityIcons name={ready ? 'map-marker-check' : 'map-marker-radius'} size={40} color="#FFFFFF" />
          </View>
          <AppText variant="title" align="center">
            {ready ? 'Ubicación lista' : 'Permití el acceso a tu ubicación'}
          </AppText>
          <AppText color={Palette.muted} align="center">
            Es obligatoria para usar la app. Con ella avisamos a los prestadores cercanos, te mostramos a qué
            distancia está cada pedido y el recorrido cuando hay un trabajo en curso.
          </AppText>
        </View>

        <Card>
          <View style={styles.factRow}>
            <MaterialCommunityIcons name="eye-off-outline" size={20} color={Palette.overol} />
            <AppText variant="label" style={styles.flex}>
              Nadie ve tu dirección exacta hasta que aceptás una oferta.
            </AppText>
          </View>
          <View style={styles.factRow}>
            <MaterialCommunityIcons name="cellphone-lock" size={20} color={Palette.overol} />
            <AppText variant="label" style={styles.flex}>
              Solo mientras usás la app, nunca en segundo plano.
            </AppText>
          </View>
        </Card>

        {ready ? null : locationState === 'blocked' ? (
          <Card accent>
            <AppText variant="heading">La ubicación está bloqueada</AppText>
            <AppText color={Palette.muted}>
              Sin ubicación no podés crear la cuenta.{' '}
              {Platform.OS === 'web'
                ? 'Habilitala desde el candado de la barra de direcciones y volvé a intentar.'
                : 'Activala en la configuración del teléfono y volvé a intentar.'}
            </AppText>
            {Platform.OS === 'web' ? null : (
              <Button label="Abrir configuración" variant="secondary" icon="cog-outline" onPress={() => Linking.openSettings()} />
            )}
            <Button label="Ya la activé, reintentar" variant="ghost" onPress={askLocation} />
          </Card>
        ) : (
          <View style={styles.stack}>
            {locationState === 'denied' ? (
              <AppText color={Palette.danger}>Sin ubicación no podés crear la cuenta. Tocá de nuevo y elegí Permitir.</AppText>
            ) : null}
            {locationState === 'error' ? (
              <AppText color={Palette.danger}>No pudimos leer tu ubicación. Revisá que el GPS esté prendido.</AppText>
            ) : null}
            <Button
              label={locationState === 'idle' || locationState === 'asking' ? 'Permitir ubicación' : 'Reintentar'}
              icon="crosshairs-gps"
              loading={locationState === 'asking'}
              onPress={askLocation}
            />
          </View>
        )}

        {!ready && ALLOW_PREVIEW_LOCATION && (locationState === 'error' || locationState === 'blocked' || locationState === 'denied') ? (
          <Button
            label="Usar ubicación de prueba (solo vista previa web)"
            variant="ghost"
            compact
            onPress={() => {
              setLocation(DEFAULT_LOCATION);
              setLocationState('ready');
            }}
          />
        ) : null}

        {errors.location || errors.form ? (
          <View style={styles.formError} accessibilityLiveRegion="assertive">
            <AppText color={Palette.danger}>{errors.location ?? errors.form}</AppText>
          </View>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <View style={styles.footerRow}>
          <Button label="Volver" variant="outline" onPress={() => setStep(1)} style={styles.back} />
          <Button label="Continuar" onPress={toLocationStep} style={styles.flex} />
        </View>
      }>
      <AppText variant="caption">Paso 2 de 3</AppText>
      <AppText color={Palette.muted}>
        Cada cuenta corresponde a una persona real: así cuidamos a quienes piden y a quienes trabajan. Sacale una foto
        a los dos lados de tu DNI.
      </AppText>

      <Card>
        <View style={styles.factRow}>
          <MaterialCommunityIcons name="white-balance-sunny" size={20} color={Palette.overol} />
          <AppText variant="label" style={styles.flex}>
            Apoyalo sobre algo liso, con buena luz y sin reflejos.
          </AppText>
        </View>
        <View style={styles.factRow}>
          <MaterialCommunityIcons name="text-recognition" size={20} color={Palette.overol} />
          <AppText variant="label" style={styles.flex}>
            Que se lean todos los datos y no tape nada con los dedos.
          </AppText>
        </View>
      </Card>

      <CheckRow
        checked={acceptSensitiveData}
        onPress={() => {
          setAcceptSensitiveData((v) => !v);
          setErrors(({ acceptSensitiveData: _a, ...rest }) => rest);
        }}
        label="Doy mi consentimiento expreso para que se usen las fotos de mi DNI y mis datos biométricos (verificación facial) solo para verificar mi identidad, como explica la Política de privacidad."
        error={errors.acceptSensitiveData}
      />

      <IdPhotoCapture side="front" value={idFront} onChange={(p) => setPhoto('idFront', p)} error={errors.idFront} />
      <IdPhotoCapture side="back" value={idBack} onChange={(p) => setPhoto('idBack', p)} error={errors.idBack} />

      <View style={styles.factRow}>
        <MaterialCommunityIcons name="shield-lock-outline" size={20} color={Palette.muted} />
        <AppText variant="caption" style={styles.flex}>
          Las fotos se usan solo para verificar tu identidad y nunca se muestran a otros usuarios. Más adelante vas a
          confirmar que sos vos con una verificación facial.
        </AppText>
      </View>

      {errors.form ? (
        <View style={styles.formError} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{errors.form}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footerRow: { flexDirection: 'row', gap: Spacing.md },
  back: { minWidth: 110 },
  stack: { gap: Spacing.md },
  formError: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  legalLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  locationHero: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.md },
  locationIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Palette.overol,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationIconReady: { backgroundColor: Palette.ok },
});
