import * as Crypto from 'expo-crypto';

/**
 * Utilidades criptográficas de la demo local.
 *
 * IMPORTANTE: en producción el hash de contraseñas lo hace el servidor de auth
 * (p. ej. Supabase Auth con bcrypt). Esto existe para que la demo local
 * nunca guarde contraseñas en texto plano.
 */

const HASH_ROUNDS = 1000;

export function randomId() {
  return Crypto.randomUUID();
}

function toHex(bytes: Uint8Array) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

export function randomToken(byteCount = 32) {
  return toHex(Crypto.getRandomBytes(byteCount));
}

export function sha256(value: string) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value);
}

/** Hash con sal y estiramiento por iteraciones. */
export async function hashPassword(password: string, salt: string) {
  let hash = await sha256(`${salt}:${password}`);
  for (let i = 0; i < HASH_ROUNDS; i++) {
    hash = await sha256(`${hash}:${salt}`);
  }
  return hash;
}

/** Comparación en tiempo constante para strings de igual largo. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
