import { serviceLabel } from '@/constants/services';
import { firstName, formatArrival, formatTime } from '@/lib/format';
import type { ServiceRequest, UserRecord } from '@/lib/types';
import { validateArrival } from '@/lib/validation';

import { requireMember as requireActor } from './auth';
import { addSystemMessage } from './chat';
import { db, getById } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { expireConflictingOffers, notifyProviders, scheduleConflictMessage } from './marketplace';
import { pushNotification } from './notifications';
import { clearTracking } from './tracking';
import { AUTO_CLOSE_AFTER_MS, closeJob } from './completion';
import { scheduleConflict } from './schedule';
import { acceptedOfferOf, arrivedAtOf, lateNoticeDue, planFor, REMIND_EVERY_MS, tripOf } from './trip-plan';

/**
 * Viaje del prestador elegido: iniciar viaje, reprogramar la llegada, cancelar con el prestador
 * y el control periódico de puntualidad (en producción, un cron del servidor).
 */

const notFound = () => new ApiError('No encontramos ese pedido.', 'not_found');

function nameOf(userId: string | null) {
  const user = userId ? getById(db.read().users, userId) : undefined;
  return firstName(user?.name ?? 'El prestador');
}

/** Pedido asignado a este prestador y todavía sin iniciar el viaje. */
function getMyPendingTrip(actor: UserRecord, requestId: string) {
  const request = getById(db.read().requests, requestId);
  if (!request || !request.providerId || request.providerId !== actor.id) throw notFound();
  if (request.status !== 'assigned') throw new ApiError('Este trabajo ya no está en curso.', 'conflict');
  const trip = tripOf(request);
  const offer = acceptedOfferOf(request);
  if (!trip || !offer) throw notFound();
  return { request, trip, offer };
}

/* ------------------------------------------------------------------ */
/* Iniciar viaje (prestador)                                           */
/* ------------------------------------------------------------------ */

/** Desde acá el cliente ve la ubicación del prestador en tiempo real. */
export function startTripAs(actor: UserRecord, requestId: string) {
  const { request, trip } = getMyPendingTrip(actor, requestId);
  if (trip.startedAt) return request;
  const now = Date.now();
  const updated = db.write((s) => {
    const r = s.requests[request.id];
    r.trip = { ...trip, startedAt: now };
    r.updatedAt = now;
    return r;
  });
  pushNotification(request.clientId, {
    kind: 'trip_started',
    title: `${firstName(actor.name)} salió para allá`,
    body: 'Seguilo en el mapa en tiempo real.',
    requestId: request.id,
  });
  addSystemMessage(request.id, `${firstName(actor.name)} inició el viaje. Ya se lo puede seguir en el mapa.`);
  events.emit('tripStarted', { request: updated });
  return updated;
}

export function startTrip(token: string | null, requestId: string) {
  return startTripAs(requireActor(token), requestId);
}

/* ------------------------------------------------------------------ */
/* Reprogramar la llegada (prestador)                                  */
/* ------------------------------------------------------------------ */

export function rescheduleArrivalAs(actor: UserRecord, requestId: string, arrivalAt: number) {
  const { request, trip, offer } = getMyPendingTrip(actor, requestId);
  if (trip.startedAt) {
    throw new ApiError('Ya iniciaste el viaje: el cliente ve en el mapa cuánto te falta.', 'conflict');
  }
  const now = Date.now();
  const error = validateArrival(arrivalAt, now);
  if (error) throw new ApiError(error, 'invalid', { arrivalAt: error });
  if (arrivalAt <= now) throw new ApiError('Elegí un horario que no haya pasado.', 'invalid', { arrivalAt: 'Elegí un horario que no haya pasado.' });
  if (Math.abs(arrivalAt - offer.arrivalAt) < 60_000) {
    throw new ApiError('Elegí un horario distinto al actual.', 'invalid', { arrivalAt: 'Elegí un horario distinto al actual.' });
  }
  // El horario nuevo no puede pisar otro trabajo que ya tiene aceptado.
  const conflict = scheduleConflict(actor.id, { location: request.location, arrivalAt }, request.id);
  if (conflict) {
    const message = scheduleConflictMessage(conflict);
    throw new ApiError(message, 'conflict', { arrivalAt: message });
  }

  const previous = offer.arrivalAt;
  const updated = db.write((s) => {
    const o = s.offers[offer.id];
    o.arrivalAt = arrivalAt;
    const r = s.requests[request.id];
    // Horario nuevo: los avisos de atraso vuelven a contar desde cero.
    r.trip = {
      ...trip,
      lateNoticeAt: null,
      remindedAt: null,
      overdueNoticeAt: null,
      reschedules: trip.reschedules + 1,
      rescheduledAt: now,
    };
    r.updatedAt = now;
    return { request: r, offer: o };
  });

  const provider = firstName(actor.name);
  pushNotification(request.clientId, {
    kind: 'arrival_rescheduled',
    title: `${provider} reprogramó su llegada`,
    body: `Nuevo horario: ${formatArrival(arrivalAt)}. Si no te sirve, podés cancelar con ${provider} y recibir otras ofertas.`,
    requestId: request.id,
  });
  addSystemMessage(
    request.id,
    `${provider} reprogramó la llegada: ${formatArrival(arrivalAt)} (antes ${formatArrival(previous)}).`,
  );
  // Con el horario nuevo, sus ofertas pendientes que ahora se superponen caducan.
  expireConflictingOffers(actor.id);
  events.emit('arrivalRescheduled', updated);
  return updated.request;
}

export function rescheduleArrival(token: string | null, requestId: string, arrivalAt: number) {
  return rescheduleArrivalAs(requireActor(token), requestId, arrivalAt);
}

/* ------------------------------------------------------------------ */
/* Cancelar con el prestador (cliente)                                 */
/* ------------------------------------------------------------------ */

/**
 * El cliente deja de esperar a este prestador: si reprogramó y no le sirve el horario, o si pasó
 * el horario sin que inicie el viaje. El pedido vuelve a recibir ofertas de otros prestadores.
 */
export function releaseProviderAs(actor: UserRecord, requestId: string) {
  const request = getById(db.read().requests, requestId);
  if (!request || request.clientId !== actor.id) throw notFound();
  const plan = planFor(request);
  const providerId = request.providerId;
  const offerId = request.acceptedOfferId;
  if (!plan || !providerId || !offerId) throw new ApiError('Este pedido no tiene un prestador asignado.', 'conflict');
  if (plan.arrivedAt !== null && !plan.noShow) throw new ApiError('El prestador ya llegó a tu domicilio.', 'conflict');
  if (plan.startedAt && !plan.noShow) {
    throw new ApiError(
      'El prestador ya está en camino: seguilo en el mapa. Si a los 45 minutos del horario no llegó, vas a poder cancelar con él.',
      'conflict',
    );
  }
  if (!plan.canRelease) {
    throw new ApiError(
      'Podés cancelar con el prestador si reprograma la llegada o si pasa el horario sin que salga.',
      'conflict',
    );
  }

  const now = Date.now();
  const updated = db.write((s) => {
    const r = s.requests[request.id];
    r.status = 'open';
    r.providerId = null;
    r.acceptedOfferId = null;
    r.trip = null;
    r.updatedAt = now;
    // Al quedar sin este trabajo, su agenda se libera sola (se calcula con los trabajos asignados).
    s.offers[offerId].status = 'released';
    return r;
  });
  clearTracking(request.id);

  pushNotification(providerId, {
    kind: 'job_released',
    title: `${firstName(actor.name)} canceló con vos`,
    body: plan.noShow && plan.arrivedAt !== null
      ? `Dice que no estabas en su domicilio (marcaste "Llegué" sin GPS que lo confirme). El pedido de ${serviceLabel(request.category, request.subtype)} volvió a recibir ofertas.`
      : plan.noShow
      ? `Pasaron 45 minutos del horario y no llegaste. El pedido de ${serviceLabel(request.category, request.subtype)} volvió a recibir ofertas.`
      : plan.overdue
        ? `Pasó el horario y no habías iniciado el viaje. El pedido de ${serviceLabel(request.category, request.subtype)} volvió a recibir ofertas.`
        : `No le servía el nuevo horario. El pedido de ${serviceLabel(request.category, request.subtype)} volvió a recibir ofertas.`,
    requestId: request.id,
  });
  notifyProviders(updated, [providerId]);
  events.emit('requestReopened', { request: updated, releasedProviderId: providerId });
  return updated;
}

export function releaseProvider(token: string | null, requestId: string) {
  return releaseProviderAs(requireActor(token), requestId);
}

/* ------------------------------------------------------------------ */
/* Control de puntualidad (tarea periódica del servidor)               */
/* ------------------------------------------------------------------ */

function checkRequest(request: ServiceRequest, now: number) {
  const trip = tripOf(request);
  const plan = planFor(request, now);
  if (!trip || !plan || trip.startedAt || !request.providerId) return;
  const providerId = request.providerId;
  const client = nameOf(request.clientId);
  const provider = nameOf(providerId);
  const travel = `${plan.travelMinutes} min`;

  // 1) Ya no llega a horario sin haber salido: aviso a los dos.
  if (!trip.lateNoticeAt && now >= lateNoticeDue(trip, plan)) {
    const updated = db.write((s) => {
      const r = s.requests[request.id];
      r.trip = { ...trip, lateNoticeAt: now, remindedAt: now };
      return r;
    });
    pushNotification(request.clientId, {
      kind: 'arrival_late',
      title: `Se reprograma la llegada de ${provider}`,
      body: `No llega ${formatArrival(plan.arrivalAt)}: todavía no salió y tiene unos ${travel} de viaje. Le pedimos un horario nuevo y te avisamos.`,
      requestId: request.id,
    });
    pushNotification(providerId, {
      kind: 'reschedule_needed',
      title: 'Reprogramá tu horario de llegada',
      body: `No llegás ${formatArrival(plan.arrivalAt)} a lo de ${client}: tenés unos ${travel} de camino y todavía no saliste. Elegí un horario nuevo o salí ya.`,
      requestId: request.id,
    });
    addSystemMessage(
      request.id,
      `${provider} no va a llegar ${formatArrival(plan.arrivalAt)}. Le pedimos que reprograme el horario de llegada.`,
    );
    events.emit('lateNotice', { request: updated });
    return;
  }

  // 2) Avisado y sin novedades: recordatorio al prestador.
  if (trip.lateNoticeAt && now - (trip.remindedAt ?? trip.lateNoticeAt) >= REMIND_EVERY_MS) {
    db.write((s) => {
      s.requests[request.id].trip = { ...trip, remindedAt: now };
    });
    pushNotification(providerId, {
      kind: 'reschedule_needed',
      title: 'Seguís sin reprogramar',
      body: `${client} te espera desde las ${formatTime(plan.arrivalAt)}. Elegí un horario nuevo o iniciá el viaje.`,
      requestId: request.id,
    });
  }

  // 3) Pasó el horario y no salió: el cliente puede buscar a otro.
  if (plan.overdue && !trip.overdueNoticeAt) {
    const current = tripOf(db.read().requests[request.id]) ?? trip;
    db.write((s) => {
      s.requests[request.id].trip = { ...current, overdueNoticeAt: now };
    });
    pushNotification(request.clientId, {
      kind: 'arrival_late',
      title: `${provider} no salió todavía`,
      body: `Pasó el horario (${formatTime(plan.arrivalAt)}). Podés seguir esperando o cancelar con ${provider} y recibir otras ofertas.`,
      requestId: request.id,
    });
  }
}

/** Inició el viaje y a los 45 min del horario no llegó: se avisa una vez al cliente que puede cancelar. */
function checkNoShow(request: ServiceRequest, now: number) {
  const trip = request.trip;
  const plan = planFor(request, now);
  // Si marcó "Llegué" a mano, al cliente ya se le avisó en ese momento: acá solo el caso sin llegada.
  if (!trip || !plan || !plan.noShow || plan.arrivedAt !== null || trip.noShowNoticeAt || !request.providerId) return;
  const provider = nameOf(request.providerId);
  db.write((s) => {
    s.requests[request.id].trip = { ...trip, noShowNoticeAt: now };
  });
  pushNotification(request.clientId, {
    kind: 'arrival_late',
    title: `${provider} todavía no llegó`,
    body: `Pasaron 45 minutos del horario (${formatTime(plan.arrivalAt)}). Podés seguir esperando o cancelar con ${provider} y recibir otras ofertas.`,
    requestId: request.id,
  });
  pushNotification(request.providerId, {
    kind: 'reschedule_needed',
    title: `${nameOf(request.clientId)} puede cancelar con vos`,
    body: `Pasaron 45 minutos del horario y no registramos tu llegada. Si ya estás ahí, tocá "Llegué".`,
    requestId: request.id,
  });
}

/** Pasada una hora desde que llegó y sin marcarlo terminado: se le recuerda una vez. */
const FINISH_REMINDER_AFTER_MS = 60 * 60_000;

function checkFinish(request: ServiceRequest, now: number) {
  const trip = request.trip;
  const arrivedAt = arrivedAtOf(request);
  if (!trip || arrivedAt === null || !request.providerId) return;
  // 4 horas desde la llegada sin el código: se cierra solo (no cuenta como trabajo confirmado).
  if (now >= arrivedAt + AUTO_CLOSE_AFTER_MS) {
    closeJob(request, 'auto', now);
    return;
  }
  if (trip.finishRemindedAt) return;
  if (now < arrivedAt + FINISH_REMINDER_AFTER_MS) return;
  db.write((s) => {
    s.requests[request.id].trip = { ...trip, finishRemindedAt: now };
  });
  pushNotification(request.providerId, {
    kind: 'finish_reminder',
    title: '¿Terminaste el trabajo?',
    body: `Cuando termines en lo de ${nameOf(request.clientId)}, pedile el código de 4 números y marcalo como terminado.`,
    requestId: request.id,
  });
}

/** Revisa todos los trabajos asignados: puntualidad antes de salir y recordatorio de terminar. */
export function checkPunctuality(now = Date.now()) {
  for (const request of Object.values(db.read().requests)) {
    if (request.status !== 'assigned') continue;
    try {
      checkRequest(request, now);
      checkNoShow(db.read().requests[request.id], now);
      checkFinish(db.read().requests[request.id], now);
    } catch (e) {
      console.warn('[puntualidad]', e);
    }
  }
}

const CHECK_EVERY_MS = 15_000;
let timer: ReturnType<typeof setInterval> | null = null;

/**
 * En la demo el "servidor" vive en el teléfono, así que el control corre con la app abierta.
 * En producción sería un cron del servidor (por ejemplo, cada minuto) que manda las push.
 */
export function startPunctualityWatch() {
  if (!timer) {
    checkPunctuality();
    timer = setInterval(() => checkPunctuality(), CHECK_EVERY_MS);
  }
  return stopPunctualityWatch;
}

export function stopPunctualityWatch() {
  if (timer) clearInterval(timer);
  timer = null;
}
