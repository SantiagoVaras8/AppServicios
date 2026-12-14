import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { StandingPill } from '@/components/review/standing-pill';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CheckRow } from '@/components/ui/check-row';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { getCategory } from '@/constants/services';
import { Palette, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api, type ReportSummary } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { MODERATION_LIMITS, reportReasonLabel } from '@/lib/reports';
import type { ModerationAction } from '@/lib/types';

const ACTION_LABEL: Record<ModerationAction, string> = {
  suspended: 'Suspendió',
  banned: 'Dio de baja definitiva',
  reinstated: 'Levantó la suspensión',
  report_resolved: 'Resolvió una denuncia',
};

function formatDate(ms: number) {
  return new Date(ms).toLocaleString('es-AR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Ficha de moderación de un prestador: denuncias, suspensión o baja, e historial. */
export default function ProviderModerationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, error } = useQuery((t) => api.getProviderModeration(t, String(id)));

  if (error || !data) {
    return (
      <Screen>
        <EmptyState icon="account-question-outline" title="No encontramos esa cuenta" body={error?.message ?? ''} />
      </Screen>
    );
  }

  const { user, reports, history, applicationId } = data;
  const open = reports.filter((r) => r.status === 'open');

  return (
    <Screen>
      <View style={styles.row}>
        <AppText variant="title" style={styles.flex}>
          {user.name}
        </AppText>
        <StandingPill standing={user.standing} />
      </View>
      {user.deletedAt ? (
        <Card>
          <AppText variant="label">El usuario borró su cuenta el {formatDate(user.deletedAt)}.</AppText>
        </Card>
      ) : null}

      <Section title="Cuenta">
        <Field label="Email" value={user.email} />
        <Field label="Teléfono" value={user.phone || '—'} />
        <Field label="Oficios aprobados" value={user.approvedTrades.map((t) => getCategory(t).trade).join(', ') || '—'} />
        <Field label="Trabajos terminados" value={String(user.jobsDone)} />
        <Field
          label="Antecedentes válidos hasta"
          value={user.criminalRecordValidUntil ? formatDate(user.criminalRecordValidUntil) : '—'}
        />
        <View style={styles.actionsRow}>
          {user.phone ? (
            <Button
              label="Llamar"
              variant="outline"
              compact
              icon="phone-outline"
              style={styles.flex}
              onPress={() => Linking.openURL(`tel:${user.phone.replace(/[^\d+]/g, '')}`)}
            />
          ) : null}
          {applicationId ? (
            <Button
              label="Ver solicitud"
              variant="outline"
              compact
              icon="file-document-outline"
              style={styles.flex}
              onPress={() => router.push({ pathname: '/review/[id]', params: { id: applicationId } })}
            />
          ) : null}
        </View>
      </Section>

      {user.suspension ? (
        <Card accent>
          <AppText variant="heading">
            {user.suspension.kind === 'permanent'
              ? 'Dado de baja en forma definitiva'
              : `Suspendido hasta el ${formatDate(user.suspension.until ?? 0)}`}
          </AppText>
          <AppText color={Palette.muted}>“{user.suspension.reason}”</AppText>
        </Card>
      ) : null}

      <Section title={`Denuncias abiertas (${open.length})`}>
        {open.length ? open.map((r) => <ReportItem key={r.id} report={r} />) : <AppText variant="caption">No tiene denuncias abiertas.</AppText>}
      </Section>

      {user.standing === 'suspended' ? <ReinstateForm userId={user.id} /> : null}
      {user.standing !== 'banned' && !user.deletedAt ? (
        <SuspendForm userId={user.id} name={user.name} openReports={open} suspended={user.standing === 'suspended'} />
      ) : null}

      {reports.some((r) => r.status === 'resolved') ? (
        <Section title="Denuncias resueltas">
          {reports
            .filter((r) => r.status === 'resolved')
            .map((r) => (
              <View key={r.id} style={styles.historyRow}>
                <AppText variant="label">
                  {reportReasonLabel(r.reason)} · {r.resolution === 'dismissed' ? 'Desestimada' : 'Con medida'}
                </AppText>
                <AppText variant="caption">“{r.resolutionNote}”</AppText>
              </View>
            ))}
        </Section>
      ) : null}

      <Section title="Historial de moderación">
        {history.length ? (
          history.map((h) => (
            <View key={h.id} style={styles.historyRow}>
              <AppText variant="label">
                {formatDate(h.at)} · {h.actorName}: {ACTION_LABEL[h.action]}
                {h.until ? ` hasta el ${formatDate(h.until)}` : ''}
              </AppText>
              {h.reason ? <AppText variant="caption">“{h.reason}”</AppText> : null}
            </View>
          ))
        ) : (
          <AppText variant="caption">Sin movimientos.</AppText>
        )}
      </Section>
    </Screen>
  );
}

/* ---------------- Una denuncia abierta ---------------- */

function ReportItem({ report }: { report: ReportSummary }) {
  const resolve = useAction(api.resolveReport);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  return (
    <Card accent={report.serious}>
      <AppText variant="heading">
        {report.serious ? 'GRAVE · ' : ''}
        {reportReasonLabel(report.reason)}
      </AppText>
      <AppText>“{report.description}”</AppText>
      <AppText variant="caption">
        De {report.reporterName} · {report.service} · {formatDate(report.createdAt)}
      </AppText>
      {open ? (
        <View style={styles.block}>
          <TextField
            label="Qué se decidió"
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={MODERATION_LIMITS.reasonMax}
            hint="Queda en el historial. Al cliente solo le avisamos que se revisó."
            error={resolve.error?.fields?.reason ?? resolve.error?.message}
          />
          <View style={styles.actionsRow}>
            <Button
              label="Desestimar"
              variant="outline"
              compact
              style={styles.flex}
              loading={resolve.pending}
              onPress={() => resolve.run(report.id, { resolution: 'dismissed', note })}
            />
            <Button
              label="Medida tomada"
              variant="secondary"
              compact
              style={styles.flex}
              loading={resolve.pending}
              onPress={() => resolve.run(report.id, { resolution: 'action_taken', note })}
            />
          </View>
        </View>
      ) : (
        <Button label="Resolver sin suspender" variant="ghost" compact onPress={() => setOpen(true)} />
      )}
    </Card>
  );
}

/* ---------------- Suspender o dar de baja ---------------- */

function SuspendForm({
  userId,
  name,
  openReports,
  suspended,
}: {
  userId: string;
  name: string;
  openReports: ReportSummary[];
  suspended: boolean;
}) {
  const suspend = useAction(api.suspendProvider);
  const [kind, setKind] = useState<'temporary' | 'permanent'>('temporary');
  const [days, setDays] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [linked, setLinked] = useState<string[]>(() => openReports.map((r) => r.id));
  const [done, setDone] = useState<string | null>(null);
  const fields = suspend.error?.fields;
  const ready = reason.trim().length >= MODERATION_LIMITS.reasonMin && (kind === 'permanent' || days !== null);

  async function submit() {
    const ok = await confirmAction(
      kind === 'permanent' ? 'Dar de baja definitiva' : 'Suspender prestador',
      kind === 'permanent'
        ? `${name} pierde los oficios aprobados y no puede volver a pedir el alta. Sus trabajos asignados vuelven a recibir ofertas. Se le avisa por email y SMS.`
        : `${name} no recibe pedidos durante ${days} días. Sus trabajos asignados vuelven a recibir ofertas. Se le avisa por email y SMS.`,
      kind === 'permanent' ? 'Dar de baja' : 'Suspender',
    );
    if (!ok) return;
    const result = await suspend.run(userId, { kind, days: days ?? undefined, reason, reportIds: linked });
    if (result) {
      setDone(
        result.released
          ? result.released === 1
            ? 'Listo. Se liberó 1 trabajo asignado: el cliente ya fue avisado.'
            : `Listo. Se liberaron ${result.released} trabajos asignados: los clientes ya fueron avisados.`
          : 'Listo.',
      );
      setReason('');
    }
  }

  return (
    <Section title={suspended ? 'Cambiar la medida (reemplaza la suspensión actual)' : 'Suspender o dar de baja'}>
      <View style={styles.chips} accessibilityRole="radiogroup">
        <Chip role="radio" label="Suspender por un tiempo" selected={kind === 'temporary'} onPress={() => setKind('temporary')} />
        <Chip role="radio" label="Baja definitiva" selected={kind === 'permanent'} onPress={() => setKind('permanent')} />
      </View>
      {kind === 'temporary' ? (
        <View style={styles.block}>
          <AppText variant="label">Duración</AppText>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {MODERATION_LIMITS.suspensionDays.map((d) => (
              <Chip key={d} role="radio" label={`${d} días`} selected={days === d} onPress={() => setDays(d)} />
            ))}
          </View>
          {fields?.days ? <AppText color={Palette.danger}>{fields.days}</AppText> : null}
        </View>
      ) : null}
      <TextField
        label="Motivo"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={MODERATION_LIMITS.reasonMax}
        hint="Lo recibe el prestador por email. Sé concreto y sin datos del denunciante."
        error={fields?.reason}
      />
      {openReports.length ? (
        <View style={styles.block}>
          <AppText variant="label">Denuncias que se cierran con esta medida</AppText>
          {openReports.map((r) => (
            <CheckRow
              key={r.id}
              checked={linked.includes(r.id)}
              onPress={() => setLinked((l) => (l.includes(r.id) ? l.filter((x) => x !== r.id) : [...l, r.id]))}
              label={`${reportReasonLabel(r.reason)} (${formatDate(r.createdAt)})`}
            />
          ))}
        </View>
      ) : null}
      {suspend.error && !fields ? <AppText color={Palette.danger}>{suspend.error.message}</AppText> : null}
      {done ? <AppText color={Palette.ok}>{done}</AppText> : null}
      <Button
        label={kind === 'permanent' ? 'Dar de baja definitiva' : 'Suspender'}
        variant="danger"
        icon={kind === 'permanent' ? 'account-remove-outline' : 'account-cancel-outline'}
        onPress={submit}
        loading={suspend.pending}
        disabled={!ready}
      />
    </Section>
  );
}

function ReinstateForm({ userId }: { userId: string }) {
  const reinstate = useAction(api.reinstateProvider);
  const [reason, setReason] = useState('');
  return (
    <Section title="Levantar la suspensión">
      <TextField
        label="Motivo"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={MODERATION_LIMITS.reasonMax}
        error={reinstate.error?.fields?.reason ?? reinstate.error?.message}
      />
      <Button
        label="Levantar suspensión"
        variant="secondary"
        icon="account-check-outline"
        onPress={() => reinstate.run(userId, { reason })}
        loading={reinstate.pending}
        disabled={reason.trim().length < MODERATION_LIMITS.reasonMin}
      />
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <AppText variant="caption" style={styles.fieldLabel}>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  block: { gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm },
  field: { flexDirection: 'row', gap: Spacing.md },
  fieldLabel: { width: 120 },
  historyRow: { gap: 2, paddingVertical: 4 },
});
