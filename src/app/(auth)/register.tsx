import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View, type TextInputInstance } from 'react-native';

import { TradePicker } from '@/components/trade-picker';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import type { ServiceCategoryId } from '@/constants/services';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { Card } from '@/components/ui/card';
import { ApiError, errorMessage } from '@/lib/backend';
import { DEFAULT_LOCATION } from '@/lib/geo';
import type { GeoPoint } from '@/lib/types';
import { validateEmail, validateName, validatePassword, validatePhone } from '@/lib/validation';
import { useAuth } from '@/providers/auth-provider';

type Errors = Partial<
  Record<'name' | 'email' | 'phone' | 'password' | 'confirm' | 'trades' | 'location' | 'form', string>
>;
const STEP_ONE_FIELDS = ['name', 'email', 'phone', 'password', 'confirm'] as const;
const STEP_TITLES = { 1: 'Crear cuenta', 2: 'Cómo vas a usar la app', 3: 'Tu ubicación' } as const;

type LocationState = 'idle' | 'asking' | 'ready' | 'denied' | 'blocked' | 'error';

/**
 * Solo en la vista previa web de desarrollo: el navegador embebido a veces no da GPS.
 * En el teléfono (y en cualquier build de producción) no existe esta salida.
 */
const ALLOW_PREVIEW_LOCATION = Platform.OS === 'web' && __DEV__;

export default function RegisterScreen() {
  const { signUp } = useAuth();
  const navigation = useNavigation();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [isProvider, setIsProvider] = useState(false);
  const [trades, setTrades] = useState<ServiceCategoryId[]>([]);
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
    if (isProvider && trades.length === 0) {
      setErrors({ trades: 'Elegí al menos un oficio.' });
      return;
    }
    setErrors({});
    setStep(3);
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
    if (!location) {
      setErrors({ location: 'Para crear la cuenta tenés que permitir el acceso a tu ubicación.' });
      return;
    }
    setLoading(true);
    setErrors({});
    try {
      await signUp({ name, email, phone, password, isProvider, trades, location });
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        setErrors({ ...e.fields, form: e.message });
        if (STEP_ONE_FIELDS.some((f) => e.fields?.[f])) setStep(1);
        else if (e.fields.trades) setStep(2);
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
          <View style={styles.trades}>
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
        Con la misma cuenta podés pedir servicios y también ofrecer los tuyos, pero de a uno por vez: dentro de la
        app cambiás de modo con un interruptor.
      </AppText>

      <RoleOption
        icon="account-search-outline"
        title="Pedir servicios"
        body="Publicás lo que necesitás y elegís entre las ofertas que te lleguen."
        selected
        locked
      />
      <RoleOption
        icon="toolbox-outline"
        title="Ofrecer mis servicios"
        body="Te avisamos cuando alguien cerca necesita tu oficio y le mandás precio y horario."
        selected={isProvider}
        onPress={() => setIsProvider((v) => !v)}
      />

      {isProvider ? (
        <View style={styles.trades}>
          <AppText variant="heading">¿Qué oficios hacés?</AppText>
          <TradePicker value={trades} onChange={setTrades} error={errors.trades} />
        </View>
      ) : null}

      {errors.form ? (
        <View style={styles.formError} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{errors.form}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

type RoleOptionProps = {
  icon: 'account-search-outline' | 'toolbox-outline';
  title: string;
  body: string;
  selected: boolean;
  locked?: boolean;
  onPress?: () => void;
};

function RoleOption({ icon, title, body, selected, locked, onPress }: RoleOptionProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled: locked }}
      accessibilityLabel={`${title}. ${body}${locked ? '. Siempre incluido' : ''}`}
      disabled={locked}
      onPress={onPress}
      style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && { opacity: 0.85 }]}>
      <MaterialCommunityIcons name={icon} size={28} color={Palette.overol} />
      <View style={styles.flex}>
        <AppText variant="heading">{title}</AppText>
        <AppText variant="caption">{locked ? `${body} Siempre incluido.` : body}</AppText>
      </View>
      <MaterialCommunityIcons
        name={selected ? 'checkbox-marked' : 'checkbox-blank-outline'}
        size={26}
        color={locked ? Palette.muted : Palette.overol}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footerRow: { flexDirection: 'row', gap: Spacing.md },
  back: { minWidth: 110 },
  trades: { gap: Spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.card,
    borderWidth: 1.5,
    borderColor: Palette.line,
    backgroundColor: Palette.surface,
  },
  optionSelected: { borderColor: Palette.overol, backgroundColor: '#F4F7FB' },
  formError: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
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
