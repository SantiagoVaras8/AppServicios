import { firstName } from '@/lib/format';
import { addMonths, DATA_CONTROLLER, DAY_MS, RETENTION } from '@/lib/legal';
import { criminalRecordRenewalOpen } from '@/lib/provider-application';

import { confirmPassword, requireAccount } from './auth';
import { purgeApplicationPhotos } from './applications';
import { db } from './db';
import { ApiError } from './errors';
import { removeIdentityDocuments } from './identity';
import { hasOpenReports } from './moderation';
import { pushNotification } from './notifications';
import { queueEmail } from './outbox';

/**
 * Ley 25.326: borrado de cuenta desde la app (también lo exigen Google Play y App Store)
 * y la tarea que aplica los plazos de guarda de lib/legal.ts (en producción, un cron diario del servidor).
 */

const SYSTEM = 'system';

/**
 * Borra la cuenta: cierra sesiones, cancela lo abierto y anonimiza el perfil en el momento.
 * El DNI y los documentos quedan RETENTION.deletedAccountDays días (o hasta resolver una denuncia abierta)
 * y después los elimina runRetention.
 */
export async function deleteAccount(token: string | null, input: { password: string; confirm: boolean }) {
  const user = requireAccount(token);
  if (user.role === 'reviewer' || user.authMethod === 'staff') {
    throw new ApiError('Las cuentas del equipo se dan de baja desde el servidor.', 'forbidden');
  }
  if (input.confirm !== true) throw new ApiError('Confirmá que querés borrar tu cuenta.', 'invalid');
  await confirmPassword(user, input.password);

  const { requests } = db.read();
  const busy = Object.values(requests).some(
    (r) => r.status === 'assigned' && (r.clientId === user.id || r.providerId === user.id),
  );
  if (busy) {
    throw new ApiError(
      'Tenés un trabajo en curso. Terminalo o cancelalo antes de borrar tu cuenta.',
      'conflict',
    );
  }

  const now = Date.now();
  const email = user.email;
  const name = firstName(user.name);
  const purgeDate = new Date(now + RETENTION.deletedAccountDays * DAY_MS).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  db.write((s) => {
    for (const r of Object.values(s.requests)) {
      if (r.clientId === user.id && r.status === 'open') {
        r.status = 'cancelled';
        r.updatedAt = now;
      }
    }
    for (const o of Object.values(s.offers)) {
      if (o.providerId === user.id && o.status === 'pending') o.status = 'withdrawn';
      // Ofertas recibidas en sus pedidos (ya cancelados)
      const req = s.requests[o.requestId];
      if (req?.clientId === user.id && o.status === 'pending') o.status = 'rejected';
    }
    for (const a of Object.values(s.applications)) {
      if (a.userId === user.id && (a.status === 'pending' || a.status === 'changes_requested')) {
        a.status = 'withdrawn';
        a.decidedAt = now;
        a.history.push({ at: now, actorId: user.id, action: 'withdrawn', note: 'Cuenta borrada por el usuario' });
      }
    }
    for (const [key, session] of Object.entries(s.sessions)) if (session.userId === user.id) delete s.sessions[key];
    for (const [id, n] of Object.entries(s.notifications)) if (n.userId === user.id) delete s.notifications[id];
    for (const [key, v] of Object.entries(s.verifications)) if (v.userId === user.id) delete s.verifications[key];
    delete s.loginAttempts[email];

    // Anonimización: el registro queda solo para que los pedidos y chats de otros sigan siendo coherentes.
    const u = s.users[user.id];
    Object.assign(u, {
      name: 'Cuenta eliminada',
      email: `eliminada+${user.id}@cuenta.invalid`,
      phone: '',
      passwordHash: '',
      passwordSalt: '',
      location: null,
      isProvider: false,
      trades: [],
      approvedTrades: [],
      mode: 'client',
      busyUntil: null,
      deletedAt: now,
    });
  });

  queueEmail(
    email,
    'Borraste tu cuenta',
    `Hola, ${name}. Tu cuenta de Oficios y Servicios fue borrada y tus datos de perfil ya se anonimizaron.\n\nLas fotos de tu DNI y tus documentos se eliminan definitivamente el ${purgeDate}, salvo que haya una denuncia abierta que te involucre (en ese caso, cuando se resuelva).\n\nSi no fuiste vos, escribinos enseguida a ${DATA_CONTROLLER.email}.`,
    null,
  );
  await db.flush();
}

/**
 * Aplica los plazos de guarda. Idempotente: se puede correr las veces que haga falta.
 * En la demo corre al abrir la app; en producción, una vez por día en el servidor.
 */
export async function runRetention(now = Date.now()) {
  const { users, applications } = db.read();

  // 1) Cuentas borradas: DNI y documentos a los N días, salvo denuncia abierta.
  for (const u of Object.values(users)) {
    if (!u.deletedAt || u.documentsPurgedAt) continue;
    if (now - u.deletedAt < RETENTION.deletedAccountDays * DAY_MS || hasOpenReports(u.id)) continue;
    await removeIdentityDocuments(u.id);
    for (const a of Object.values(applications)) {
      if (a.userId !== u.id) continue;
      await purgeApplicationPhotos(a.id, SYSTEM);
      db.write((s) => {
        Object.assign(s.applications[a.id], {
          businessName: '',
          workAddress: '',
          workPhone: '',
          cuit: '',
          license: '',
          vehiclePlate: '',
          about: '',
        });
      });
    }
    db.write((s) => {
      const record = s.users[u.id];
      record.documentsPurgedAt = now;
      // Ya no hay fotos para verificar: si la cuenta se restaurara, tendría que enviar el DNI de nuevo.
      if (record.identity) record.identity.status = 'rejected';
    });
  }

  // 2) Solicitudes rechazadas o retiradas: fotos a los N días de la decisión.
  for (const a of Object.values(db.read().applications)) {
    if (a.photosPurgedAt || (a.status !== 'rejected' && a.status !== 'withdrawn') || !a.decidedAt) continue;
    if (now - a.decidedAt >= RETENTION.rejectedApplicationDays * DAY_MS) await purgeApplicationPhotos(a.id, SYSTEM);
  }

  // 3) Certificado de antecedentes: fecha de vencimiento para prestadores aprobados antes de esta regla,
  //    y aviso cuando entra en el plazo de renovación.
  for (const u of Object.values(db.read().users)) {
    if (u.deletedAt || u.authMethod === 'demo' || !u.approvedTrades?.length) continue;
    if (typeof u.criminalRecordValidUntil !== 'number') {
      const approved = Object.values(db.read().applications)
        .filter((a) => a.userId === u.id && a.status === 'approved' && a.decidedAt)
        .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))[0];
      const validUntil = addMonths(approved?.decidedAt ?? now, RETENTION.criminalRecordValidityMonths);
      db.write((s) => {
        s.users[u.id].criminalRecordValidUntil = validUntil;
      });
      continue;
    }
    if (u.criminalRecordWarnedAt || !criminalRecordRenewalOpen(u.criminalRecordValidUntil, now)) continue;
    const expired = u.criminalRecordValidUntil <= now;
    const date = new Date(u.criminalRecordValidUntil).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
    db.write((s) => {
      s.users[u.id].criminalRecordWarnedAt = now;
    });
    pushNotification(u.id, {
      kind: 'criminal_record_expiring',
      title: expired ? 'Venció tu certificado de antecedentes' : 'Renová tu certificado de antecedentes',
      body: expired
        ? 'No vas a recibir pedidos hasta renovarlo. Hacelo desde Cuenta > Ofrecer servicios.'
        : `Vence el ${date}. Renovalo desde Cuenta > Ofrecer servicios para seguir trabajando.`,
      requestId: '',
    });
    queueEmail(
      u.email,
      expired ? 'Venció tu certificado de antecedentes' : 'Tu certificado de antecedentes vence pronto',
      `Hola, ${firstName(u.name)}. ${expired ? 'Venció' : `El ${date} vence`} tu certificado de antecedentes penales. Para seguir recibiendo pedidos, sacá uno nuevo y subilo desde Cuenta > Ofrecer servicios > Renovar certificado. Una persona del equipo lo revisa.`,
      u.id,
    );
  }
  await db.flush();
}
