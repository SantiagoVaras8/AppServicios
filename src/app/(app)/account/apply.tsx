import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AvailabilityNotice } from '@/components/availability-notice';
import { PhotoSet } from '@/components/photo-set';
import { TradePicker } from '@/components/trade-picker';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckRow } from '@/components/ui/check-row';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { getCategory, type ServiceCategoryId } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-api';
import { ApiError, api, errorMessage } from '@/lib/backend';
import type { IdPhoto } from '@/lib/id-photo';
import {
  APPLICATION_LIMITS,
  cleanApplicationFields,
  criminalRecordRenewalOpen,
  needsLicense,
  needsVehicle,
  PHOTO_KINDS,
  photoRequirements,
  validateApplicationFields,
} from '@/lib/provider-application';
import type { ApplicationFields, ApplicationPhotoKind } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

type Step = 0 | 1 | 2 | 3 | 4 | 5 | 6;
type Errors = Record<string, string>;

const STEP_TITLES: Record<Step, string> = {
  0: 'Antes de empezar',
  1: 'Tu oficio',
  2: 'Tu lugar de trabajo',
  3: 'Fotos del lugar',
  4: 'Capacitación',
  5: 'Trabajos realizados',
  6: 'Revisar y enviar',
};

/** Qué campos y grupos de fotos se completan en cada paso (para saber a dónde volver si hay errores). */
const STEP_FIELDS: Record<Exclude<Step, 0>, string[]> = {
  1: ['trades', 'yearsExperience', 'about'],
  2: ['businessName', 'workAddress', 'workCity', 'workPhone', 'cuit', 'license', 'vehiclePlate'],
  3: ['photo_workplace', 'photo_tools', 'photo_selfieAtWork'],
  4: ['photo_training', 'photo_criminalRecord', 'photo_vehicle'],
  5: ['photo_pastWork', 'photos'],
  6: ['accepted24h', 'declaration', 'consent'],
};

type Form = Omit<ApplicationFields, 'yearsExperience'> & { yearsExperience: string };

const EMPTY_PHOTOS: Record<ApplicationPhotoKind, IdPhoto[]> = {
  workplace: [],
  tools: [],
  selfieAtWork: [],
  training: [],
  criminalRecord: [],
  vehicle: [],
  pastWork: [],
};

/** Solicitud para trabajar, por pasos. La revisa una persona del equipo antes de dar el alta. */
export default function ApplyScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, token } = useSession();
  const { data: application } = useQuery(api.getMyApplication);
  const fixing = application?.status === 'changes_requested';
  // Prestador aprobado que tiene que renovar el certificado de antecedentes (vencido o por vencer).
  const renewing =
    !fixing &&
    user.approvedTrades.length > 0 &&
    !user.suspension &&
    (application?.status === 'approved' || application?.status === 'rejected') &&
    criminalRecordRenewalOpen(user.criminalRecordValidUntil);

  const [step, setStep] = useState<Step>(0);
  const [form, setForm] = useState<Form>({
    trades: [],
    yearsExperience: '',
    about: '',
    businessName: '',
    workAddress: '',
    workCity: '',
    workPhone: user.phone,
    cuit: '',
    license: '',
    vehiclePlate: '',
  });
  const [photos, setPhotos] = useState(EMPTY_PHOTOS);
  const [accepted24h, setAccepted24h] = useState(false);
  const [declaration, setDeclaration] = useState(false);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [prefill, setPrefill] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: STEP_TITLES[step] });
  }, [navigation, step]);

  // Corrección o renovación: se cargan los datos y las fotos que ya había enviado.
  useEffect(() => {
    if (!(fixing || renewing) || !application || prefill !== 'idle') return;
    setPrefill('loading');
    setForm({
      trades: application.trades,
      yearsExperience: String(application.yearsExperience),
      about: application.about,
      businessName: application.businessName,
      workAddress: application.workAddress,
      workCity: application.workCity,
      workPhone: user.phone,
      cuit: application.cuit,
      license: application.license,
      vehiclePlate: application.vehiclePlate,
    });
    api
      .getMyApplicationPhotos(token)
      .then((stored) => {
        const next = { ...EMPTY_PHOTOS };
        for (const kind of PHOTO_KINDS) {
          next[kind] = stored[kind].map((base64) => ({ uri: `data:image/jpeg;base64,${base64}`, base64 }));
        }
        // Al renovar, el certificado viejo no sirve: tiene que subir uno nuevo.
        if (renewing) next.criminalRecord = [];
        setPhotos(next);
        setPrefill('done');
      })
      .catch(() => setPrefill('error'));
  }, [fixing, renewing, application, prefill, token, user.phone]);

  // Después de enviar se puede salir sin que "atrás" vuelva un paso.
  useEffect(() => {
    if (submitted) router.replace('/account/provider');
  }, [submitted, router]);

  usePreventRemove(step > 0 && !loading && !submitted, () => setStep((s) => (s - 1) as Step));

  const blocked =
    !!user.suspension ||
    application?.status === 'pending' ||
    (!fixing && !renewing && (application?.status === 'approved' || user.approvedTrades.length > 0));
  if (blocked) {
    if (!submitted) {
      return (
        <Screen>
          <EmptyState
            icon={user.suspension ? 'account-cancel-outline' : 'file-check-outline'}
            title={
              user.suspension
                ? 'Tu cuenta de prestador no está activa'
                : application?.status === 'pending'
                  ? 'Ya enviaste tu solicitud'
                  : 'Ya tenés el alta'
            }
            body={
              user.suspension
                ? 'Mientras tenga una suspensión o baja no podés enviar solicitudes.'
                : application?.status === 'pending'
                  ? 'La está revisando nuestro equipo. Te avisamos apenas tengamos una respuesta.'
                  : 'Tu cuenta de prestador ya está aprobada.'
            }
            action={<Button label="Volver" variant="outline" onPress={() => router.replace('/account/provider')} />}
          />
        </Screen>
      );
    }
    return null;
  }

  const trades = form.trades;
  const req = photoRequirements(trades);
  const set = <K extends keyof Form>(key: K) => (value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors(({ [key]: _cleared, form: _f, ...rest }) => rest);
  };
  const setPhotoKind = (kind: ApplicationPhotoKind) => (value: IdPhoto[]) => {
    setPhotos((p) => ({ ...p, [kind]: value }));
    setErrors(({ [`photo_${kind}`]: _cleared, photos: _p, form: _f, ...rest }) => rest);
  };

  function fields(): ApplicationFields {
    return cleanApplicationFields({
      ...form,
      yearsExperience: form.yearsExperience.trim() === '' ? NaN : Number(form.yearsExperience),
    });
  }

  /** Errores de un paso, con las mismas reglas que aplica el backend. */
  function stepErrors(target: Exclude<Step, 0>): Errors {
    const all: Errors = { ...(validateApplicationFields(fields()) as Errors) };
    for (const kind of PHOTO_KINDS) {
      const { min, max, title } = req[kind];
      const count = photos[kind].length;
      if (count < min) all[`photo_${kind}`] = min === 1 ? `Falta: ${title.toLowerCase()}.` : `Subí al menos ${min} fotos.`;
      else if (max > 0 && count > max) all[`photo_${kind}`] = `Máximo ${max} fotos.`;
    }
    if (!accepted24h) all.accepted24h = 'Tenés que aceptar que los pedidos pueden llegar las 24 h.';
    if (!declaration) all.declaration = 'Tenés que confirmar la declaración jurada.';
    if (!consent) all.consent = 'Sin tu consentimiento no podemos revisar tus documentos.';
    return Object.fromEntries(Object.entries(all).filter(([k]) => STEP_FIELDS[target].includes(k)));
  }

  function next() {
    if (step === 0) {
      setStep(1);
      return;
    }
    const e = stepErrors(step);
    setErrors(e);
    if (!Object.keys(e).length) setStep((step + 1) as Step);
  }

  async function submit() {
    const e = stepErrors(6);
    setErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      // Solo los grupos que corresponden a los oficios elegidos (p. ej. sin grúa no van fotos del vehículo).
      const payload = Object.fromEntries(
        PHOTO_KINDS.map((k) => [k, req[k].max > 0 ? photos[k].map((p) => p.base64) : []]),
      );
      await api.submitApplication(token, { fields: fields(), photos: payload, accepted24h, declaration, consent });
      setSubmitted(true);
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setErrors({ ...err.fields, form: err.message });
        const first = ([1, 2, 3, 4, 5, 6] as const).find((s) => STEP_FIELDS[s].some((k) => err.fields?.[k]));
        if (first) setStep(first);
      } else {
        setErrors({ form: errorMessage(err) });
      }
    } finally {
      setLoading(false);
    }
  }

  const footer =
    step === 0 ? (
      <Button
        label={fixing ? 'Empezar a corregir' : renewing ? 'Empezar la renovación' : 'Entendido, empezar'}
        icon="arrow-right"
        onPress={next}
      />
    ) : (
      <View style={styles.footerRow}>
        <Button
          label="Volver"
          variant="outline"
          onPress={() => setStep((step - 1) as Step)}
          disabled={loading}
          style={styles.back}
        />
        {step === 6 ? (
          <Button
            label={fixing ? 'Reenviar solicitud' : renewing ? 'Enviar renovación' : 'Enviar solicitud'}
            onPress={submit}
            loading={loading}
            style={styles.flex}
          />
        ) : (
          <Button label="Continuar" onPress={next} style={styles.flex} />
        )}
      </View>
    );

  return (
    <Screen footer={footer}>
      {step > 0 ? <AppText variant="caption">Paso {step} de 6</AppText> : null}

      {step === 0 ? (
        <>
          <AppText variant="display" accessibilityRole="header">
            {fixing ? 'Corregí tu solicitud' : renewing ? 'Renová tu certificado' : 'Solicitud para trabajar'}
          </AppText>
          {renewing ? (
            <Card accent>
              <AppText variant="heading">Tu certificado de antecedentes vence cada año</AppText>
              <AppText color={Palette.muted}>
                Ya cargamos lo que enviaste la última vez. Subí el certificado nuevo en el paso 4 y actualizá lo que haya
                cambiado. Mientras lo revisamos seguís trabajando hasta la fecha de vencimiento.
              </AppText>
            </Card>
          ) : null}
          {fixing && application?.reviewNote ? (
            <Card accent>
              <AppText variant="label" color={Palette.muted}>
                Lo que te pidió el equipo
              </AppText>
              <AppText variant="heading">“{application.reviewNote}”</AppText>
            </Card>
          ) : null}
          <AvailabilityNotice />
          <AppText color={Palette.muted}>
            Te vamos a pedir datos de tu negocio, fotos de tu lugar de trabajo, tus herramientas, tu capacitación y tu
            certificado de antecedentes. Una persona del equipo revisa todo antes de darte el alta.
          </AppText>
          <Fact icon="lightbulb-on-outline" text="Tené a mano tu CUIT, tu matrícula (si hacés gas o electricidad) y el certificado de antecedentes." />
          <Fact icon="shield-lock-outline" text="Tus documentos solo los ve el equipo de revisión. Nunca se muestran a los clientes." />
          {prefill === 'loading' ? <AppText variant="caption">Cargando lo que habías enviado…</AppText> : null}
          {prefill === 'error' ? (
            <AppText variant="caption" color={Palette.danger}>
              No pudimos cargar tus fotos anteriores: vas a tener que subirlas de nuevo.
            </AppText>
          ) : null}
        </>
      ) : null}

      {step === 1 ? (
        <>
          <View style={styles.block}>
            <AppText variant="heading">¿Qué oficios hacés?</AppText>
            <TradePicker value={trades} onChange={set('trades')} error={errors.trades} />
          </View>
          <TextField
            label="Años de experiencia"
            value={form.yearsExperience}
            onChangeText={(v) => set('yearsExperience')(v.replace(/\D/g, '').slice(0, 2))}
            keyboardType="number-pad"
            error={errors.yearsExperience}
          />
          <TextField
            label="Contanos sobre tu trabajo"
            value={form.about}
            onChangeText={set('about')}
            multiline
            maxLength={APPLICATION_LIMITS.aboutMax}
            placeholder="Ej: hace 10 años que hago instalaciones eléctricas domiciliarias y tableros. Trabajo con un ayudante."
            hint={`${form.about.trim().length}/${APPLICATION_LIMITS.aboutMax}. Mínimo ${APPLICATION_LIMITS.aboutMin} caracteres.`}
            error={errors.about}
          />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <TextField
            label="Nombre comercial (opcional)"
            value={form.businessName}
            onChangeText={set('businessName')}
            maxLength={APPLICATION_LIMITS.businessNameMax}
            error={errors.businessName}
          />
          <TextField
            label="Dirección del local o taller"
            value={form.workAddress}
            onChangeText={set('workAddress')}
            placeholder="Calle y número"
            maxLength={APPLICATION_LIMITS.addressMax}
            autoComplete="street-address"
            hint="La vamos a comparar con las fotos del local. No se muestra a los clientes."
            error={errors.workAddress}
          />
          <TextField
            label="Localidad"
            value={form.workCity}
            onChangeText={set('workCity')}
            maxLength={APPLICATION_LIMITS.cityMax}
            error={errors.workCity}
          />
          <TextField
            label="Teléfono"
            value={user.phone}
            editable={false}
            hint="Es el teléfono verificado de tu cuenta: te llamamos ahí y te avisamos el alta por SMS. Para cambiarlo, andá a Cuenta > Datos personales."
            error={errors.workPhone}
          />
          <TextField
            label="CUIT"
            value={form.cuit}
            onChangeText={(v) => set('cuit')(v.replace(/[^\d-]/g, '').slice(0, 13))}
            keyboardType="number-pad"
            placeholder="20-12345678-3"
            error={errors.cuit}
          />
          {needsLicense(trades) ? (
            <TextField
              label="Número de matrícula"
              value={form.license}
              onChangeText={set('license')}
              autoCapitalize="characters"
              maxLength={APPLICATION_LIMITS.licenseMax}
              hint="Obligatoria para gas y electricidad. La controlamos en el registro oficial."
              error={errors.license}
            />
          ) : null}
          {needsVehicle(trades) ? (
            <TextField
              label="Patente de la grúa"
              value={form.vehiclePlate}
              onChangeText={set('vehiclePlate')}
              autoCapitalize="characters"
              maxLength={9}
              placeholder="AB123CD"
              error={errors.vehiclePlate}
            />
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <AppText color={Palette.muted}>
            Fotos reales, sacadas por vos. Las comparamos con la dirección y buscamos que no estén copiadas de internet.
          </AppText>
          {(['workplace', 'tools', 'selfieAtWork'] as const).map((kind) => (
            <PhotoSet key={kind} requirement={req[kind]} value={photos[kind]} onChange={setPhotoKind(kind)} error={errors[`photo_${kind}`]} />
          ))}
        </>
      ) : null}

      {step === 4 ? (
        <>
          <AppText color={Palette.muted}>Que se lean bien los datos, sin reflejos ni partes tapadas.</AppText>
          {(needsVehicle(trades) ? (['training', 'criminalRecord', 'vehicle'] as const) : (['training', 'criminalRecord'] as const)).map(
            (kind) => (
              <PhotoSet key={kind} requirement={req[kind]} value={photos[kind]} onChange={setPhotoKind(kind)} error={errors[`photo_${kind}`]} />
            ),
          )}
          {!needsVehicle(trades) && photos.vehicle.length ? (
            <AppText variant="caption" color={Palette.danger}>
              Ya no elegiste grúa: las fotos del vehículo no se van a enviar.
            </AppText>
          ) : null}
        </>
      ) : null}

      {step === 5 ? (
        <>
          <AppText color={Palette.muted}>
            Si tenés fotos de trabajos que hiciste, sumalas: ayudan a aprobar tu solicitud más rápido. Es opcional.
          </AppText>
          <PhotoSet requirement={req.pastWork} value={photos.pastWork} onChange={setPhotoKind('pastWork')} error={errors.photo_pastWork} />
          {errors.photos ? <AppText color={Palette.danger}>{errors.photos}</AppText> : null}
        </>
      ) : null}

      {step === 6 ? (
        <>
          <Card>
            <Summary label="Oficios" value={trades.map((t: ServiceCategoryId) => getCategory(t).trade).join(', ')} />
            <Summary label="Experiencia" value={`${form.yearsExperience} años`} />
            <Summary label="Local" value={`${form.workAddress}, ${form.workCity}`} />
            <Summary label="Teléfono" value={user.phone} />
            <Summary label="CUIT" value={form.cuit} />
            {needsLicense(trades) ? <Summary label="Matrícula" value={form.license} /> : null}
            {needsVehicle(trades) ? <Summary label="Patente" value={form.vehiclePlate.toUpperCase()} /> : null}
            <Summary
              label="Fotos"
              value={`${PHOTO_KINDS.reduce((n, k) => n + (req[k].max ? photos[k].length : 0), 0)} en total`}
            />
          </Card>

          <CheckRow
            checked={accepted24h}
            onPress={() => {
              setAccepted24h((v) => !v);
              setErrors(({ accepted24h: _a, ...rest }) => rest);
            }}
            label="Entiendo que la app funciona las 24 horas y que, mientras esté en modo trabajo, me pueden llegar pedidos a cualquier hora."
            error={errors.accepted24h}
          />
          <CheckRow
            checked={declaration}
            onPress={() => {
              setDeclaration((v) => !v);
              setErrors(({ declaration: _d, ...rest }) => rest);
            }}
            label="Declaro bajo juramento que los datos, documentos y fotos son reales, son míos y están vigentes. Sé que si no lo son se rechaza la solicitud y se puede dar de baja la cuenta."
            error={errors.declaration}
          />
          <CheckRow
            checked={consent}
            onPress={() => {
              setConsent((v) => !v);
              setErrors(({ consent: _c, ...rest }) => rest);
            }}
            label="Doy mi consentimiento para que el equipo de revisión trate estos datos y documentos (incluido el certificado de antecedentes) solo para decidir mi alta, y que se guarden según la Política de privacidad."
            error={errors.consent}>
            <Button
              label="Leer la Política de privacidad"
              variant="ghost"
              compact
              icon="file-document-outline"
              onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}
            />
          </CheckRow>
        </>
      ) : null}

      {errors.form ? (
        <View style={styles.formError} accessibilityLiveRegion="assertive">
          <AppText color={Palette.danger}>{errors.form}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

function Fact({ icon, text }: { icon: 'lightbulb-on-outline' | 'shield-lock-outline'; text: string }) {
  return (
    <View style={styles.factRow}>
      <MaterialCommunityIcons name={icon} size={20} color={Palette.overol} />
      <AppText variant="label" style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <AppText variant="caption" style={styles.summaryLabel}>
        {label}
      </AppText>
      <AppText variant="label" style={styles.flex}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footerRow: { flexDirection: 'row', gap: Spacing.md },
  back: { minWidth: 110 },
  block: { gap: Spacing.sm },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryRow: { flexDirection: 'row', gap: Spacing.md },
  summaryLabel: { width: 92 },
  formError: { backgroundColor: Palette.dangerSoft, padding: 12, borderRadius: 10 },
});
