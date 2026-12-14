import { firstName, formatTime } from '@/lib/format';
import { randomDigits, safeEqual } from '@/lib/crypto';
import type { CompletionMethod, ServiceRequest } from '@/lib/types';

import { addSystemMessage } from './chat';
import { db, getById } from './db';
import { ApiError } from './errors';
import { pushNotification } from './notifications';
import { clearTracking } from './tracking';

/**
 * Cierre del trabajo con código.
 *
 * Al aceptar una oferta se genera un código de 4 números que ve SOLO el cliente. Cuando el trabajo
 * está hecho, el cliente se lo dice al prestador y el prestador lo ingresa en su celular para
 * marcarlo como terminado. Es la confirmación del cliente de que el trabajo se hizo
 * (y, cuando haya pago con tarjeta, lo que liberará el pago).
 *
 * El código vive en una tabla aparte (no dentro del pedido) para que ninguna respuesta que vea
 * el prestador (pedido, chat, feed) pueda arrastrarlo por error.
 *
 * Contra adivinarlo (10.000 combinaciones): 5 errores bloquean 15 minutos y avisan al cliente,
 * y con 10 errores en total ya no se acepta: el trabajo se cierra solo a las 4 horas de llegar.
 */
export const COMPLETION_CODE_LENGTH = 4;
const FAILURES_PER_LOCK = 5;
const LOCK_MS = 15 * 60_000;
const MAX_TOTAL_FAILURES = 10;
/** Si el prestador nunca lo marca terminado, se cierra solo a las 4 horas de haber llegado. */
export const AUTO_CLOSE_AFTER_MS = 4 * 60 * 60_000;

export type CompletionCodeRecord = {
  /** El código vale solo para esta asignación: si el cliente cambia de prestador, se genera otro. */
  offerId: string;
  code: string;
  failures: number;
  totalFailures: number;
  lockedUntil: number;
  createdAt: number;
};

export function issueCompletionCode(requestId: string, offerId: string, now = Date.now()) {
  db.write((s) => {
    s.completionCodes[requestId] = {
      offerId,
      code: randomDigits(COMPLETION_CODE_LENGTH),
      failures: 0,
      totalFailures: 0,
      lockedUntil: 0,
      createdAt: now,
    };
  });
}

function currentRecord(request: ServiceRequest) {
  const record = getById(db.read().completionCodes, request.id);
  if (!record || request.status !== 'assigned' || record.offerId !== request.acceptedOfferId) return null;
  return record;
}

/**
 * Trabajos aceptados antes de existir el código: se les genera uno. Corre al abrir la app
 * (en producción, una migración del servidor). Nunca durante una lectura.
 */
export function backfillCompletionCodes(now = Date.now()) {
  for (const r of Object.values(db.read().requests)) {
    if (r.status === 'assigned' && r.acceptedOfferId && !currentRecord(r)) issueCompletionCode(r.id, r.acceptedOfferId, now);
  }
}

/** Solo para el cliente del pedido (quien llama ya lo comprobó). */
export function completionCodeFor(request: ServiceRequest): string | null {
  return currentRecord(request)?.code ?? null;
}

/** Comprueba el código que ingresa el prestador. Cuenta el intento antes de comparar. */
export function verifyCompletionCode(request: ServiceRequest, input: unknown, now = Date.now()) {
  const code = typeof input === 'string' ? input.replace(/\D/g, '') : '';
  if (code.length !== COMPLETION_CODE_LENGTH) {
    throw new ApiError('Ingresá el código de 4 números que le aparece al cliente.', 'invalid', {
      code: 'Son 4 números.',
    });
  }
  let record = currentRecord(request);
  if (!record) {
    // Trabajos aceptados antes de existir el código: se genera ahora y el cliente ya lo ve en el pedido.
    if (!request.acceptedOfferId) throw new ApiError('Este trabajo ya no está en curso.', 'conflict');
    issueCompletionCode(request.id, request.acceptedOfferId, now);
    record = currentRecord(request)!;
  }
  if (record.totalFailures >= MAX_TOTAL_FAILURES) {
    throw new ApiError(
      'Ingresaste mal el código demasiadas veces. El trabajo se va a cerrar solo a las 4 horas de tu llegada.',
      'rate_limited',
    );
  }
  if (record.lockedUntil > now) {
    throw new ApiError(`Demasiados intentos. Probá de nuevo a las ${formatTime(record.lockedUntil)}.`, 'rate_limited');
  }

  if (safeEqual(code, record.code)) return;

  const failures = record.failures + 1;
  const totalFailures = record.totalFailures + 1;
  const locked = failures >= FAILURES_PER_LOCK;
  db.write((s) => {
    s.completionCodes[request.id] = {
      ...record,
      failures: locked ? 0 : failures,
      totalFailures,
      lockedUntil: locked ? now + LOCK_MS : 0,
    };
  });
  if (locked) {
    pushNotification(request.clientId, {
      kind: 'completion_code_failed',
      title: 'Ingresaron mal tu código varias veces',
      body: 'Dale el código de 4 números al prestador solo cuando el trabajo esté terminado. Si algo no está bien, podés denunciarlo desde el pedido.',
      requestId: request.id,
    });
  }
  const left = MAX_TOTAL_FAILURES - totalFailures;
  throw new ApiError(
    locked
      ? `Código incorrecto. Probá de nuevo a las ${formatTime(now + LOCK_MS)}.`
      : `Código incorrecto. Pedile al cliente el código que le aparece en el pedido.${left <= 3 ? ` Te quedan ${left} intentos.` : ''}`,
    'invalid',
    { code: 'Código incorrecto.' },
  );
}

/**
 * Cierra el trabajo: con el código del cliente, o solo a las 4 horas de la llegada.
 * Borra el recorrido GPS y el código, y libera la agenda del prestador.
 */
export function closeJob(request: ServiceRequest, method: CompletionMethod, now = Date.now()) {
  const updated = db.write((s) => {
    const r = s.requests[request.id];
    r.status = 'completed';
    r.updatedAt = now;
    if (r.trip) r.trip = { ...r.trip, completedAt: now, completionMethod: method };
    delete s.completionCodes[request.id];
    return r;
  });
  clearTracking(request.id);
  const provider = firstName(getById(db.read().users, request.providerId)?.name ?? 'El prestador');

  if (method === 'code') {
    addSystemMessage(request.id, `${provider} marcó el trabajo como terminado con tu código. ¡Gracias por usar la app!`);
    pushNotification(request.clientId, {
      kind: 'job_completed',
      title: `${provider} terminó el trabajo`,
      body: 'Si hubo algún problema, podés denunciarlo desde el pedido.',
      requestId: request.id,
    });
  } else {
    addSystemMessage(request.id, 'El trabajo se cerró solo: pasaron 4 horas desde la llegada sin que se ingresara el código.');
    pushNotification(request.clientId, {
      kind: 'job_completed',
      title: 'Se cerró tu pedido',
      body: `Pasaron 4 horas desde que llegó ${provider} sin que se ingresara tu código. Si el trabajo no quedó terminado, podés denunciarlo desde el pedido.`,
      requestId: request.id,
    });
    if (request.providerId) {
      pushNotification(request.providerId, {
        kind: 'job_auto_closed',
        title: 'El trabajo se cerró solo',
        body: 'Pasaron 4 horas desde tu llegada sin el código del cliente. No cuenta como trabajo confirmado en tu perfil.',
        requestId: request.id,
      });
    }
  }
  return updated;
}
