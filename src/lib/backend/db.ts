import AsyncStorage from '@react-native-async-storage/async-storage';

import type {
  AppNotification,
  LiveTrackingRecord,
  Message,
  Offer,
  ServiceRequest,
  UserRecord,
} from '@/lib/types';

/**
 * Base de datos local de la demo (persistida en AsyncStorage).
 *
 * Simula el backend real: toda la app pasa por las funciones de `lib/backend`,
 * que validan permisos como lo haría el servidor. Para pasar a un backend real
 * (Supabase, Firebase, API propia) se reemplazan esas funciones; las pantallas no cambian.
 */

const STORAGE_KEY = 'oys.db.v1';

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

function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch((e) =>
      console.warn('[db] No se pudo guardar', e),
    );
  }, 200);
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

  getVersion() {
    return version;
  },

  async reset() {
    state = emptyState();
    await AsyncStorage.removeItem(STORAGE_KEY);
    notify();
  },
};
