import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { AvailabilityNotice } from '@/components/availability-notice';
import { LiveDot } from '@/components/live-dot';
import { TradePicker } from '@/components/trade-picker';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { getCategory, type ServiceCategoryId } from '@/constants/services';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { useNow } from '@/hooks/use-now';
import { api, type MyApplication } from '@/lib/backend';
import { DATA_CONTROLLER } from '@/lib/legal';
import { criminalRecordRenewalOpen } from '@/lib/provider-application';
import type { SuspensionInfo } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

function formatDate(ms: number) {
  return new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function formatDay(ms: number) {
  return new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
}

function tradeNames(trades: ServiceCategoryId[]) {
  return trades.map((t) => getCategory(t).trade).join(', ');
}

/**
 * Cuenta > Generar ganancias > Ofrecer servicios. Única puerta de entrada al modo trabajo.
 * Sin solicitud aprobada muestra cómo pedir el alta; con el alta, elige oficios y entra a trabajar.
 */
export default function OfferServicesScreen() {
  const { user } = useSession();
  const { data: application } = useQuery(api.getMyApplication);

  if (user.suspension) return <SuspendedProvider suspension={user.suspension} />;
  if (user.approvedTrades.length) return <ApprovedProvider application={application ?? null} />;
  if (application?.status === 'pending') return <PendingApplication app={application} />;
  if (application?.status === 'changes_requested') return <ChangesRequested app={application} />;
  return <ApplyIntro rejected={application?.status === 'rejected' ? application : null} />;
}

/* ---------------- Sin solicitud (o rechazada): cómo pedir el alta ---------------- */

const REQUIREMENTS: { icon: IconName; text: string }[] = [
  { icon: 'map-marker-outline', text: 'La dirección de tu local o taller y un teléfono de trabajo.' },
  { icon: 'card-account-details-outline', text: 'Tu CUIT (monotributo o responsable inscripto).' },
  { icon: 'storefront-outline', text: 'Fotos reales de tu lugar de trabajo y de tus herramientas.' },
  { icon: 'certificate-outline', text: 'Constancias de tu capacitación. Para gas y electricidad, tu matrícula.' },
  { icon: 'file-document-check-outline', text: 'El certificado de antecedentes penales (de menos de 90 días).' },
  { icon: 'image-multiple-outline', text: 'Si tenés, fotos de trabajos que hiciste.' },
];

function ApplyIntro({ rejected }: { rejected: MyApplication | null }) {
  const router = useRouter();
  return (
    <Screen
      footer={
        <Button
          label={rejected ? 'Enviar una nueva solicitud' : 'Quiero trabajar'}
          icon="arrow-right"
          onPress={() => router.push('/account/apply')}
        />
      }>
      <View style={styles.hero}>
        <AppText variant="display" accessibilityRole="header">
          Generá ganancias con tu oficio
        </AppText>
        <AppText color={Palette.muted}>
          Para cuidar a los clientes, cada trabajador pasa por una revisión hecha por una persona de nuestro equipo
          antes de poder recibir pedidos.
        </AppText>
      </View>

      {rejected ? (
        <Card accent>
          <AppText variant="heading">Tu solicitud anterior no fue aprobada</AppText>
          {rejected.reviewNote ? <AppText color={Palette.muted}>“{rejected.reviewNote}”</AppText> : null}
          <AppText variant="caption">Si ya resolviste lo que te indicamos, podés enviar una nueva solicitud.</AppText>
        </Card>
      ) : null}

      <AvailabilityNotice />

      <Card>
        <AppText variant="heading">Qué vas a necesitar</AppText>
        {REQUIREMENTS.map((r) => (
          <View key={r.icon} style={styles.factRow}>
            <MaterialCommunityIcons name={r.icon} size={20} color={Palette.overol} />
            <AppText variant="label" style={styles.flex}>
              {r.text}
            </AppText>
          </View>
        ))}
      </Card>

      <View style={styles.factRow}>
        <MaterialCommunityIcons name="shield-lock-outline" size={20} color={Palette.muted} />
        <AppText variant="caption" style={styles.flex}>
          Tus documentos solo los ve el equipo de revisión. Nunca se muestran a los clientes.
        </AppText>
      </View>
    </Screen>
  );
}

/* ---------------- En revisión ---------------- */

function PendingApplication({ app }: { app: MyApplication }) {
  const { user } = useSession();
  return (
    <Screen>
      <View style={styles.hero}>
        <AppText variant="display" accessibilityRole="header">
          Tu solicitud está en revisión
        </AppText>
        <AppText color={Palette.muted}>
          Una persona de nuestro equipo está controlando tus datos y fotos. Puede que te llamemos al {app.workPhone}{' '}
          para confirmarlos.
        </AppText>
      </View>

      <Card>
        <Step done icon="check" title="Solicitud enviada" detail={formatDate(app.submittedAt)} />
        <Step current icon="account-search-outline" title="Revisión del equipo" detail="Tarda hasta 72 horas hábiles." />
        <Step icon="check-decagram-outline" title="Alta para trabajar" detail={`Te avisamos por email a ${user.email} y por SMS.`} last />
      </Card>

      <Card>
        <AppText variant="label" color={Palette.muted}>
          Oficios pedidos
        </AppText>
        <AppText variant="heading">{tradeNames(app.trades)}</AppText>
      </Card>
    </Screen>
  );
}

function Step({
  icon,
  title,
  detail,
  done,
  current,
  last,
}: {
  icon: IconName;
  title: string;
  detail: string;
  done?: boolean;
  current?: boolean;
  last?: boolean;
}) {
  const color = done ? Palette.ok : current ? Palette.senal : Palette.line;
  return (
    <View style={styles.step} accessible accessibilityLabel={`${title}. ${detail}${done ? '. Listo' : current ? '. En curso' : ''}`}>
      <View style={styles.stepRail}>
        <View style={[styles.stepDot, { backgroundColor: color }]}>
          <MaterialCommunityIcons name={icon} size={16} color={done || current ? '#FFFFFF' : Palette.muted} />
        </View>
        {last ? null : <View style={styles.stepLine} />}
      </View>
      <View style={[styles.flex, styles.stepText]}>
        <AppText variant="heading" color={done || current ? Palette.ink : Palette.muted}>
          {title}
        </AppText>
        <AppText variant="caption">{detail}</AppText>
      </View>
    </View>
  );
}

/* ---------------- Le pidieron cambios ---------------- */

function ChangesRequested({ app }: { app: MyApplication }) {
  const router = useRouter();
  return (
    <Screen footer={<Button label="Corregir solicitud" icon="file-edit-outline" onPress={() => router.push('/account/apply')} />}>
      <View style={styles.hero}>
        <AppText variant="display" accessibilityRole="header">
          Hay que corregir tu solicitud
        </AppText>
        <AppText color={Palette.muted}>Revisamos tus datos y necesitamos que cambies algo antes de darte el alta.</AppText>
      </View>
      <Card accent>
        <AppText variant="label" color={Palette.muted}>
          Mensaje del equipo de revisión
        </AppText>
        <AppText variant="heading">“{app.reviewNote}”</AppText>
      </Card>
      <AppText variant="caption">
        Tus datos y fotos anteriores ya están cargados: cambiá lo que te pedimos y volvé a enviarla.
      </AppText>
    </Screen>
  );
}

/* ---------------- Suspendido o dado de baja ---------------- */

function SuspendedProvider({ suspension }: { suspension: SuspensionInfo }) {
  const permanent = suspension.kind === 'permanent';
  return (
    <Screen>
      <View style={styles.hero}>
        <AppText variant="display" accessibilityRole="header">
          {permanent ? 'Tu cuenta de prestador fue dada de baja' : 'Tu cuenta de prestador está suspendida'}
        </AppText>
        <AppText color={Palette.muted}>
          {permanent
            ? 'Ya no vas a recibir pedidos. Podés seguir usando la app para pedir servicios.'
            : `No vas a recibir pedidos hasta el ${formatDay(suspension.until ?? suspension.at)}. Mientras tanto podés seguir pidiendo servicios.`}
        </AppText>
      </View>
      <Card accent>
        <AppText variant="label" color={Palette.muted}>
          Motivo
        </AppText>
        <AppText variant="heading">“{suspension.reason}”</AppText>
        <AppText variant="caption">Decidido el {formatDate(suspension.at)} por el equipo de revisión.</AppText>
      </Card>
      <AppText variant="caption">
        Si creés que es un error, escribinos a {DATA_CONTROLLER.email} para pedir que se revise la decisión.
      </AppText>
    </Screen>
  );
}

/* ---------------- Certificado de antecedentes (renovación anual) ---------------- */

function CriminalRecordStatus({ application }: { application: MyApplication | null }) {
  const router = useRouter();
  const { user } = useSession();
  const now = useNow(60_000);
  const validUntil = user.criminalRecordValidUntil;
  if (typeof validUntil !== 'number') return null;
  const expired = validUntil <= now;
  const renewal = application?.renewalOf ? application : null;

  if (renewal?.status === 'pending') {
    return (
      <Card>
        <AppText variant="heading">Renovación en revisión</AppText>
        <AppText variant="caption">
          Recibimos tu certificado nuevo. {expired ? 'Cuando lo aprobemos vas a poder volver a trabajar.' : `Seguís trabajando hasta el ${formatDay(validUntil)}.`}
        </AppText>
      </Card>
    );
  }
  if (renewal?.status === 'changes_requested') {
    return (
      <Card accent>
        <AppText variant="heading">Corregí tu renovación</AppText>
        <AppText color={Palette.muted}>“{renewal.reviewNote}”</AppText>
        <Button label="Corregir" icon="file-edit-outline" variant="secondary" onPress={() => router.push('/account/apply')} />
      </Card>
    );
  }
  if (!criminalRecordRenewalOpen(validUntil, now)) {
    return (
      <AppText variant="caption">Tu certificado de antecedentes vale hasta el {formatDay(validUntil)}.</AppText>
    );
  }
  return (
    <Card accent>
      <AppText variant="heading">
        {expired ? 'Venció tu certificado de antecedentes' : `Tu certificado vence el ${formatDay(validUntil)}`}
      </AppText>
      <AppText color={Palette.muted}>
        {expired
          ? 'No vas a recibir pedidos hasta que subas uno nuevo y lo aprobemos.'
          : 'Subí uno nuevo antes de esa fecha para seguir recibiendo pedidos.'}
      </AppText>
      {renewal?.status === 'rejected' && renewal.reviewNote ? (
        <AppText variant="caption">Tu última renovación no fue aprobada: “{renewal.reviewNote}”</AppText>
      ) : null}
      <Button label="Renovar certificado" icon="file-upload-outline" variant="secondary" onPress={() => router.push('/account/apply')} />
    </Card>
  );
}

/* ---------------- Aprobado: elegir oficios y trabajar ---------------- */

function ApprovedProvider({ application }: { application: MyApplication | null }) {
  const router = useRouter();
  const { user } = useSession();
  const now = useNow(60_000);
  const expired = typeof user.criminalRecordValidUntil === 'number' && user.criminalRecordValidUntil <= now;
  const [trades, setTrades] = useState<ServiceCategoryId[]>(user.trades);
  const [saved, setSaved] = useState(false);
  const save = useAction(api.updateTrades);
  const changeMode = useAction(api.setMode);
  const working = user.mode === 'provider';

  const changed = trades.length !== user.trades.length || trades.some((t) => !user.trades.includes(t));
  const pending = save.pending || changeMode.pending;
  const error = save.error?.fields?.trades ?? save.error?.message ?? changeMode.error?.message ?? null;

  function pick(value: ServiceCategoryId[]) {
    setTrades(value);
    setSaved(false);
    save.clearError();
    changeMode.clearError();
  }

  async function saveTrades() {
    if (!changed) return true;
    const ok = !!(await save.run(trades));
    if (ok) setSaved(true);
    return ok;
  }

  async function startWorking() {
    if (!trades.length || !(await saveTrades())) return;
    if (await changeMode.run('provider')) router.navigate('/');
  }

  return (
    <Screen
      footer={
        working ? (
          <View style={styles.footer}>
            {changed ? (
              <Button label="Guardar oficios" variant="secondary" onPress={saveTrades} loading={save.pending} disabled={pending} />
            ) : (
              <Button label="Ver pedidos" icon="bell-ring-outline" onPress={() => router.navigate('/')} />
            )}
            <Button
              label="Dejar de trabajar"
              variant="outline"
              icon="power"
              onPress={() => changeMode.run('client')}
              loading={changeMode.pending}
              disabled={pending}
            />
          </View>
        ) : (
          <Button
            label={changed ? 'Guardar y empezar a trabajar' : 'Empezar a trabajar'}
            icon="play"
            onPress={startWorking}
            loading={pending}
            disabled={!trades.length || expired}
            accessibilityHint={
              expired ? 'Primero renová tu certificado de antecedentes' : trades.length ? undefined : 'Primero activá al menos un oficio'
            }
          />
        )
      }>
      {working ? (
        <Card style={styles.statusCard}>
          <View style={styles.statusRow}>
            <LiveDot />
            <AppText style={styles.statusTitle}>Estás trabajando</AppText>
          </View>
          <AppText color="rgba(255,255,255,0.85)">
            Te llegan los pedidos de tus oficios. Los ves en el inicio, y tus ofertas y trabajos en Actividad.
          </AppText>
        </Card>
      ) : (
        <View style={styles.hero}>
          <View style={styles.approvedPill}>
            <MaterialCommunityIcons name="check-decagram" size={16} color={Palette.ok} />
            <AppText style={styles.approvedText}>Cuenta de prestador aprobada</AppText>
          </View>
          <AppText variant="display" accessibilityRole="header">
            ¿Salís a trabajar?
          </AppText>
        </View>
      )}

      <CriminalRecordStatus application={application} />

      {working ? null : <AvailabilityNotice compact />}

      <View style={styles.section}>
        <AppText variant="title">Tus oficios</AppText>
        <AppText variant="caption">
          Te avisamos solo de los pedidos de los oficios que actives. Para sumar uno nuevo hace falta otra revisión.
        </AppText>
        <TradePicker value={trades} onChange={pick} options={user.approvedTrades} />
        {!trades.length ? (
          <AppText variant="caption" color={working ? Palette.danger : Palette.muted}>
            {working
              ? 'Si no activás ningún oficio y guardás, dejás de trabajar.'
              : 'Activá al menos un oficio para empezar a trabajar.'}
          </AppText>
        ) : null}
        {saved && !changed && !error ? <AppText color={Palette.ok}>Oficios guardados.</AppText> : null}
        {error ? (
          <AppText color={Palette.danger} accessibilityLiveRegion="assertive">
            {error}
          </AppText>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: Spacing.sm },
  hero: { gap: Spacing.sm },
  section: { gap: Spacing.md },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusCard: { backgroundColor: Palette.overol, borderColor: Palette.overol },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusTitle: { fontFamily: Fonts.display, fontSize: 30, lineHeight: 34, color: '#FFFFFF' },
  approvedPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    backgroundColor: Palette.okSoft,
  },
  approvedText: { fontFamily: Fonts.semibold, fontSize: 13, color: Palette.ok },
  step: { flexDirection: 'row', gap: Spacing.md },
  stepRail: { alignItems: 'center' },
  stepDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  stepLine: { width: 2, flex: 1, minHeight: 18, backgroundColor: Palette.line, marginVertical: 2 },
  stepText: { paddingBottom: Spacing.md, gap: 2 },
});
