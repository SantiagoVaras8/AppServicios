import { isCategoryId, type ServiceCategoryId } from '@/constants/services';
import { hashPassword, randomId, randomToken, safeEqual, sha256 } from '@/lib/crypto';
import { isValidPoint } from '@/lib/geo';
import type { AppMode, CurrentUser, GeoPoint, PublicProfile, UserRecord } from '@/lib/types';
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

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const LOCK_MS = 60_000;

/** Token en claro -> clave de sesión (hash). Solo vive en memoria. */
const sessionKeyCache = new Map<string, string>();

/** Modo efectivo: solo se puede estar en modo prestador teniendo oficios activos. */
export function modeOf(user: UserRecord): AppMode {
  const canProvide = user.isProvider && user.trades.length > 0;
  return canProvide && (user.mode ?? 'provider') === 'provider' ? 'provider' : 'client';
}

/** Hasta cuándo el prestador no recibe pedidos nuevos (null si está libre). */
export function busyUntil(user: UserRecord, now = Date.now()) {
  return user.busyUntil && user.busyUntil > now ? user.busyUntil : null;
}

export function toCurrentUser(user: UserRecord): CurrentUser {
  const { passwordHash: _hash, passwordSalt: _salt, mode: _mode, busyUntil: _busy, ...rest } = user;
  return { ...rest, mode: modeOf(user), busyUntil: busyUntil(user) };
}

export function toPublicProfile(user: UserRecord): PublicProfile {
  const jobsDone = Object.values(db.read().requests).filter(
    (r) => r.providerId === user.id && r.status === 'completed',
  ).length;
  return {
    id: user.id,
    name: user.name,
    isProvider: user.isProvider,
    trades: user.trades,
    jobsDone,
  };
}

function cleanTrades(trades: unknown): ServiceCategoryId[] {
  if (!Array.isArray(trades)) return [];
  return [...new Set(trades.filter(isCategoryId))];
}

function findUserByEmail(email: string) {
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

export type RegisterInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
  isProvider: boolean;
  trades: ServiceCategoryId[];
  /** Obligatoria: sin acceso a la ubicación no se puede crear la cuenta. */
  location: GeoPoint;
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

  const trades = input.isProvider ? cleanTrades(input.trades) : [];
  if (input.isProvider && trades.length === 0) fields.trades = 'Elegí al menos un oficio.';
  if (!isValidPoint(input.location)) fields.location = 'Necesitamos tu ubicación para crear la cuenta.';

  if (Object.keys(fields).length) throw new ApiError('Revisá los datos marcados.', 'invalid', fields);

  const email = normalizeEmail(input.email);
  if (findUserByEmail(email)) {
    throw new ApiError('Ya existe una cuenta con ese email.', 'conflict', {
      email: 'Ya existe una cuenta con ese email. Iniciá sesión.',
    });
  }

  const salt = randomToken(16);
  const passwordHash = await hashPassword(input.password, salt);
  const user: UserRecord = {
    id: randomId(),
    name: input.name.trim().replace(/\s+/g, ' '),
    email,
    phone: input.phone.trim(),
    passwordHash,
    passwordSalt: salt,
    authMethod: 'password',
    isProvider: input.isProvider,
    trades,
    location: { latitude: input.location.latitude, longitude: input.location.longitude },
    mode: input.isProvider ? 'provider' : 'client',
    busyUntil: null,
    createdAt: Date.now(),
  };
  db.write((s) => {
    s.users[user.id] = user;
  });
  const token = await createSession(user.id);
  return { token, user: toCurrentUser(user) };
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
  });
  const token = await createSession(user.id);
  return { token, user: toCurrentUser(user) };
}

/** Valida un token guardado en el dispositivo y lo deja listo para usar. */
export async function restoreSession(token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) throw new ApiError('Sesión inválida.', 'unauthorized');
  const key = await sha256(token);
  const session = db.read().sessions[key];
  if (!session || session.expiresAt < Date.now() || !db.read().users[session.userId]) {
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
 * Equivalente a la verificación de token del servidor. Toda operación de la API la usa:
 * la identidad sale siempre de la sesión, nunca de un id que mande la pantalla.
 */
export function requireActor(token: string | null): UserRecord {
  const key = token ? sessionKeyCache.get(token) : undefined;
  const session = key ? db.read().sessions[key] : undefined;
  if (!session || session.expiresAt < Date.now()) {
    throw new ApiError('Tu sesión expiró. Iniciá sesión de nuevo.', 'unauthorized');
  }
  const user = db.read().users[session.userId];
  if (!user) throw new ApiError('Tu sesión expiró. Iniciá sesión de nuevo.', 'unauthorized');
  return user;
}

export function getCurrentUser(token: string | null): CurrentUser | null {
  try {
    return toCurrentUser(requireActor(token));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Perfil                                                              */
/* ------------------------------------------------------------------ */

export type ProfilePatch = {
  name?: string;
  phone?: string;
  isProvider?: boolean;
  trades?: ServiceCategoryId[];
};

export function updateProfile(token: string | null, patch: ProfilePatch) {
  const actor = requireActor(token);
  const fields: Record<string, string> = {};
  if (patch.name !== undefined) {
    const e = validateName(patch.name);
    if (e) fields.name = e;
  }
  if (patch.phone !== undefined) {
    const e = validatePhone(patch.phone);
    if (e) fields.phone = e;
  }
  const isProvider = patch.isProvider ?? actor.isProvider;
  const trades = patch.trades !== undefined ? cleanTrades(patch.trades) : actor.trades;
  if (isProvider && trades.length === 0) fields.trades = 'Elegí al menos un oficio.';
  if (Object.keys(fields).length) throw new ApiError('Revisá los datos marcados.', 'invalid', fields);

  const updated = db.write((s) => {
    const user = s.users[actor.id];
    if (patch.name !== undefined) user.name = patch.name.trim().replace(/\s+/g, ' ');
    if (patch.phone !== undefined) user.phone = patch.phone.trim();
    user.isProvider = isProvider;
    user.trades = trades;
    // Si deja de ofrecer servicios, vuelve a modo cliente.
    if (!isProvider) user.mode = 'client';
    return user;
  });
  events.emit('profileUpdated', { user: updated });
  return toCurrentUser(updated);
}

/** El "interruptor": pasa la app de modo cliente a modo prestador y viceversa. */
export function setMode(token: string | null, mode: AppMode) {
  const actor = requireActor(token);
  if (mode !== 'client' && mode !== 'provider') throw new ApiError('Modo inválido.', 'invalid');
  if (mode === 'provider' && (!actor.isProvider || actor.trades.length === 0)) {
    throw new ApiError('Para trabajar como prestador activá tus oficios en el perfil.', 'forbidden');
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
