import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

import type { CompletionCodeRecord } from './completion';
import type {
  AppNotification,
  LiveTrackingRecord,
  Message,
  ModerationEvent,
  Offer,
  OutboxMessage,
  ProviderApplication,
  Report,
  ServiceRequest,
  UserRecord,
  VerificationRecord,
} from '@/lib/types';

/**
 * Base de datos local de la demo (persistida en AsyncStorage).
 *
 * Simula el backend real: toda la app pasa por las funciones de `lib/backend`,
 * que validan permisos como lo haría el servidor. Para pasar a un backend real
 * (Supabase, Firebase, API propia) se reemplazan esas funciones; las pantallas no cambian.
 */

const STORAGE_KEY = 'oys.db.v1';
/** Las fotos del DNI van en claves aparte (una por usuario) para no inflar la base principal. */
export const IDENTITY_KEY_PREFIX = 'oys.identity.';
/** Fotos de las solicitudes para trabajar: una clave por foto (oys.application.<id>.<tipo>.<n>). */
export const APPLICATION_KEY_PREFIX = 'oys.application.';

export type SessionRecord = { userId: string; expiresAt: number };
export type LoginAttempt = { failures: number; lockedUntil: number };

export type DBState = {
  users: Record<string, UserRecord>;
  /** Clave = SHA-256 del token: el token en claro solo lo tiene el dispositivo. */
  sessions: Record<string, SessionRecord>;
  requests: Record<string, ServiceRequest>;
  offers: Record<string, Offer>;
  messages: Record<string, Message>;
  notifications: Record<string, AppNotification>;
  loginAttempts: Record<string, LoginAttempt>;
  /** Ubicación en vivo por pedido en curso (clave = id del pedido) */
  tracking: Record<string, LiveTrackingRecord>;
  /** Solicitudes para trabajar como prestador */
  applications: Record<string, ProviderApplication>;
  /** Emails y SMS "enviados" (en producción los despacha el servidor) */
  outbox: Record<string, OutboxMessage>;
  /** Códigos de verificación pendientes (clave = `${userId}:${canal}`) */
  verifications: Record<string, VerificationRecord>;
  /** Denuncias de clientes contra prestadores */
  reports: Record<string, Report>;
  /** Historial de suspensiones y bajas */
  moderation: Record<string, ModerationEvent>;
  /** Código de 4 números para cerrar cada trabajo en curso (clave = id del pedido). Solo lo ve el cliente. */
  completionCodes: Record<string, CompletionCodeRecord>;
};

function emptyState(): DBState {
  return {
    users: {},
    sessions: {},
    requests: {},
    offers: {},
    messages: {},
    notifications: {},
    loginAttempts: {},
    tracking: {},
    applications: {},
    outbox: {},
    verifications: {},
    reports: {},
    moderation: {},
    completionCodes: {},
  };
}

let state: DBState = emptyState();
let version = 0;
let loadPromise: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parse(raw: string | null): DBState {
  if (!raw) return emptyState();
  try {
    const data = JSON.parse(raw);
    const base = emptyState();
    if (!isRecord(data)) return base;
    for (const key of Object.keys(base) as (keyof DBState)[]) {
      if (isRecord(data[key])) (base as Record<string, unknown>)[key] = data[key];
    }
    return base;
  } catch {
    return emptyState();
  }
}

function notify() {
  version++;
  listeners.forEach((l) => l());
}

function persistNow() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch((e) =>
    console.warn('[db] No se pudo guardar', e),
  );
}

/** Agrupa escrituras seguidas (p. ej. el GPS en vivo) en un solo guardado. */
function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(persistNow, 200);
}

/**
 * Si la app se va a segundo plano o se cierra la pestaña con un guardado pendiente,
 * se guarda ya: si no, el último cambio (una aprobación, un pedido) se perdería.
 */
let flushHooksInstalled = false;
function installFlushHooks() {
  if (flushHooksInstalled) return;
  flushHooksInstalled = true;
  const flushIfPending = () => {
    if (persistTimer) void persistNow();
  };
  AppState.addEventListener('change', (next) => {
    if (next !== 'active') flushIfPending();
  });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', flushIfPending);
    window.addEventListener('beforeunload', flushIfPending);
  }
}

/**
 * Lectura segura por id: solo propiedades propias. Evita que ids como
 * "__proto__" o "constructor" (que pueden venir de un deep link) resuelvan algo.
 */
export function getById<T>(table: Record<string, T>, id: unknown): T | undefined {
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(table, id)) return undefined;
  return table[id];
}

export const db = {
  load() {
    installFlushHooks();
    loadPromise ??= AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      state = parse(raw);
      notify();
    });
    return loadPromise;
  },

  read(): Readonly<DBState> {
    return state;
  },

  /** Única forma de escribir: aplica el cambio, notifica a la UI y persiste. */
  write<T>(fn: (draft: DBState) => T): T {
    const result = fn(state);
    notify();
    schedulePersist();
    return result;
  },

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /** Guarda ya. Para operaciones que no se pueden perder (registro, solicitudes, decisiones). */
  flush() {
    return persistNow();
  },

  getVersion() {
    return version;
  },

  async reset() {
    state = emptyState();
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove([STORAGE_KEY, ...keys.filter((k) => k.startsWith(IDENTITY_KEY_PREFIX) || k.startsWith(APPLICATION_KEY_PREFIX))]);
    notify();
  },
};
