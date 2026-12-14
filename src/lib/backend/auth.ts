import { isCategoryId, type ServiceCategoryId } from '@/constants/services';
import { hashPassword, randomId, randomToken, safeEqual, sha256 } from '@/lib/crypto';
import { isValidPoint } from '@/lib/geo';
import { LEGAL_VERSION } from '@/lib/legal';
import type { AppMode, CurrentUser, GeoPoint, PublicProfile, Suspension, UserRecord } from '@/lib/types';
import {
  normalizeEmail,
  validateEmail,
  validateName,
  validatePassword,
  validatePhone,
} from '@/lib/validation';

import { db } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { pauseUntil } from './schedule';
import {
  removeIdentityDocuments,
  storeIdentityDocuments,
  validateIdentityDocuments,
  type IdentityDocumentsInput,
} from './identity';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const LOCK_MS = 60_000;

/** Token en claro -> clave de sesión (hash). Solo vive en memoria. */
const sessionKeyCache = new Map<string, string>();

/** Suspensión vigente: la baja definitiva siempre; la temporal hasta su fecha de fin. */
export function activeSuspension(user: UserRecord, now = Date.now()): Suspension | null {
  const s = user.suspension;
  if (!s) return null;
  if (s.kind === 'permanent') return s;
  return s.until && s.until > now ? s : null;
}

/** El certificado de antecedentes venció (cuentas sin fecha: se completa en la tarea de guarda). */
export function criminalRecordExpired(user: UserRecord, now = Date.now()) {
  return typeof user.criminalRecordValidUntil === 'number' && user.criminalRecordValidUntil <= now;
}

/** Aceptó la versión vigente de los textos legales (si cambian de versión, se vuelve a pedir). */
export function hasCurrentConsent(user: UserRecord) {
  if (user.authMethod === 'staff' || user.authMethod === 'demo') return true;
  return user.consent?.version === LEGAL_VERSION;
}

/** Email y teléfono confirmados con código. El equipo interno se crea verificado en el servidor. */
export function contactVerified(user: UserRecord) {
  if (user.authMethod === 'staff' || user.authMethod === 'demo') return true;
  return !!user.emailVerifiedAt && !!user.phoneVerifiedAt;
}

/**
 * Oficios con los que esta cuenta puede trabajar ahora: los activos que además aprobó un revisor,
 * sin suspensión vigente y con el certificado de antecedentes al día.
 * Es la única fuente de verdad para recibir pedidos, verlos y ofertar.
 * (Las cuentas simuladas de la demo no pasan por revisión.)
 */
export function providerTrades(user: UserRecord): ServiceCategoryId[] {
  if (user.authMethod === 'demo') return user.isProvider && !activeSuspension(user) ? user.trades : [];
  if (!user.isProvider || (user.role ?? 'user') !== 'user' || user.deletedAt) return [];
  if (activeSuspension(user) || criminalRecordExpired(user)) return [];
  const approved = user.approvedTrades ?? [];
  return user.trades.filter((t) => approved.includes(t));
}

/**
 * Modo efectivo. Todos entran como clientes; el modo prestador se activa a mano desde
 * Cuenta > Ofrecer servicios, y solo con oficios aprobados por un revisor.
 */
export function modeOf(user: UserRecord): AppMode {
  return providerTrades(user).length > 0 && user.mode === 'provider' ? 'provider' : 'client';
}

/** Hasta cuándo no recibe pedidos por sus trabajos aceptados (ver la agenda en schedule.ts). */
export function busyUntil(user: UserRecord, now = Date.now()) {
  return pauseUntil(user, now);
}

export function toCurrentUser(user: UserRecord): CurrentUser {
  const {
    passwordHash: _hash,
    passwordSalt: _salt,
    mode: _mode,
    busyUntil: _busy,
    identity,
    approvedTrades,
    role,
    suspension: _suspension,
    criminalRecordWarnedAt: _warned,
    documentsPurgedAt: _purged,
    ...rest
  } = user;
  const suspension = activeSuspension(user);
  return {
    ...rest,
    suspension: suspension
      ? { kind: suspension.kind, reason: suspension.reason, at: suspension.at, until: suspension.until }
      : null,
    trades: providerTrades(user),
    approvedTrades: approvedTrades ?? [],
    role: role ?? 'user',
    mode: modeOf(user),
    busyUntil: busyUntil(user),
    identity: identity ? { status: identity.status, submittedAt: identity.submittedAt } : null,
  };
}

export function toPublicProfile(user: UserRecord): PublicProfile {
  const jobsDone = Object.values(db.read().requests).filter(
    // Solo cuentan los confirmados con el código del cliente (o anteriores a existir el código).
    (r) => r.providerId === user.id && r.status === 'completed' && r.trip?.completionMethod !== 'auto',
  ).length;
  return {
    id: user.id,
    name: user.name,
    isProvider: providerTrades(user).length > 0,
    trades: providerTrades(user),
    jobsDone,
  };
}

function cleanTrades(trades: unknown): ServiceCategoryId[] {
  if (!Array.isArray(trades)) return [];
  return [...new Set(trades.filter(isCategoryId))];
}

export function findUserByEmail(email: string) {
  const normalized = normalizeEmail(email);
  return Object.values(db.read().users).find((u) => u.email === normalized);
}

async function createSession(userId: string) {
  const token = randomToken(32);
  const key = await sha256(token);
  const now = Date.now();
  db.write((s) => {
    for (const [k, session] of Object.entries(s.sessions)) {
      if (session.expiresAt < now) delete s.sessions[k];
    }
    s.sessions[key] = { userId, expiresAt: now + SESSION_TTL_MS };
  });
  sessionKeyCache.set(token, key);
  return token;
}

/* ------------------------------------------------------------------ */
/* Registro e inicio de sesión                                         */
/* ------------------------------------------------------------------ */

/**
 * Todas las cuentas se crean como clientes. Los oficios se configuran después,
 * desde Cuenta > Ofrecer servicios.
 */
export type RegisterInput = IdentityDocumentsInput & {
  name: string;
  email: string;
  phone: string;
  password: string;
  /** Obligatoria: sin acceso a la ubicación no se puede crear la cuenta. */
  location: GeoPoint;
  /** Aceptó Términos y Política de privacidad */
  acceptTerms: boolean;
  /** Consentimiento expreso para tratar la foto del DNI y datos biométricos (dato sensible) */
  acceptSensitiveData: boolean;
};

export async function register(input: RegisterInput) {
  const fields: Record<string, string> = {};
  const nameError = validateName(input.name);
  const emailError = validateEmail(input.email);
  const phoneError = validatePhone(input.phone);
  const passwordError = validatePassword(input.password);
  if (nameError) fields.name = nameError;
  if (emailError) fields.email = emailError;
  if (phoneError) fields.phone = phoneError;
  if (passwordError) fields.password = passwordError;
  Object.assign(fields, validateIdentityDocuments(input));
  if (!isValidPoint(input.location)) fields.location = 'Necesitamos tu ubicación para crear la cuenta.';
  if (input.acceptTerms !== true) fields.acceptTerms = 'Tenés que aceptar los Términos y la Política de privacidad.';
  if (input.acceptSensitiveData !== true) {
    fields.acceptSensitiveData = 'Sin este consentimiento no podemos verificar tu identidad.';
  }

  if (Object.keys(fields).length) throw new ApiError('Revisá los datos marcados.', 'invalid', fields);

  const email = normalizeEmail(input.email);
  if (findUserByEmail(email)) {
    throw new ApiError('Ya existe una cuenta con ese email.', 'conflict', {
      email: 'Ya existe una cuenta con ese email. Iniciá sesión.',
    });
  }

  const salt = randomToken(16);
  const passwordHash = await hashPassword(input.password, salt);
  const now = Date.now();
  const user: UserRecord = {
    id: randomId(),
    name: input.name.trim().replace(/\s+/g, ' '),
    email,
    phone: input.phone.trim(),
    passwordHash,
    passwordSalt: salt,
    authMethod: 'password',
    isProvider: false,
    trades: [],
    location: { latitude: input.location.latitude, longitude: input.location.longitude },
    mode: 'client',
    busyUntil: null,
    identity: { status: 'pending', submittedAt: now },
    emailVerifiedAt: null,
    phoneVerifiedAt: null,
    consent: { version: LEGAL_VERSION, termsAt: now, sensitiveDataAt: now },
    createdAt: now,
  };

  // Primero las fotos: si no se pueden guardar, la cuenta no se crea.
  await storeIdentityDocuments(user.id, input, now);
  // Mientras se guardaban las fotos pudo registrarse el mismo email (doble toque, dos pestañas).
  if (findUserByEmail(email)) {
    await removeIdentityDocuments(user.id);
    throw new ApiError('Ya existe una cuenta con ese email.', 'conflict', {
      email: 'Ya existe una cuenta con ese email. Iniciá sesión.',
    });
  }
  db.write((s) => {
    s.users[user.id] = user;
  });
  const token = await createSession(user.id);
  await db.flush();
  return { token, user: toCurrentUser(user) };
}

/**
 * Cuentas creadas antes de pedir el consentimiento, o cuando cambia la versión de los textos legales:
 * lo dan antes de seguir usando la app.
 */
export async function acceptLegalTerms(token: string | null, input: { acceptTerms: boolean; acceptSensitiveData: boolean }) {
  const actor = requireAccount(token);
  const fields: Record<string, string> = {};
  if (input.acceptTerms !== true) fields.acceptTerms = 'Tenés que aceptar los Términos y la Política de privacidad.';
  if (input.acceptSensitiveData !== true) {
    fields.acceptSensitiveData = 'Sin este consentimiento no podemos verificar tu identidad.';
  }
  if (Object.keys(fields).length) throw new ApiError('Revisá lo marcado.', 'invalid', fields);
  const now = Date.now();
  const updated = db.write((s) => {
    s.users[actor.id].consent = { version: LEGAL_VERSION, termsAt: now, sensitiveDataAt: now };
    return s.users[actor.id];
  });
  await db.flush();
  return toCurrentUser(updated);
}

/**
 * Para cuentas creadas antes de pedir el DNI: lo envían una sola vez.
 * Después no se puede reemplazar desde la app (evita cambiar las fotos de una cuenta ya revisada).
 */
export async function submitIdentity(token: string | null, input: IdentityDocumentsInput) {
  const actor = requireAccount(token);
  if (actor.identity) throw new ApiError('Ya enviaste las fotos de tu DNI.', 'conflict');
  if (!hasCurrentConsent(actor)) {
    throw new ApiError('Primero aceptá el uso de tus datos para verificar tu identidad.', 'forbidden');
  }
  const fields = validateIdentityDocuments(input);
  if (Object.keys(fields).length) throw new ApiError('Revisá las fotos marcadas.', 'invalid', fields);

  const now = Date.now();
  await storeIdentityDocuments(actor.id, input, now);
  const updated = db.write((s) => {
    const user = s.users[actor.id];
    user.identity ??= { status: 'pending', submittedAt: now };
    return user;
  });
  await db.flush();
  return toCurrentUser(updated);
}

const INVALID_LOGIN = 'Email o contraseña incorrectos.';

export async function login(emailInput: string, password: string) {
  const email = normalizeEmail(emailInput);
  const now = Date.now();
  const attempt = db.read().loginAttempts[email];
  if (attempt && attempt.lockedUntil > now) {
    const seconds = Math.ceil((attempt.lockedUntil - now) / 1000);
    throw new ApiError(`Demasiados intentos. Probá de nuevo en ${seconds} s.`, 'rate_limited');
  }

  const user = findUserByEmail(email);
  const canUsePassword = !!user && user.authMethod === 'password' && !!user.passwordHash;
  // Se calcula el hash aunque el usuario no exista, para no revelar por tiempo de respuesta qué emails están registrados.
  const hash = await hashPassword(password, canUsePassword ? user.passwordSalt : 'sal-ficticia');

  if (!canUsePassword || !safeEqual(hash, user.passwordHash)) {
    db.write((s) => {
      const prev = s.loginAttempts[email] ?? { failures: 0, lockedUntil: 0 };
      const failures = prev.failures + 1;
      s.loginAttempts[email] =
        failures >= MAX_LOGIN_FAILURES
          ? { failures: 0, lockedUntil: now + LOCK_MS }
          : { failures, lockedUntil: 0 };
    });
    throw new ApiError(INVALID_LOGIN, 'unauthorized');
  }

  db.write((s) => {
    delete s.loginAttempts[email];
    // Cada inicio de sesión arranca como cliente: para trabajar se entra desde Cuenta > Ofrecer servicios.
    s.users[user.id].mode = 'client';
  });
  const token = await createSession(user.id);
  return { token, user: toCurrentUser(user) };
}

/**
 * SOLO DEMO EN DESARROLLO: entra con la cuenta de revisor de prueba (la crea si no existe).
 * En un build de producción tira error: los revisores se crean en el servidor, nunca desde la app.
 */
export async function devReviewerSignIn() {
  if (!__DEV__) throw new ApiError('No disponible.', 'forbidden');
  let reviewer = Object.values(db.read().users).find((u) => u.role === 'reviewer' && u.authMethod === 'staff');
  if (!reviewer) {
    const now = Date.now();
    const created: UserRecord = {
      id: randomId(),
      name: 'Equipo de revisión',
      email: 'revisor@demo.invalid',
      phone: '',
      passwordHash: '',
      passwordSalt: '',
      authMethod: 'staff',
      role: 'reviewer',
      isProvider: false,
      trades: [],
      location: null,
      mode: 'client',
      busyUntil: null,
      identity: { status: 'verified', submittedAt: now },
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      createdAt: now,
    };
    db.write((s) => {
      s.users[created.id] = created;
    });
    reviewer = created;
  }
  const token = await createSession(reviewer.id);
  return { token, user: toCurrentUser(reviewer) };
}

/** Valida un token guardado en el dispositivo y lo deja listo para usar. */
export async function restoreSession(token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) throw new ApiError('Sesión inválida.', 'unauthorized');
  const key = await sha256(token);
  const session = db.read().sessions[key];
  const owner = session ? db.read().users[session.userId] : undefined;
  if (!session || session.expiresAt < Date.now() || !owner || owner.deletedAt) {
    throw new ApiError('Tu sesión expiró. Iniciá sesión de nuevo.', 'unauthorized');
  }
  sessionKeyCache.set(token, key);
  return toCurrentUser(db.read().users[session.userId]);
}

export function logout(token: string | null) {
  if (!token) return;
  const key = sessionKeyCache.get(token);
  sessionKeyCache.delete(token);
  if (key) {
    db.write((s) => {
      delete s.sessions[key];
    });
  }
}

/**
 * Equivalente a la verificación de token del servidor: la identidad sale siempre
 * de la sesión, nunca de un id que mande la pantalla. No exige el DNI.
 */
function requireAccount(token: string | null): UserRecord {
  const key = token ? sessionKeyCache.get(token) : undefined;
  const session = key ? db.read().sessions[key] : undefined;
  if (!session || session.expiresAt < Date.now()) {
    throw new ApiError('Tu sesión expiró. Iniciá sesión de nuevo.', 'unauthorized');
  }
  const user = db.read().users[session.userId];
  if (!user || user.deletedAt) throw new ApiError('Tu sesión expiró. Iniciá sesión de nuevo.', 'unauthorized');
  return user;
}

export { requireAccount };

/**
 * La usa toda operación de la API. Además de la sesión exige haber enviado el DNI y confirmado
 * email y teléfono: aunque una pantalla se saltee un paso, el "servidor" no deja operar sin ellos.
 */
export function requireActor(token: string | null): UserRecord {
  const user = requireAccount(token);
  if (!hasCurrentConsent(user)) {
    throw new ApiError('Para usar la app primero aceptá los Términos y la Política de privacidad.', 'forbidden');
  }
  if (!user.identity) {
    throw new ApiError('Para usar la app primero enviá las fotos de tu DNI.', 'forbidden');
  }
  if (!contactVerified(user)) {
    throw new ApiError('Para usar la app primero confirmá tu email y tu teléfono.', 'forbidden');
  }
  return user;
}

/**
 * Confirma la contraseña antes de una acción sensible (p. ej. borrar la cuenta).
 * Comparte el bloqueo por intentos fallidos con el inicio de sesión.
 */
export async function confirmPassword(user: UserRecord, password: string) {
  if (user.authMethod !== 'password' || !user.passwordHash) return;
  const now = Date.now();
  const attempt = db.read().loginAttempts[user.email];
  if (attempt && attempt.lockedUntil > now) {
    const seconds = Math.ceil((attempt.lockedUntil - now) / 1000);
    throw new ApiError(`Demasiados intentos. Probá de nuevo en ${seconds} s.`, 'rate_limited');
  }
  const hash = await hashPassword(typeof password === 'string' ? password : '', user.passwordSalt);
  if (safeEqual(hash, user.passwordHash)) return;
  db.write((s) => {
    const prev = s.loginAttempts[user.email] ?? { failures: 0, lockedUntil: 0 };
    const failures = prev.failures + 1;
    s.loginAttempts[user.email] =
      failures >= MAX_LOGIN_FAILURES ? { failures: 0, lockedUntil: now + LOCK_MS } : { failures, lockedUntil: 0 };
  });
  throw new ApiError('La contraseña no es correcta.', 'unauthorized', { password: 'La contraseña no es correcta.' });
}

/** Solo cuentas del equipo de revisión. */
export function requireReviewer(token: string | null): UserRecord {
  const user = requireActor(token);
  if (user.role !== 'reviewer' || user.authMethod !== 'staff') {
    throw new ApiError('No tenés permiso para hacer esto.', 'forbidden');
  }
  return user;
}

/** Cuentas comunes: los revisores no usan el marketplace (separación de funciones). */
export function requireMember(token: string | null): UserRecord {
  const user = requireActor(token);
  if ((user.role ?? 'user') !== 'user') throw new ApiError('Esta cuenta es del equipo de revisión.', 'forbidden');
  return user;
}

export function getCurrentUser(token: string | null): CurrentUser | null {
  try {
    return toCurrentUser(requireAccount(token));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Perfil                                                              */
/* ------------------------------------------------------------------ */

/**
 * Los oficios no se cambian acá: los aprueba un revisor y se activan con updateTrades.
 * El teléfono tampoco: se cambia confirmando un código por SMS al número nuevo (verification.ts).
 */
export type ProfilePatch = {
  name?: string;
};

export function updateProfile(token: string | null, patch: ProfilePatch) {
  const actor = requireActor(token);
  const fields: Record<string, string> = {};
  if (patch.name !== undefined) {
    const e = validateName(patch.name);
    if (e) fields.name = e;
  }
  if (Object.keys(fields).length) throw new ApiError('Revisá los datos marcados.', 'invalid', fields);

  const updated = db.write((s) => {
    const user = s.users[actor.id];
    if (patch.name !== undefined) user.name = patch.name.trim().replace(/\s+/g, ' ');
    return user;
  });
  events.emit('profileUpdated', { user: updated });
  return toCurrentUser(updated);
}

/**
 * Elige con cuáles de sus oficios aprobados quiere recibir pedidos.
 * Nunca puede sumar uno que no aprobó un revisor. Sin ninguno activo vuelve a modo cliente.
 */
export function updateTrades(token: string | null, trades: ServiceCategoryId[]) {
  const actor = requireMember(token);
  const approved = actor.approvedTrades ?? [];
  if (!actor.isProvider || !approved.length) {
    throw new ApiError('Primero tu solicitud para trabajar tiene que estar aprobada.', 'forbidden');
  }
  const clean = cleanTrades(trades);
  if (clean.some((t) => !approved.includes(t))) {
    throw new ApiError('Solo podés activar los oficios que te aprobaron.', 'forbidden', {
      trades: 'Solo podés activar los oficios que te aprobaron.',
    });
  }
  const updated = db.write((s) => {
    const user = s.users[actor.id];
    user.trades = clean;
    if (!clean.length) user.mode = 'client';
    return user;
  });
  events.emit('profileUpdated', { user: updated });
  return toCurrentUser(updated);
}

/** El "interruptor": pasa la app de modo cliente a modo prestador y viceversa. */
export function setMode(token: string | null, mode: AppMode) {
  const actor = requireMember(token);
  if (mode !== 'client' && mode !== 'provider') throw new ApiError('Modo inválido.', 'invalid');
  if (mode === 'provider' && providerTrades(actor).length === 0) {
    const suspension = activeSuspension(actor);
    throw new ApiError(
      suspension
        ? suspension.kind === 'permanent'
          ? 'Tu cuenta de prestador fue dada de baja.'
          : 'Tu cuenta de prestador está suspendida.'
        : criminalRecordExpired(actor)
          ? 'Venció tu certificado de antecedentes. Renovalo desde Cuenta > Ofrecer servicios.'
          : actor.approvedTrades?.length
            ? 'Activá al menos uno de tus oficios para empezar a trabajar.'
            : 'Para trabajar, tu solicitud tiene que estar aprobada.',
      'forbidden',
    );
  }
  const updated = db.write((s) => {
    s.users[actor.id].mode = mode;
    return s.users[actor.id];
  });
  events.emit('profileUpdated', { user: updated });
  return toCurrentUser(updated);
}

export function updateLocation(token: string | null, point: GeoPoint) {
  const actor = requireActor(token);
  if (!isValidPoint(point)) throw new ApiError('Ubicación inválida.', 'invalid');
  db.write((s) => {
    s.users[actor.id].location = { latitude: point.latitude, longitude: point.longitude };
  });
}
