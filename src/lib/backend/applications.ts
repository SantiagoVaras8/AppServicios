import AsyncStorage from '@react-native-async-storage/async-storage';

import { getCategory } from '@/constants/services';
import { randomId } from '@/lib/crypto';
import { firstName } from '@/lib/format';
import { addMonths, RETENTION } from '@/lib/legal';
import {
  APPLICATION_LIMITS,
  cleanApplicationFields,
  criminalRecordRenewalOpen,
  PHOTO_KINDS,
  photoRequirements,
  reviewChecklist,
  validateApplicationFields,
} from '@/lib/provider-application';
import type {
  ApplicationAction,
  ApplicationFields,
  ApplicationPhotoKind,
  IdentityInfo,
  ProviderApplication,
  UserRecord,
} from '@/lib/types';
import { cleanText } from '@/lib/validation';

import { activeSuspension, requireMember, requireReviewer } from './auth';
import { APPLICATION_KEY_PREFIX, db, getById } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { checkJpegBase64, readIdentityDocuments } from './identity';
import { pushNotification } from './notifications';
import { queueEmail, queueSms, REVIEW_INBOX } from './outbox';

/**
 * Solicitudes para trabajar como prestador.
 *
 * Flujo: el trabajador envía datos y fotos -> queda "pending" y se avisa al equipo por email
 * (sin documentos) -> un revisor la abre en el panel, controla todo a mano y decide:
 * aprobar (con el checklist completo), pedir cambios o rechazar (con motivo) -> al trabajador
 * le llega email + SMS + aviso en la app. Cada paso queda en el historial de la solicitud.
 */

export type ApplicationPhotosInput = Partial<Record<ApplicationPhotoKind, string[]>>;

export type SubmitApplicationInput = {
  fields: ApplicationFields;
  photos: ApplicationPhotosInput;
  /** Aceptó que los pedidos pueden llegar las 24 h mientras esté en modo trabajo */
  accepted24h: boolean;
  /** Declaración jurada de que los datos y fotos son reales y propios */
  declaration: boolean;
  /** Consentimiento expreso para tratar los documentos (antecedentes, CUIT, fotos) - Ley 25.326 */
  consent: boolean;
};

/** Lo que ve el propio trabajador de su solicitud: sin el historial interno (ids de revisores). */
export type MyApplication = Omit<ProviderApplication, 'history'>;

export type ApplicationSummary = {
  id: string;
  status: ProviderApplication['status'];
  trades: ProviderApplication['trades'];
  workCity: string;
  applicantName: string;
  submittedAt: number;
  decidedAt: number | null;
};

export type ApplicationReview = {
  application: ProviderApplication;
  applicant: {
    id: string;
    name: string;
    email: string;
    phone: string;
    createdAt: number;
    identity: IdentityInfo | null;
  };
  /** Nombre de quien hizo cada paso del historial */
  actorNames: Record<string, string>;
};

export type ReviewMedia = {
  identity: { front: string; back: string } | null;
  photos: Record<ApplicationPhotoKind, string[]>;
};

export type ReviewDecision = 'approve' | 'changes' | 'reject';

const ACCESS_LOG_EVERY_MS = 30 * 60_000;

/** Tope total de las fotos de una solicitud (Base64). Evita llenar el almacenamiento. */
const MAX_TOTAL_PHOTOS_LENGTH = 9_000_000;

function emptyPhotos(): Record<ApplicationPhotoKind, string[]> {
  return { workplace: [], tools: [], selfieAtWork: [], training: [], criminalRecord: [], vehicle: [], pastWork: [] };
}

function latestApplicationOf(userId: string) {
  return Object.values(db.read().applications)
    .filter((a) => a.userId === userId)
    .sort((a, b) => b.submittedAt - a.submittedAt)[0];
}

function latestApprovedOf(userId: string) {
  return Object.values(db.read().applications)
    .filter((a) => a.userId === userId && a.status === 'approved')
    .sort((a, b) => b.submittedAt - a.submittedAt)[0];
}

function toMyApplication(app: ProviderApplication): MyApplication {
  const { history: _history, ...rest } = app;
  return rest;
}

function tradeNames(app: Pick<ProviderApplication, 'trades'>) {
  return app.trades.map((t) => getCategory(t).trade).join(', ');
}

/* ---------------- Fotos (una clave por foto) ---------------- */

function photoKey(applicationId: string, kind: ApplicationPhotoKind, index: number) {
  return `${APPLICATION_KEY_PREFIX}${applicationId}.${kind}.${index}`;
}

export async function removeApplicationPhotos(applicationId: string) {
  return removePhotos(applicationId);
}

async function removePhotos(applicationId: string) {
  const prefix = `${APPLICATION_KEY_PREFIX}${applicationId}.`;
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

async function storePhotos(applicationId: string, photos: Record<ApplicationPhotoKind, string[]>) {
  try {
    await removePhotos(applicationId);
    const pairs: [string, string][] = [];
    for (const kind of PHOTO_KINDS) photos[kind].forEach((p, i) => pairs.push([photoKey(applicationId, kind, i), p]));
    await AsyncStorage.multiSet(pairs);
  } catch {
    await removePhotos(applicationId).catch(() => undefined);
    throw new ApiError(
      'No pudimos guardar las fotos. Liberá espacio en el teléfono o mandá menos fotos opcionales y probá de nuevo.',
      'invalid',
    );
  }
}

async function readPhotos(app: ProviderApplication) {
  const photos = emptyPhotos();
  if (app.photosPurgedAt) return photos;
  const keys = PHOTO_KINDS.flatMap((kind) =>
    Array.from({ length: app.photoCounts[kind] ?? 0 }, (_, i) => ({ kind, key: photoKey(app.id, kind, i) })),
  );
  const values = await AsyncStorage.multiGet(keys.map((k) => k.key));
  values.forEach(([, value], i) => {
    if (typeof value === 'string') photos[keys[i].kind].push(value);
  });
  return photos;
}

/** Valida cantidades, formato, duplicados y peso total. Devuelve las fotos limpias y los errores por tipo. */
function checkPhotos(input: ApplicationPhotosInput, trades: ApplicationFields['trades']) {
  const req = photoRequirements(trades);
  const photos = emptyPhotos();
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  let total = 0;
  for (const kind of PHOTO_KINDS) {
    const list = Array.isArray(input[kind]) ? (input[kind] as unknown[]) : [];
    const { min, max, title } = req[kind];
    if (list.length < min) {
      errors[`photo_${kind}`] = min === 1 ? `Falta: ${title.toLowerCase()}.` : `Subí al menos ${min} fotos: ${title.toLowerCase()}.`;
      continue;
    }
    if (list.length > max) {
      errors[`photo_${kind}`] = max === 0 ? 'Estas fotos no corresponden a tus oficios.' : `Máximo ${max} fotos.`;
      continue;
    }
    for (const item of list) {
      const problem = checkJpegBase64(item, 'Falta una foto.');
      if (problem) {
        errors[`photo_${kind}`] = problem;
        break;
      }
      const value = item as string;
      // La misma foto repetida (en el mismo grupo o en otro) no suma evidencia.
      if (seen.has(value)) {
        errors[`photo_${kind}`] = 'Repetiste una foto. Cada foto tiene que ser distinta.';
        break;
      }
      seen.add(value);
      total += value.length;
      photos[kind].push(value);
    }
  }
  if (total > MAX_TOTAL_PHOTOS_LENGTH) errors.photos = 'Las fotos pesan demasiado en total. Sacá alguna opcional.';
  return { photos, errors };
}

/* ------------------------------------------------------------------ */
/* Lado del trabajador                                                */
/* ------------------------------------------------------------------ */

export function getMyApplication(token: string | null): MyApplication | null {
  const actor = requireMember(token);
  const app = latestApplicationOf(actor.id);
  return app ? toMyApplication(app) : null;
}

/** Renovar el certificado: solo prestadores aprobados, sin suspensión, dentro del plazo. */
function canRenew(actor: UserRecord, current: ProviderApplication | undefined, now = Date.now()) {
  // Después de una renovación rechazada puede volver a intentarlo mientras siga aprobado.
  return (
    (current?.status === 'approved' || current?.status === 'rejected') &&
    !!actor.approvedTrades?.length &&
    !activeSuspension(actor, now) &&
    criminalRecordRenewalOpen(actor.criminalRecordValidUntil, now)
  );
}

/** Para corregir una solicitud (o renovar el certificado): devuelve sus propias fotos. */
export async function getMyApplicationPhotos(token: string | null) {
  const actor = requireMember(token);
  const app = latestApplicationOf(actor.id);
  if (app?.status === 'changes_requested') return readPhotos(app);
  const approved = latestApprovedOf(actor.id);
  if (!app || !approved || !canRenew(actor, app)) throw new ApiError('No hay una solicitud para corregir.', 'not_found');
  return readPhotos(approved);
}

export async function submitApplication(token: string | null, input: SubmitApplicationInput): Promise<MyApplication> {
  const actor = requireMember(token);
  const suspension = activeSuspension(actor);
  if (suspension) {
    throw new ApiError(
      suspension.kind === 'permanent'
        ? 'Tu cuenta de prestador fue dada de baja: no podés enviar otra solicitud.'
        : 'Tu cuenta de prestador está suspendida. Vas a poder enviar una solicitud cuando termine la suspensión.',
      'forbidden',
    );
  }
  const current = latestApplicationOf(actor.id);
  if (current?.status === 'pending') throw new ApiError('Ya tenés una solicitud en revisión.', 'conflict');
  const renewal = canRenew(actor, current);
  if (current?.status === 'approved' && !renewal) throw new ApiError('Tu solicitud ya fue aprobada.', 'conflict');

  // El teléfono de trabajo es siempre el de la cuenta, ya confirmado por SMS: así los avisos no le llegan a otra persona.
  const fields = cleanApplicationFields({ ...input.fields, workPhone: actor.phone });
  const errors: Record<string, string> = { ...validateApplicationFields(fields) } as Record<string, string>;
  if (input.accepted24h !== true) errors.accepted24h = 'Tenés que aceptar que los pedidos pueden llegar las 24 h.';
  if (input.declaration !== true) errors.declaration = 'Tenés que confirmar la declaración jurada.';
  if (input.consent !== true) errors.consent = 'Sin tu consentimiento no podemos revisar tus documentos.';
  const { photos, errors: photoErrors } = checkPhotos(input.photos ?? {}, fields.trades);
  Object.assign(errors, photoErrors);
  if (Object.keys(errors).length) throw new ApiError('Revisá los datos marcados.', 'invalid', errors);

  const resubmit = current?.status === 'changes_requested';
  const id = resubmit ? current.id : randomId();
  await storePhotos(id, photos);

  // Mientras se guardaban las fotos pudo entrar otra solicitud (doble toque).
  const latest = latestApplicationOf(actor.id);
  if (latest && latest.id !== current?.id) {
    if (!resubmit) await removePhotos(id);
    throw new ApiError('Ya tenés una solicitud en revisión.', 'conflict');
  }

  const now = Date.now();
  const photoCounts = Object.fromEntries(PHOTO_KINDS.map((k) => [k, photos[k].length])) as Record<
    ApplicationPhotoKind,
    number
  >;
  const action: ApplicationAction = resubmit ? 'resubmitted' : 'submitted';
  const app = db.write((s) => {
    const previous = resubmit ? s.applications[id] : undefined;
    const record: ProviderApplication = {
      ...fields,
      id,
      userId: actor.id,
      status: 'pending',
      photoCounts,
      accepted24hAt: now,
      declarationAt: now,
      submittedAt: now,
      decidedAt: null,
      reviewNote: null,
      consentAt: now,
      renewalOf: renewal ? (latestApprovedOf(actor.id)?.id ?? null) : (previous?.renewalOf ?? null),
      photosPurgedAt: null,
      history: [...(previous?.history ?? []), { at: now, actorId: actor.id, action, note: '' }],
    };
    s.applications[id] = record;
    return record;
  });

  // Una solicitud rechazada anterior conserva su historial, pero sus fotos ya no hacen falta.
  if (current?.status === 'rejected') await removePhotos(current.id).catch(() => undefined);

  queueEmail(
    REVIEW_INBOX,
    `${renewal ? 'Renovación de antecedentes' : resubmit ? 'Solicitud corregida' : 'Nueva solicitud'} para trabajar: ${tradeNames(app)}`,
    `${firstName(actor.name)} ${renewal ? 'renovó su certificado de antecedentes' : resubmit ? 'corrigió su solicitud' : 'envió una solicitud'} para trabajar como ${tradeNames(app)} en ${app.workCity}.\n\nRevisala en el panel de verificación. Por seguridad, este mail no incluye documentos ni fotos.`,
    null,
  );
  queueEmail(
    actor.email,
    'Recibimos tu solicitud para trabajar',
    `Hola, ${firstName(actor.name)}. Recibimos tu solicitud para trabajar como ${tradeNames(app)}.\n\nUna persona de nuestro equipo la va a revisar y te avisamos por este medio y por SMS. Puede que te llamemos al ${app.workPhone} para confirmar tus datos.`,
    actor.id,
  );
  await db.flush();
  return toMyApplication(app);
}

/* ------------------------------------------------------------------ */
/* Panel de revisión (solo revisores)                                 */
/* ------------------------------------------------------------------ */

export function listApplications(token: string | null): ApplicationSummary[] {
  requireReviewer(token);
  const { applications, users } = db.read();
  return Object.values(applications)
    .map((a) => ({
      id: a.id,
      status: a.status,
      trades: a.trades,
      workCity: a.workCity,
      applicantName: users[a.userId]?.name ?? 'Cuenta eliminada',
      submittedAt: a.submittedAt,
      decidedAt: a.decidedAt,
    }))
    .sort((a, b) => a.submittedAt - b.submittedAt);
}

export function getApplicationForReview(token: string | null, applicationId: string): ApplicationReview {
  requireReviewer(token);
  const { applications, users } = db.read();
  const app = getById(applications, applicationId);
  if (!app) throw new ApiError('No encontramos esa solicitud.', 'not_found');
  const applicant = getById(users, app.userId);
  if (!applicant) throw new ApiError('La cuenta de esta solicitud ya no existe.', 'not_found');
  const actorNames: Record<string, string> = {};
  for (const event of app.history) actorNames[event.actorId] = getById(users, event.actorId)?.name ?? 'Desconocido';
  return {
    application: app,
    applicant: {
      id: applicant.id,
      name: applicant.name,
      email: applicant.email,
      phone: applicant.phone,
      createdAt: applicant.createdAt,
      identity: applicant.identity ?? null,
    },
    actorNames,
  };
}

/** DNI y fotos de una solicitud. Solo revisores. */
export async function getReviewMedia(token: string | null, applicationId: string): Promise<ReviewMedia> {
  const reviewer = requireReviewer(token);
  const app = getById(db.read().applications, applicationId);
  if (!app) throw new ApiError('No encontramos esa solicitud.', 'not_found');
  // Registro de acceso a datos sensibles (uno cada 30 min por revisor, para no llenar el historial).
  const now = Date.now();
  const lastView = [...app.history]
    .reverse()
    .find((h) => h.action === 'documents_viewed' && h.actorId === reviewer.id);
  if (!lastView || now - lastView.at > ACCESS_LOG_EVERY_MS) {
    db.write((s) => {
      s.applications[app.id].history.push({ at: now, actorId: reviewer.id, action: 'documents_viewed', note: '' });
    });
  }
  const [identity, photos] = await Promise.all([readIdentityDocuments(app.userId), readPhotos(app)]);
  return { identity, photos };
}

export async function reviewApplication(
  token: string | null,
  applicationId: string,
  input: { decision: ReviewDecision; note: string; checklist: string[] },
) {
  const reviewer = requireReviewer(token);
  const app = getById(db.read().applications, applicationId);
  if (!app) throw new ApiError('No encontramos esa solicitud.', 'not_found');
  if (app.userId === reviewer.id) throw new ApiError('No podés revisar tu propia solicitud.', 'forbidden');
  if (app.status !== 'pending') {
    throw new ApiError('Esta solicitud ya fue resuelta o cambió. Volvé a abrirla.', 'conflict');
  }
  const applicant = getById(db.read().users, app.userId);
  if (!applicant || applicant.deletedAt) throw new ApiError('La cuenta de esta solicitud ya no existe.', 'not_found');
  if (input.decision === 'approve' && activeSuspension(applicant)) {
    throw new ApiError('La cuenta tiene una suspensión vigente: no se puede aprobar.', 'conflict');
  }
  if (!['approve', 'changes', 'reject'].includes(input.decision)) throw new ApiError('Decisión inválida.', 'invalid');

  const note = cleanText(String(input.note ?? ''));
  const required = reviewChecklist(app.trades).map((c) => c.id);
  const checklist = [...new Set(Array.isArray(input.checklist) ? input.checklist : [])].filter((id) =>
    required.includes(id),
  );
  if (note.length > APPLICATION_LIMITS.reviewNoteMax) {
    throw new ApiError('Revisá el mensaje.', 'invalid', { note: `Máximo ${APPLICATION_LIMITS.reviewNoteMax} caracteres.` });
  }
  if (input.decision === 'approve' && checklist.length !== required.length) {
    throw new ApiError('Para aprobar tenés que completar todos los controles.', 'invalid', {
      checklist: 'Marcá todos los controles antes de aprobar.',
    });
  }
  if (input.decision !== 'approve' && note.length < APPLICATION_LIMITS.reviewNoteMin) {
    throw new ApiError('Explicale al trabajador el motivo.', 'invalid', {
      note: `Escribí el motivo (mínimo ${APPLICATION_LIMITS.reviewNoteMin} caracteres): lo va a leer el trabajador.`,
    });
  }

  const now = Date.now();
  const status = input.decision === 'approve' ? 'approved' : input.decision === 'reject' ? 'rejected' : 'changes_requested';
  const action: ApplicationAction = status;
  const updated = db.write((s) => {
    const record = s.applications[app.id];
    record.status = status;
    record.decidedAt = now;
    record.reviewNote = note || null;
    record.history.push({ at: now, actorId: reviewer.id, action, note, checklist });
    if (status === 'approved') {
      const user = s.users[app.userId];
      user.isProvider = true;
      user.approvedTrades = [...app.trades];
      user.trades = [...app.trades];
      // El certificado de antecedentes se pide de nuevo cada año.
      user.criminalRecordValidUntil = addMonths(now, RETENTION.criminalRecordValidityMonths);
      user.criminalRecordWarnedAt = null;
      // La identidad la controló una persona con el DNI a la vista.
      if (user.identity) user.identity.status = 'verified';
    }
    return record;
  });

  const name = firstName(applicant.name);
  const messages = {
    approved: {
      kind: 'application_approved' as const,
      title: '¡Tu cuenta de prestador está aprobada!',
      body: 'Ya podés empezar a trabajar desde Cuenta > Ofrecer servicios.',
      email: `Hola, ${name}. Revisamos tu solicitud y ya estás dado de alta para trabajar como ${tradeNames(app)}.\n\nEntrá a la app, andá a Cuenta > Ofrecer servicios y tocá "Empezar a trabajar". Recordá que mientras estés en modo trabajo te pueden llegar pedidos las 24 horas.`,
      sms: `Oficios y Servicios: ${name}, tu cuenta de prestador fue aprobada. Ya podés empezar a trabajar desde la app.`,
    },
    changes_requested: {
      kind: 'application_changes' as const,
      title: 'Tu solicitud necesita cambios',
      body: note,
      email: `Hola, ${name}. Revisamos tu solicitud para trabajar y necesitamos que corrijas algo:\n\n"${note}"\n\nEntrá a la app, andá a Cuenta > Ofrecer servicios y tocá "Corregir solicitud".`,
      sms: 'Oficios y Servicios: tu solicitud para trabajar necesita cambios. Entrá a la app para ver qué corregir.',
    },
    rejected: {
      kind: 'application_rejected' as const,
      title: 'Tu solicitud no fue aprobada',
      body: note,
      email: `Hola, ${name}. Revisamos tu solicitud para trabajar y por ahora no podemos aprobarla:\n\n"${note}"\n\nSi la situación cambia, podés enviar una nueva solicitud desde la app.`,
      sms: 'Oficios y Servicios: revisamos tu solicitud para trabajar. Entrá a la app para ver el resultado.',
    },
  }[status];

  queueEmail(applicant.email, messages.title, messages.email, applicant.id);
  // El SMS no repite el motivo: puede leerlo cualquiera que mire la pantalla bloqueada.
  queueSms(applicant.phone, messages.sms, applicant.id);
  // El aviso puede verse con el teléfono bloqueado: el motivo va solo dentro de la app y por email.
  pushNotification(applicant.id, {
    kind: messages.kind,
    title: messages.title,
    body: status === 'approved' ? messages.body : 'Entrá a Cuenta > Ofrecer servicios para ver el detalle.',
    requestId: app.id,
  });
  if (status === 'approved') {
    // Renovación aprobada: los documentos de la solicitud anterior ya no hacen falta.
    if (app.renewalOf) await purgeApplicationPhotos(app.renewalOf, reviewer.id);
    events.emit('profileUpdated', { user: db.read().users[app.userId] });
  }
  await db.flush();
  return updated;
}

/**
 * Borra las fotos de una solicitud (política de guarda). Quedan los datos de la decisión y el historial.
 * actorId: quién lo dispara (revisor, o el propio usuario / 'system' para tareas automáticas).
 */
export async function purgeApplicationPhotos(applicationId: string, actorId: string) {
  const app = getById(db.read().applications, applicationId);
  if (!app || app.photosPurgedAt) return;
  await removePhotos(app.id).catch(() => undefined);
  const now = Date.now();
  db.write((s) => {
    const record = s.applications[app.id];
    record.photosPurgedAt = now;
    record.history.push({ at: now, actorId, action: 'photos_purged', note: '' });
  });
}
