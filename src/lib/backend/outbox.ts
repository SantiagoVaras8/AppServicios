import { randomId } from '@/lib/crypto';
import type { OutboxMessage } from '@/lib/types';

import { requireReviewer } from './auth';
import { db } from './db';

/**
 * Bandeja de salida de emails y SMS.
 *
 * En la demo los mensajes quedan acá para ver exactamente qué se mandaría.
 * En producción, una función del servidor los toma y los despacha con un proveedor
 * de email (p. ej. Resend) y de SMS (p. ej. Twilio). Reglas que se mantienen en ambos casos:
 * - Nunca se adjuntan documentos ni fotos: solo avisos y un enlace al panel o a la app.
 * - El destinatario sale siempre de datos guardados en el backend, nunca de lo que mande la pantalla.
 */

/** Casilla del equipo de revisión. En producción, una variable de entorno del servidor. */
export const REVIEW_INBOX = 'verificaciones@oficiosyservicios.example';

function queue(message: Omit<OutboxMessage, 'id' | 'createdAt'>) {
  const record: OutboxMessage = { ...message, id: randomId(), createdAt: Date.now() };
  db.write((s) => {
    s.outbox[record.id] = record;
  });
  return record;
}

type Options = { secret?: boolean };

export function queueEmail(to: string, subject: string, body: string, userId: string | null, options: Options = {}) {
  return queue({ channel: 'email', to, subject, body, userId, ...(options.secret ? { secret: true } : {}) });
}

export function queueSms(to: string, body: string, userId: string | null, options: Options = {}) {
  return queue({ channel: 'sms', to, subject: null, body, userId, ...(options.secret ? { secret: true } : {}) });
}

/** Tapa los códigos de verificación: ni el equipo interno tiene por qué verlos. */
function redact(text: string) {
  return text.replace(/\b\d{6}\b/g, '••••••');
}

/** Solo revisores (para ver en la demo qué se envió). */
export function listOutbox(token: string | null): OutboxMessage[] {
  requireReviewer(token);
  return Object.values(db.read().outbox)
    .map((m) => (m.secret ? { ...m, subject: m.subject ? redact(m.subject) : null, body: redact(m.body) } : m))
    .sort((a, b) => b.createdAt - a.createdAt);
}
