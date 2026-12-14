import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StatusPill } from '@/components/review/status-pill';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { getCategory } from '@/constants/services';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useAction, useQuery } from '@/hooks/use-api';
import { api, type ReviewDecision, type ReviewMedia } from '@/lib/backend';
import { confirmAction } from '@/lib/confirm';
import { APPLICATION_LIMITS, PHOTO_KINDS, photoRequirements, reviewChecklist } from '@/lib/provider-application';
import type { ApplicationAction } from '@/lib/types';
import { useSession } from '@/providers/auth-provider';

const ACTION_LABEL: Record<ApplicationAction, string> = {
  submitted: 'Envió la solicitud',
  resubmitted: 'Reenvió la solicitud corregida',
  approved: 'Aprobó',
  rejected: 'Rechazó',
  changes_requested: 'Pidió cambios',
  documents_viewed: 'Abrió el DNI y las fotos',
  withdrawn: 'Retiró la solicitud (borró su cuenta)',
  photos_purged: 'Se borraron las fotos (política de guarda)',
};

function formatDate(ms: number) {
  return new Date(ms).toLocaleString('es-AR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatCuit(cuit: string) {
  return cuit.length === 11 ? `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}` : cuit;
}

export default function ReviewApplicationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const router = useRouter();
  const { data, error } = useQuery((t) => api.getApplicationForReview(t, String(id)));
  const [media, setMedia] = useState<ReviewMedia | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const review = useAction(api.reviewApplication);

  useEffect(() => {
    let cancelled = false;
    api
      .getReviewMedia(token, String(id))
      .then((m) => !cancelled && setMedia(m))
      .catch(() => !cancelled && setMediaError(true));
    return () => {
      cancelled = true;
    };
  }, [token, id]);

  if (error || !data) {
    return (
      <Screen>
        <EmptyState icon="file-question-outline" title="No encontramos la solicitud" body={error?.message ?? 'Probá volver a la lista.'} />
      </Screen>
    );
  }

  const { application: app, applicant, actorNames } = data;
  const checklist = reviewChecklist(app.trades);
  const req = photoRequirements(app.trades);
  const pending = app.status === 'pending';
  const allChecked = checklist.every((c) => checked.includes(c.id));
  const fields = review.error?.fields;

  async function decide(decision: ReviewDecision) {
    if (decision === 'reject') {
      const ok = await confirmAction(
        'Rechazar solicitud',
        `Se le avisa a ${applicant.name} por email y SMS. Puede enviar una nueva solicitud más adelante.`,
        'Rechazar',
      );
      if (!ok) return;
    }
    await review.run(app.id, { decision, note, checklist: checked });
  }

  const toggle = (itemId: string) =>
    setChecked((c) => (c.includes(itemId) ? c.filter((x) => x !== itemId) : [...c, itemId]));

  return (
    <Screen>
      <View style={styles.row}>
        <AppText variant="title" style={styles.flex}>
          {applicant.name}
        </AppText>
        <StatusPill status={app.status} />
      </View>
      {app.renewalOf ? (
        <Card accent>
          <AppText variant="label">Renovación anual del certificado de antecedentes de un prestador ya aprobado.</AppText>
        </Card>
      ) : null}
      {app.status === 'approved' ? (
        <Button
          label="Ver denuncias y suspender"
          variant="outline"
          compact
          icon="account-alert-outline"
          onPress={() => router.push({ pathname: '/review/provider/[id]', params: { id: applicant.id } })}
        />
      ) : null}

      <Section title="Cuenta">
        <Field label="Email" value={applicant.email} />
        <Field label="Teléfono de la cuenta" value={applicant.phone || '—'} />
        <Field label="Cuenta creada" value={formatDate(applicant.createdAt)} />
        <Field
          label="Identidad"
          value={
            applicant.identity?.status === 'verified'
              ? 'Verificada'
              : applicant.identity?.status === 'rejected'
                ? 'Rechazada'
                : 'Sin verificar: controlá el DNI'
          }
        />
      </Section>

      <Section title="DNI">
        {media?.identity ? (
          <View style={styles.photoGrid}>
            {[media.identity.front, media.identity.back].map((b64, i) => (
              <Thumb key={i} base64={b64} label={i === 0 ? 'Frente' : 'Dorso'} onOpen={setViewing} wide />
            ))}
          </View>
        ) : (
          <AppText variant="caption">{mediaError ? 'No se pudieron cargar las fotos.' : media ? 'No hay fotos del DNI.' : 'Cargando…'}</AppText>
        )}
      </Section>

      <Section title="Datos de trabajo">
        <Field label="Oficios" value={app.trades.map((t) => getCategory(t).trade).join(', ')} />
        <Field label="Experiencia" value={`${app.yearsExperience} años`} />
        <Field label="Sobre su trabajo" value={app.about} />
        {app.businessName ? <Field label="Nombre comercial" value={app.businessName} /> : null}
        <Field label="Local o taller" value={`${app.workAddress}, ${app.workCity}`} />
        <Field label="Teléfono (verificado por SMS)" value={app.workPhone} />
        <Field label="CUIT" value={formatCuit(app.cuit)} />
        {app.license ? <Field label="Matrícula" value={app.license} /> : null}
        {app.vehiclePlate ? <Field label="Patente" value={app.vehiclePlate} /> : null}
        <Field label="Aceptó el aviso 24 h" value={formatDate(app.accepted24hAt)} />
        <Field label="Declaración jurada" value={formatDate(app.declarationAt)} />
        {app.consentAt ? <Field label="Consentimiento (Ley 25.326)" value={formatDate(app.consentAt)} /> : null}
        <View style={styles.actionsRow}>
          <Button
            label="Ver en el mapa"
            variant="outline"
            compact
            icon="map-search-outline"
            style={styles.flex}
            onPress={() =>
              Linking.openURL(
                `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${app.workAddress}, ${app.workCity}, Argentina`)}`,
              )
            }
          />
          <Button
            label="Llamar"
            variant="outline"
            compact
            icon="phone-outline"
            style={styles.flex}
            onPress={() => Linking.openURL(`tel:${app.workPhone.replace(/[^\d+]/g, '')}`)}
          />
        </View>
      </Section>

      {app.photosPurgedAt ? (
        <Card>
          <AppText variant="label">
            Las fotos de esta solicitud se borraron el {formatDate(app.photosPurgedAt)} por la política de guarda de datos.
          </AppText>
        </Card>
      ) : null}

      {PHOTO_KINDS.filter((k) => app.photoCounts[k] > 0 && !app.photosPurgedAt).map((kind) => (
        <Section key={kind} title={req[kind].title}>
          {media ? (
            <View style={styles.photoGrid}>
              {media.photos[kind].map((b64, i) => (
                <Thumb key={i} base64={b64} label={`${req[kind].title} ${i + 1}`} onOpen={setViewing} />
              ))}
            </View>
          ) : (
            <AppText variant="caption">{mediaError ? 'No se pudieron cargar las fotos.' : 'Cargando…'}</AppText>
          )}
        </Section>
      ))}

      <Section title="Historial">
        {app.history.map((h, i) => (
          <View key={i} style={styles.historyRow}>
            <AppText variant="label">
              {formatDate(h.at)} · {actorNames[h.actorId] ?? 'Desconocido'}: {ACTION_LABEL[h.action]}
            </AppText>
            {h.note ? <AppText variant="caption">“{h.note}”</AppText> : null}
          </View>
        ))}
      </Section>

      {pending ? (
        <Section title="Tu decisión">
          <AppText variant="caption">Para aprobar tenés que haber controlado y marcado cada punto.</AppText>
          {checklist.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: checked.includes(item.id) }}
              accessibilityLabel={item.label}
              onPress={() => toggle(item.id)}
              style={({ pressed }) => [styles.check, pressed && { opacity: 0.85 }]}>
              <MaterialCommunityIcons
                name={checked.includes(item.id) ? 'checkbox-marked' : 'checkbox-blank-outline'}
                size={24}
                color={Palette.overol}
              />
              <AppText variant="label" style={styles.flex}>
                {item.label}
              </AppText>
            </Pressable>
          ))}
          {fields?.checklist ? <AppText color={Palette.danger}>{fields.checklist}</AppText> : null}
          <TextField
            label="Mensaje para el trabajador"
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={APPLICATION_LIMITS.reviewNoteMax}
            hint="Obligatorio si pedís cambios o rechazás. Lo recibe por email y en la app."
            error={fields?.note}
          />
          {review.error && !fields ? <AppText color={Palette.danger}>{review.error.message}</AppText> : null}
          <Button
            label="Aprobar y dar de alta"
            icon="check-decagram-outline"
            onPress={() => decide('approve')}
            loading={review.pending}
            disabled={!allChecked || review.pending}
            accessibilityHint={allChecked ? undefined : 'Primero marcá todos los controles'}
          />
          <Button label="Pedir cambios" variant="secondary" icon="file-edit-outline" onPress={() => decide('changes')} disabled={review.pending} />
          <Button label="Rechazar" variant="danger" icon="close-circle-outline" onPress={() => decide('reject')} disabled={review.pending} />
        </Section>
      ) : (
        <Card>
          <AppText variant="label">
            {app.status === 'changes_requested'
              ? 'Esperando que el trabajador corrija la solicitud.'
              : `Resuelta el ${app.decidedAt ? formatDate(app.decidedAt) : '—'}.`}
          </AppText>
          <AppText variant="caption">Se le avisó al trabajador por email, SMS y en la app.</AppText>
        </Card>
      )}

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <SafeAreaView style={styles.viewer}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar foto" style={styles.viewerClose} onPress={() => setViewing(null)}>
            <MaterialCommunityIcons name="close" size={28} color="#FFFFFF" />
          </Pressable>
          {viewing ? (
            <Image source={{ uri: `data:image/jpeg;base64,${viewing}` }} style={styles.viewerImage} contentFit="contain" />
          ) : null}
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="heading">{title}</AppText>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <AppText variant="caption">{label}</AppText>
      <AppText variant="label">{value}</AppText>
    </View>
  );
}

function Thumb({ base64, label, onOpen, wide }: { base64: string; label: string; onOpen: (b64: string) => void; wide?: boolean }) {
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={`${label}. Ampliar`}
      onPress={() => onOpen(base64)}
      style={[styles.thumb, wide && styles.thumbWide]}>
      <Image source={{ uri: `data:image/jpeg;base64,${base64}` }} style={styles.fill} contentFit="cover" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  section: { gap: Spacing.sm },
  sectionBody: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    backgroundColor: Palette.surface,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Palette.line,
  },
  field: { gap: 2 },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  thumb: { width: '31%', aspectRatio: 1, borderRadius: Radius.field, overflow: 'hidden', backgroundColor: Palette.paper },
  thumbWide: { width: '48%', aspectRatio: 1.586 },
  historyRow: { gap: 2 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, paddingVertical: 4 },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  viewerClose: { alignSelf: 'flex-end', padding: Spacing.lg },
  viewerImage: { flex: 1, margin: Spacing.lg },
});
