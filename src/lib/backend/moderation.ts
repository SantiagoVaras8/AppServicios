import { serviceLabel, type ServiceCategoryId } from '@/constants/services';
import { randomId } from '@/lib/crypto';
import { firstName } from '@/lib/format';
import { DATA_CONTROLLER } from '@/lib/legal';
import { isReportReason, MODERATION_LIMITS, REPORT_REASONS, reportReasonLabel } from '@/lib/reports';
import type {
  ModerationAction,
  ModerationEvent,
  Report,
  ReportReason,
  ReportResolution,
  SuspensionInfo,
  UserRecord,
} from '@/lib/types';
import { cleanText } from '@/lib/validation';

import { activeSuspension, criminalRecordExpired, requireMember, requireReviewer } from './auth';
import { addSystemMessage } from './chat';
import { db, getById } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { notifyProviders } from './marketplace';
import { pushNotification } from './notifications';
import { queueEmail, queueSms, REVIEW_INBOX } from './outbox';
import { clearTracking } from './tracking';

/**
 * Denuncias, suspensiones y bajas de prestadores.
 *
 * Política (definida con el dueño del producto):
 * - Los clientes denuncian desde el pedido. Una persona del equipo revisa cada denuncia; nada se decide solo.
 * - Cualquier revisor puede suspender por un tiempo (con fecha de fin) o dar de baja definitiva, siempre con motivo.
 * - El prestador recibe email (con el motivo y cómo pedir que se revise), SMS y aviso en la app (sin el motivo).
 * - Sus trabajos asignados vuelven a recibir ofertas y se avisa a cada cliente. Sus ofertas pendientes se retiran.
 * - Todo queda en el historial de moderación, que no se edita ni se borra.
 */

const DAY_MS = 86_400_000;

/* ------------------------------------------------------------------ */
/* Denunciar (cliente)                                                 */
/* ------------------------------------------------------------------ */

/** A quién se puede denunciar en un pedido: el prestador asignado, o el último con el que se canceló. */
function reportableProviderOf(requestId: string) {
  const { requests, offers } = db.read();
  const request = getById(requests, requestId);
  if (!request) return null;
  if (request.providerId) return request.providerId;
  const released = Object.values(offers)
    .filter((o) => o.requestId === requestId && (o.status === 'released' || o.status === 'accepted'))
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return released?.providerId ?? null;
}

export type MyReportState = {
  /** Hay un prestador para denunciar en este pedido */
  canReport: boolean;
  providerName: string | null;
  /** Denuncia ya enviada por este pedido (abierta o resuelta) */
  existing: { status: Report['status']; createdAt: number; reason: ReportReason } | null;
};

export function getReportState(token: string | null, requestId: string): MyReportState {
  const actor = requireMember(token);
  const request = getById(db.read().requests, requestId);
  if (!request || request.clientId !== actor.id) throw new ApiError('No encontramos ese pedido.', 'not_found');
  const providerId = reportableProviderOf(requestId);
  const existing = Object.values(db.read().reports)
    .filter((r) => r.reporterId === actor.id && r.requestId === requestId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return {
    canReport: !!providerId,
    providerName: providerId ? firstName(getById(db.read().users, providerId)?.name ?? '') || null : null,
    existing: existing ? { status: existing.status, createdAt: existing.createdAt, reason: existing.reason } : null,
  };
}

export async function createReport(
  token: string | null,
  requestId: string,
  input: { reason: ReportReason; description: string },
) {
  const actor = requireMember(token);
  const request = getById(db.read().requests, requestId);
  if (!request || request.clientId !== actor.id) throw new ApiError('No encontramos ese pedido.', 'not_found');
  const reportedId = reportableProviderOf(requestId);
  if (!reportedId || reportedId === actor.id) {
    throw new ApiError('En este pedido no hay un prestador para denunciar.', 'conflict');
  }

  const fields: Record<string, string> = {};
  if (!isReportReason(input.reason)) fields.reason = 'Elegí un motivo.';
  const description = cleanText(String(input.description ?? ''));
  if (description.length < MODERATION_LIMITS.descriptionMin) {
    fields.description = `Contá qué pasó (mínimo ${MODERATION_LIMITS.descriptionMin} caracteres).`;
  } else if (description.length > MODERATION_LIMITS.descriptionMax) {
    fields.description = `Máximo ${MODERATION_LIMITS.descriptionMax} caracteres.`;
  }
  if (Object.keys(fields).length) throw new ApiError('Revisá los datos marcados.', 'invalid', fields);

  const now = Date.now();
  const mine = Object.values(db.read().reports).filter((r) => r.reporterId === actor.id);
  if (mine.some((r) => r.requestId === requestId && r.status === 'open')) {
    throw new ApiError('Ya denunciaste este pedido. El equipo lo está revisando.', 'conflict');
  }
  if (mine.filter((r) => now - r.createdAt < DAY_MS).length >= MODERATION_LIMITS.reportsPerDay) {
    throw new ApiError('Enviaste muchas denuncias hoy. Si es urgente, escribinos al email de soporte.', 'rate_limited');
  }

  const serious = REPORT_REASONS.find((r) => r.id === input.reason)?.serious ?? false;
  const report: Report = {
    id: randomId(),
    reporterId: actor.id,
    reportedId,
    requestId,
    reason: input.reason,
    description,
    serious,
    status: 'open',
    createdAt: now,
    resolvedAt: null,
    resolvedById: null,
    resolution: null,
    resolutionNote: '',
  };
  db.write((s) => {
    s.reports[report.id] = report;
  });

  if (serious) {
    // Sin nombres ni descripción: el detalle se ve solo en el panel.
    queueEmail(
      REVIEW_INBOX,
      `Denuncia grave: ${reportReasonLabel(report.reason)}`,
      `Entró una denuncia grave (${reportReasonLabel(report.reason).toLowerCase()}) sobre un trabajo de ${serviceLabel(request.category, request.subtype)}.\n\nRevisala cuanto antes en el panel > Denuncias. Por seguridad, este mail no incluye datos personales.`,
      null,
    );
  }
  queueEmail(
    actor.email,
    'Recibimos tu denuncia',
    `Hola, ${firstName(actor.name)}. Recibimos tu denuncia y una persona del equipo la va a revisar. El prestador no sabe quién lo denunció.\n\nSi estás en peligro o fuiste víctima de un delito, llamá al 911 y hacé la denuncia policial.`,
    actor.id,
  );
  await db.flush();
  return { id: report.id, serious };
}

/* ------------------------------------------------------------------ */
/* Panel: listas                                                       */
/* ------------------------------------------------------------------ */

export type ReportSummary = Report & { reporterName: string; reportedName: string; service: string };

function nameOf(userId: string | null) {
  return (userId && getById(db.read().users, userId)?.name) || 'Desconocido';
}

function toSummary(r: Report): ReportSummary {
  const request = getById(db.read().requests, r.requestId);
  return {
    ...r,
    reporterName: nameOf(r.reporterId),
    reportedName: nameOf(r.reportedId),
    service: request ? serviceLabel(request.category, request.subtype) : 'Pedido eliminado',
  };
}

/** Abiertas primero; dentro de las abiertas, las graves y las más viejas primero. */
export function listReports(token: string | null): ReportSummary[] {
  requireReviewer(token);
  return Object.values(db.read().reports)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      if (a.status === 'open') {
        if (a.serious !== b.serious) return a.serious ? -1 : 1;
        return a.createdAt - b.createdAt;
      }
      return (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0);
    })
    .map(toSummary);
}

export type ProviderStanding = 'active' | 'suspended' | 'banned' | 'expired';

export type ProviderSummary = {
  id: string;
  name: string;
  trades: ServiceCategoryId[];
  standing: ProviderStanding;
  until: number | null;
  openReports: number;
  seriousReports: number;
  deleted: boolean;
};

function standingOf(user: UserRecord, now = Date.now()): ProviderStanding {
  const suspension = activeSuspension(user, now);
  if (suspension) return suspension.kind === 'permanent' ? 'banned' : 'suspended';
  if (criminalRecordExpired(user, now)) return 'expired';
  return 'active';
}

/** Prestadores aprobados y los que alguna vez fueron suspendidos o dados de baja. */
export function listProviders(token: string | null): ProviderSummary[] {
  requireReviewer(token);
  const { users, reports } = db.read();
  const open = Object.values(reports).filter((r) => r.status === 'open');
  return Object.values(users)
    .filter((u) => u.role !== 'reviewer' && u.authMethod !== 'demo' && (u.approvedTrades?.length || u.suspension))
    .map((u) => ({
      id: u.id,
      name: u.name,
      trades: u.approvedTrades ?? [],
      standing: standingOf(u),
      until: activeSuspension(u)?.until ?? null,
      openReports: open.filter((r) => r.reportedId === u.id).length,
      seriousReports: open.filter((r) => r.reportedId === u.id && r.serious).length,
      deleted: !!u.deletedAt,
    }))
    .sort((a, b) => b.seriousReports - a.seriousReports || b.openReports - a.openReports || a.name.localeCompare(b.name));
}

export type ProviderModeration = {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
    createdAt: number;
    approvedTrades: ServiceCategoryId[];
    standing: ProviderStanding;
    suspension: SuspensionInfo | null;
    criminalRecordValidUntil: number | null;
    deletedAt: number | null;
    jobsDone: number;
  };
  reports: ReportSummary[];
  history: (ModerationEvent & { actorName: string })[];
  /** Última solicitud para trabajar (para abrir los documentos) */
  applicationId: string | null;
};

export function getProviderModeration(token: string | null, userId: string): ProviderModeration {
  requireReviewer(token);
  const { users, reports, moderation, applications, requests } = db.read();
  const user = getById(users, userId);
  if (!user || user.role === 'reviewer') throw new ApiError('No encontramos esa cuenta.', 'not_found');
  const suspension = activeSuspension(user);
  const latestApp = Object.values(applications)
    .filter((a) => a.userId === user.id)
    .sort((a, b) => b.submittedAt - a.submittedAt)[0];
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      createdAt: user.createdAt,
      approvedTrades: user.approvedTrades ?? [],
      standing: standingOf(user),
      suspension: suspension
        ? { kind: suspension.kind, reason: suspension.reason, at: suspension.at, until: suspension.until }
        : null,
      criminalRecordValidUntil: user.criminalRecordValidUntil ?? null,
      deletedAt: user.deletedAt ?? null,
      jobsDone: Object.values(requests).filter((r) => r.providerId === user.id && r.status === 'completed').length,
    },
    reports: Object.values(reports)
      .filter((r) => r.reportedId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(toSummary),
    history: Object.values(moderation)
      .filter((e) => e.userId === user.id)
      .sort((a, b) => b.at - a.at)
      .map((e) => ({ ...e, actorName: nameOf(e.actorId) })),
    applicationId: latestApp?.id ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Panel: decisiones                                                   */
/* ------------------------------------------------------------------ */

function logEvent(event: Omit<ModerationEvent, 'id' | 'at'>, at: number) {
  const record: ModerationEvent = { ...event, id: randomId(), at };
  db.write((s) => {
    s.moderation[record.id] = record;
  });
}

function cleanReason(value: unknown) {
  const reason = cleanText(String(value ?? ''));
  if (reason.length < MODERATION_LIMITS.reasonMin) {
    throw new ApiError('Escribí el motivo.', 'invalid', {
      reason: `Escribí el motivo (mínimo ${MODERATION_LIMITS.reasonMin} caracteres): lo va a leer el prestador.`,
    });
  }
  if (reason.length > MODERATION_LIMITS.reasonMax) {
    throw new ApiError('El motivo es muy largo.', 'invalid', { reason: `Máximo ${MODERATION_LIMITS.reasonMax} caracteres.` });
  }
  return reason;
}

/** Saca al prestador de sus trabajos y ofertas: los clientes no pueden quedar esperando a alguien suspendido. */
function releaseProviderWork(providerId: string) {
  const { requests } = db.read();
  const assigned = Object.values(requests).filter((r) => r.providerId === providerId && r.status === 'assigned');
  const now = Date.now();
  db.write((s) => {
    for (const o of Object.values(s.offers)) {
      if (o.providerId === providerId && o.status === 'pending') o.status = 'withdrawn';
    }
    for (const r of assigned) {
      const req = s.requests[r.id];
      if (req.acceptedOfferId && s.offers[req.acceptedOfferId]) s.offers[req.acceptedOfferId].status = 'released';
      req.status = 'open';
      req.providerId = null;
      req.acceptedOfferId = null;
      req.trip = null;
      req.updatedAt = now;
    }
    const provider = s.users[providerId];
    if (provider) provider.busyUntil = null;
  });
  for (const r of assigned) {
    clearTracking(r.id);
    const updated = db.read().requests[r.id];
    addSystemMessage(r.id, 'El prestador ya no puede hacer este trabajo. El pedido volvió a recibir ofertas.');
    pushNotification(r.clientId, {
      kind: 'provider_unavailable',
      title: 'Tu prestador ya no está disponible',
      body: `Por una decisión del equipo, el prestador no puede hacer tu pedido de ${serviceLabel(r.category, r.subtype)}. Ya volvió a recibir ofertas.`,
      requestId: r.id,
    });
    notifyProviders(updated, [providerId]);
    events.emit('requestReopened', { request: updated, releasedProviderId: providerId });
  }
  return assigned.length;
}

function resolveReportsInternal(reportIds: unknown, userId: string, reviewerId: string, note: string, now: number) {
  const ids = Array.isArray(reportIds) ? reportIds.filter((x): x is string => typeof x === 'string') : [];
  const valid = ids
    .map((id) => getById(db.read().reports, id))
    .filter((r): r is Report => !!r && r.reportedId === userId && r.status === 'open');
  if (!valid.length) return;
  db.write((s) => {
    for (const r of valid) {
      Object.assign(s.reports[r.id], {
        status: 'resolved',
        resolvedAt: now,
        resolvedById: reviewerId,
        resolution: 'action_taken',
        resolutionNote: note,
      });
    }
  });
  for (const r of valid) {
    logEvent({ userId, actorId: reviewerId, action: 'report_resolved', reason: note, until: null, reportId: r.id }, now);
  }
}

export async function suspendProvider(
  token: string | null,
  userId: string,
  input: { kind: 'temporary' | 'permanent'; days?: number; reason: string; reportIds?: string[] },
) {
  const reviewer = requireReviewer(token);
  const target = getById(db.read().users, userId);
  if (!target || target.role === 'reviewer') throw new ApiError('No encontramos esa cuenta.', 'not_found');
  if (target.id === reviewer.id) throw new ApiError('No podés suspender tu propia cuenta.', 'forbidden');
  if (!target.approvedTrades?.length && !target.isProvider && !target.suspension) {
    throw new ApiError('Esta cuenta no es prestador.', 'conflict');
  }
  if (input.kind !== 'temporary' && input.kind !== 'permanent') throw new ApiError('Tipo inválido.', 'invalid');
  const current = activeSuspension(target);
  if (current?.kind === 'permanent') throw new ApiError('Esta cuenta ya fue dada de baja.', 'conflict');
  const reason = cleanReason(input.reason);
  const days = Number(input.days);
  if (input.kind === 'temporary' && !(MODERATION_LIMITS.suspensionDays as readonly number[]).includes(days)) {
    throw new ApiError('Elegí cuántos días.', 'invalid', { days: 'Elegí cuántos días dura la suspensión.' });
  }

  const now = Date.now();
  const until = input.kind === 'temporary' ? now + days * DAY_MS : null;
  db.write((s) => {
    const u = s.users[target.id];
    u.suspension = { kind: input.kind, reason, at: now, until, byId: reviewer.id };
    u.mode = 'client';
    if (input.kind === 'permanent') {
      u.isProvider = false;
      u.approvedTrades = [];
      u.trades = [];
    }
  });
  const released = releaseProviderWork(target.id);
  const action: ModerationAction = input.kind === 'permanent' ? 'banned' : 'suspended';
  logEvent({ userId: target.id, actorId: reviewer.id, action, reason, until, reportId: null }, now);
  resolveReportsInternal(input.reportIds, target.id, reviewer.id, reason, now);

  if (!target.deletedAt) {
    const name = firstName(target.name);
    const untilText = until
      ? new Date(until).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
      : '';
    queueEmail(
      target.email,
      input.kind === 'permanent' ? 'Tu cuenta de prestador fue dada de baja' : 'Tu cuenta de prestador fue suspendida',
      input.kind === 'permanent'
        ? `Hola, ${name}. Decidimos dar de baja en forma definitiva tu cuenta de prestador. Ya no vas a recibir pedidos. Podés seguir usando la app para pedir servicios.\n\nMotivo: "${reason}"\n\nSi creés que es un error, escribinos a ${DATA_CONTROLLER.email} para pedir que se revise la decisión.`
        : `Hola, ${name}. Suspendimos tu cuenta de prestador hasta el ${untilText}. Mientras tanto no vas a recibir pedidos. Podés seguir usando la app para pedir servicios.\n\nMotivo: "${reason}"\n\nSi creés que es un error, escribinos a ${DATA_CONTROLLER.email} para pedir que se revise la decisión.`,
      target.id,
    );
    // Ni el SMS ni el aviso (visibles con el teléfono bloqueado) repiten el motivo.
    if (target.phone) {
      queueSms(
        target.phone,
        `Oficios y Servicios: tu cuenta de prestador fue ${input.kind === 'permanent' ? 'dada de baja' : 'suspendida'}. Te mandamos el detalle por email.`,
        target.id,
      );
    }
    pushNotification(target.id, {
      kind: 'provider_suspended',
      title: input.kind === 'permanent' ? 'Tu cuenta de prestador fue dada de baja' : 'Tu cuenta de prestador está suspendida',
      body: 'Entrá a Cuenta > Ofrecer servicios para ver el detalle.',
      requestId: '',
    });
  }
  events.emit('profileUpdated', { user: db.read().users[target.id] });
  await db.flush();
  return { released };
}

/** Levanta antes de tiempo una suspensión temporal. La baja definitiva no se revierte desde la app. */
export async function reinstateProvider(token: string | null, userId: string, input: { reason: string }) {
  const reviewer = requireReviewer(token);
  const target = getById(db.read().users, userId);
  if (!target || target.role === 'reviewer') throw new ApiError('No encontramos esa cuenta.', 'not_found');
  const current = activeSuspension(target);
  if (!current) throw new ApiError('Esta cuenta no tiene una suspensión vigente.', 'conflict');
  if (current.kind === 'permanent') {
    throw new ApiError('La baja definitiva no se revierte. Si fue un error, tiene que enviar una nueva solicitud.', 'conflict');
  }
  const reason = cleanReason(input.reason);
  const now = Date.now();
  db.write((s) => {
    s.users[target.id].suspension = null;
  });
  logEvent({ userId: target.id, actorId: reviewer.id, action: 'reinstated', reason, until: null, reportId: null }, now);
  if (!target.deletedAt) {
    queueEmail(
      target.email,
      'Ya podés volver a trabajar',
      `Hola, ${firstName(target.name)}. Levantamos la suspensión de tu cuenta de prestador. Ya podés volver a trabajar desde Cuenta > Ofrecer servicios.`,
      target.id,
    );
    if (target.phone) queueSms(target.phone, 'Oficios y Servicios: ya podés volver a trabajar. Entrá a la app.', target.id);
    pushNotification(target.id, {
      kind: 'provider_reinstated',
      title: 'Ya podés volver a trabajar',
      body: 'Se levantó la suspensión de tu cuenta de prestador.',
      requestId: '',
    });
  }
  events.emit('profileUpdated', { user: db.read().users[target.id] });
  await db.flush();
}

/** Cierra una denuncia sin suspender (desestimada) o dejando constancia de la medida tomada. */
export async function resolveReport(
  token: string | null,
  reportId: string,
  input: { resolution: ReportResolution; note: string },
) {
  const reviewer = requireReviewer(token);
  const report = getById(db.read().reports, reportId);
  if (!report) throw new ApiError('No encontramos esa denuncia.', 'not_found');
  if (report.status !== 'open') throw new ApiError('Esta denuncia ya fue resuelta.', 'conflict');
  if (report.reportedId === reviewer.id || report.reporterId === reviewer.id) {
    throw new ApiError('No podés resolver una denuncia que te involucra.', 'forbidden');
  }
  if (input.resolution !== 'dismissed' && input.resolution !== 'action_taken') {
    throw new ApiError('Resolución inválida.', 'invalid');
  }
  const note = cleanReason(input.note);
  const now = Date.now();
  db.write((s) => {
    Object.assign(s.reports[report.id], {
      status: 'resolved',
      resolvedAt: now,
      resolvedById: reviewer.id,
      resolution: input.resolution,
      resolutionNote: note,
    });
  });
  logEvent(
    { userId: report.reportedId, actorId: reviewer.id, action: 'report_resolved', reason: note, until: null, reportId: report.id },
    now,
  );
  const reporter = getById(db.read().users, report.reporterId);
  if (reporter && !reporter.deletedAt) {
    // Al denunciante no se le cuenta la medida (es un dato del prestador): solo que se revisó.
    queueEmail(
      reporter.email,
      'Revisamos tu denuncia',
      `Hola, ${firstName(reporter.name)}. Una persona del equipo revisó tu denuncia y tomó una decisión. Gracias por avisarnos: nos ayuda a cuidar a todos.`,
      reporter.id,
    );
  }
  await db.flush();
}

/** Hay denuncias abiertas contra esta cuenta (frena el borrado de documentos). */
export function hasOpenReports(userId: string) {
  return Object.values(db.read().reports).some((r) => r.reportedId === userId && r.status === 'open');
}
