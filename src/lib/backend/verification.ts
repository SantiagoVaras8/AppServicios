import { randomDigits, randomToken, safeEqual, sha256 } from '@/lib/crypto';
import type { ContactChannel, UserRecord, VerificationRecord } from '@/lib/types';
import { normalizeEmail, validateEmail, validatePhone } from '@/lib/validation';

import { findUserByEmail, requireAccount, requireActor, toCurrentUser } from './auth';
import { db } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { queueEmail, queueSms } from './outbox';

/**
 * Verificación de email y teléfono con un código de 6 dígitos.
 *
 * Evita registrar el email o el teléfono de otra persona: sin confirmar los dos, la cuenta no opera
 * y los avisos (aprobaciones, suspensiones) no le llegan a un tercero.
 * - Solo se guarda el hash del código; en claro va únicamente en el email o SMS.
 * - Vence a los 10 minutos, admite 5 intentos y se puede reenviar cada 60 s (máximo 5 por hora).
 * - Un teléfono verificado no puede usarse en otra cuenta (una persona, una cuenta).
 */

const CODE_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_SENDS_PER_HOUR = 5;
const HOUR_MS = 60 * 60_000;
/** Códigos por hora a un mismo email o teléfono, sumando TODAS las cuentas (evita usar la app para bombardear a alguien). */
const MAX_SENDS_PER_TARGET_PER_HOUR = 5;

export type ChannelStatus = {
  verified: boolean;
  /** Dato a verificar, enmascarado (el usuario lo reconoce, quien mira por encima del hombro no) */
  target: string;
  /** Código pendiente para este canal */
  pending: { target: string; expiresAt: number; resendAt: number; purpose: 'verify' | 'change' } | null;
};

export type ContactStatus = Record<ContactChannel, ChannelStatus>;

function recordKey(userId: string, channel: ContactChannel) {
  return `${userId}:${channel}`;
}

function phoneDigits(phone: string) {
  return phone.replace(/\D/g, '');
}

export function maskEmail(email: string) {
  const [user = '', domain = ''] = email.split('@');
  const visible = user.slice(0, user.length <= 4 ? 1 : 2);
  return `${visible}${'•'.repeat(Math.max(1, user.length - visible.length))}@${domain}`;
}

export function maskPhone(phone: string) {
  const digits = phoneDigits(phone);
  return digits.length ? `•••• ${digits.slice(-4)}` : '';
}

function mask(channel: ContactChannel, value: string) {
  return channel === 'email' ? maskEmail(value) : maskPhone(value);
}

/**
 * Anula el código pendiente pero conserva el historial de envíos:
 * si se borrara el registro, se reiniciarían la espera entre envíos y el tope por hora.
 */
function invalidate(key: string) {
  db.write((s) => {
    const record = s.verifications[key];
    if (record) s.verifications[key] = { ...record, expiresAt: 0, codeHash: '', salt: '' };
  });
}

function hashCode(code: string, salt: string) {
  return sha256(`${salt}:${code}`);
}

/** Otro usuario (activo) ya verificó este teléfono. */
function phoneTakenByOther(userId: string, phone: string) {
  const digits = phoneDigits(phone);
  return Object.values(db.read().users).some(
    (u) => u.id !== userId && !u.deletedAt && !!u.phoneVerifiedAt && phoneDigits(u.phone) === digits,
  );
}

/** Genera y "envía" un código. Aplica la espera entre envíos y el tope por hora aunque cambie el destino. */
async function issueCode(user: UserRecord, channel: ContactChannel, target: string, purpose: 'verify' | 'change') {
  const now = Date.now();
  const key = recordKey(user.id, channel);
  const previous = db.read().verifications[key];
  const sends = (previous?.sends ?? []).filter((t) => now - t < HOUR_MS);
  const last = sends[sends.length - 1];
  if (last && now - last < RESEND_COOLDOWN_MS) {
    const seconds = Math.ceil((RESEND_COOLDOWN_MS - (now - last)) / 1000);
    throw new ApiError(`Esperá ${seconds} s para pedir otro código.`, 'rate_limited');
  }
  if (sends.length >= MAX_SENDS_PER_HOUR) {
    const minutes = Math.ceil((HOUR_MS - (now - sends[0])) / 60_000);
    throw new ApiError(`Pediste muchos códigos. Probá de nuevo en ${minutes} min.`, 'rate_limited');
  }
  const destination = channel === 'email' ? target : phoneDigits(target);
  const toSameDestination = Object.values(db.read().outbox).filter(
    (m) =>
      m.secret &&
      now - m.createdAt < HOUR_MS &&
      (channel === 'email' ? m.channel === 'email' && m.to === destination : m.channel === 'sms' && phoneDigits(m.to) === destination),
  ).length;
  if (toSameDestination >= MAX_SENDS_PER_TARGET_PER_HOUR) {
    throw new ApiError('Se pidieron muchos códigos para ese dato. Probá de nuevo en una hora.', 'rate_limited');
  }

  const code = randomDigits(6);
  const salt = randomToken(16);
  const record: VerificationRecord = {
    userId: user.id,
    channel,
    purpose,
    target,
    codeHash: await hashCode(code, salt),
    salt,
    expiresAt: now + CODE_TTL_MS,
    attempts: 0,
    sends: [...sends, now],
  };
  db.write((s) => {
    s.verifications[key] = record;
  });

  if (channel === 'email') {
    queueEmail(
      target,
      `${code} es tu código de Oficios y Servicios`,
      `Tu código para confirmar este email es ${code}. Vence en 10 minutos.\n\nSi no creaste una cuenta en Oficios y Servicios, ignorá este mensaje: sin el código nadie puede usar tu email.`,
      user.id,
      { secret: true },
    );
  } else {
    queueSms(
      target,
      `Oficios y Servicios: tu código es ${code}. Vence en 10 min. No se lo pases a nadie: nunca te lo vamos a pedir.`,
      user.id,
      { secret: true },
    );
  }
  await db.flush();
}

function channelStatus(user: UserRecord, channel: ContactChannel, now: number): ChannelStatus {
  const value = channel === 'email' ? user.email : user.phone;
  const record = db.read().verifications[recordKey(user.id, channel)];
  const lastSend = record?.sends[record.sends.length - 1] ?? 0;
  return {
    verified: channel === 'email' ? !!user.emailVerifiedAt : !!user.phoneVerifiedAt,
    target: mask(channel, value),
    pending:
      record && record.expiresAt > now
        ? {
            target: mask(channel, record.target),
            expiresAt: record.expiresAt,
            resendAt: lastSend + RESEND_COOLDOWN_MS,
            purpose: record.purpose,
          }
        : null,
  };
}

export function getContactStatus(token: string | null): ContactStatus {
  const user = requireAccount(token);
  const now = Date.now();
  return { email: channelStatus(user, 'email', now), phone: channelStatus(user, 'phone', now) };
}

function checkChannel(channel: unknown): asserts channel is ContactChannel {
  if (channel !== 'email' && channel !== 'phone') throw new ApiError('Canal inválido.', 'invalid');
}

/** Envía (o reenvía) el código para confirmar el email o el teléfono actual de la cuenta. */
export async function sendVerificationCode(token: string | null, channel: ContactChannel) {
  checkChannel(channel);
  const user = requireAccount(token);
  if (channel === 'email' ? user.emailVerifiedAt : user.phoneVerifiedAt) {
    throw new ApiError('Ya está confirmado.', 'conflict');
  }
  await issueCode(user, channel, channel === 'email' ? user.email : user.phone, 'verify');
  return true;
}

/**
 * Corrige un email o teléfono mal escrito mientras todavía no está confirmado, y manda el código al nuevo.
 * Una vez confirmado ya no se cambia por acá (el teléfono, con requestPhoneChange; el email, por soporte).
 */
export async function correctUnverifiedContact(token: string | null, channel: ContactChannel, value: string) {
  checkChannel(channel);
  const user = requireAccount(token);
  if (channel === 'email' ? user.emailVerifiedAt : user.phoneVerifiedAt) {
    throw new ApiError('Ese dato ya está confirmado.', 'forbidden');
  }
  const raw = typeof value === 'string' ? value : '';
  if (channel === 'email') {
    const error = validateEmail(raw);
    if (error) throw new ApiError(error, 'invalid', { value: error });
    const email = normalizeEmail(raw);
    if (email === user.email) throw new ApiError('Es el mismo email.', 'invalid', { value: 'Es el mismo email.' });
    if (findUserByEmail(email)) {
      throw new ApiError('Ya existe una cuenta con ese email.', 'conflict', { value: 'Ya existe una cuenta con ese email.' });
    }
    await issueCode(user, 'email', email, 'verify');
    // Mientras se generaba el código pudo registrarse ese email en otra cuenta.
    if (findUserByEmail(email)) {
      throw new ApiError('Ya existe una cuenta con ese email.', 'conflict', { value: 'Ya existe una cuenta con ese email.' });
    }
    db.write((s) => {
      s.users[user.id].email = email;
    });
  } else {
    const error = validatePhone(raw);
    if (error) throw new ApiError(error, 'invalid', { value: error });
    const phone = raw.trim();
    if (phoneDigits(phone) === phoneDigits(user.phone)) {
      throw new ApiError('Es el mismo teléfono.', 'invalid', { value: 'Es el mismo teléfono.' });
    }
    await issueCode(user, 'phone', phone, 'verify');
    db.write((s) => {
      s.users[user.id].phone = phone;
    });
  }
  await db.flush();
  return true;
}

/** Cambiar el teléfono de una cuenta ya verificada: se guarda recién al confirmar el código del número nuevo. */
export async function requestPhoneChange(token: string | null, phone: string) {
  const user = requireActor(token);
  const raw = typeof phone === 'string' ? phone : '';
  const error = validatePhone(raw);
  if (error) throw new ApiError(error, 'invalid', { phone: error });
  if (phoneDigits(raw) === phoneDigits(user.phone)) {
    throw new ApiError('Es el mismo teléfono.', 'invalid', { phone: 'Es el mismo teléfono que ya tenés.' });
  }
  await issueCode(user, 'phone', raw.trim(), 'change');
  return true;
}

export async function confirmVerificationCode(token: string | null, channel: ContactChannel, code: string) {
  checkChannel(channel);
  const user = requireAccount(token);
  const key = recordKey(user.id, channel);
  const record = db.read().verifications[key];
  const now = Date.now();
  if (!record || record.expiresAt <= now) {
    throw new ApiError('El código venció. Pedí uno nuevo.', 'invalid', { code: 'El código venció. Pedí uno nuevo.' });
  }
  const clean = typeof code === 'string' ? code.replace(/\s/g, '') : '';
  if (!/^\d{6}$/.test(clean)) {
    throw new ApiError('El código tiene 6 números.', 'invalid', { code: 'El código tiene 6 números.' });
  }

  // Cada intento cuenta antes de comparar: no se puede probar en paralelo más veces que el tope.
  const attempts = record.attempts + 1;
  db.write((s) => {
    s.verifications[key].attempts = attempts;
  });
  const ok = safeEqual(await hashCode(clean, record.salt), record.codeHash);
  if (!ok) {
    if (attempts >= MAX_ATTEMPTS) {
      invalidate(key);
      await db.flush();
      throw new ApiError('Te equivocaste muchas veces. Pedí un código nuevo.', 'invalid', {
        code: 'Te equivocaste muchas veces. Pedí un código nuevo.',
      });
    }
    await db.flush();
    const left = MAX_ATTEMPTS - attempts;
    const message = `Código incorrecto. Te queda${left === 1 ? '' : 'n'} ${left} intento${left === 1 ? '' : 's'}.`;
    throw new ApiError(message, 'invalid', { code: message });
  }

  // Lo que se confirma tiene que seguir siendo el dato de la cuenta (o el teléfono nuevo pedido).
  const current = db.read().users[user.id];
  if (record.purpose === 'verify') {
    const value = channel === 'email' ? current.email : current.phone;
    if (value !== record.target) {
      invalidate(key);
      throw new ApiError('Ese código era para otro dato. Pedí uno nuevo.', 'conflict');
    }
  }
  if (channel === 'phone' && phoneTakenByOther(user.id, record.target)) {
    invalidate(key);
    await db.flush();
    throw new ApiError('Ese teléfono ya está confirmado en otra cuenta. Usá otro número.', 'conflict', {
      code: 'Ese teléfono ya está confirmado en otra cuenta. Usá otro número.',
    });
  }

  const updated = db.write((s) => {
    const u = s.users[user.id];
    if (channel === 'email') u.emailVerifiedAt = now;
    else {
      u.phone = record.target;
      u.phoneVerifiedAt = now;
    }
    return u;
  });
  // Usado: se anula, conservando los envíos (sigue contando para el tope por hora).
  invalidate(key);
  if (record.purpose === 'change') {
    queueEmail(
      updated.email,
      'Cambiaste tu teléfono',
      `El teléfono de tu cuenta ahora es el que termina en ${phoneDigits(updated.phone).slice(-4)}.\n\nSi no fuiste vos, escribinos enseguida.`,
      updated.id,
    );
  }
  events.emit('profileUpdated', { user: updated });
  await db.flush();
  return toCurrentUser(updated);
}

/**
 * SOLO DEMO EN DESARROLLO: como el email y el SMS no salen de verdad, muestra el último código enviado.
 * En un build de producción tira error.
 */
export function devPeekCode(token: string | null, channel: ContactChannel): string | null {
  if (!__DEV__) throw new ApiError('No disponible.', 'forbidden');
  const user = requireAccount(token);
  const wanted = channel === 'email' ? 'email' : 'sms';
  const last = Object.values(db.read().outbox)
    .filter((m) => m.userId === user.id && m.secret && m.channel === wanted)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return last?.body.match(/\b\d{6}\b/)?.[0] ?? null;
}
