import AsyncStorage from '@react-native-async-storage/async-storage';

import { IDENTITY_KEY_PREFIX } from './db';
import { ApiError } from './errors';

/**
 * Fotos del DNI (frente y dorso) para la verificación de identidad.
 *
 * En la demo se guardan en el almacenamiento privado de la app, en una clave por usuario.
 * Ni la propia cuenta ni otros usuarios las pueden volver a leer: solo el panel de revisión,
 * con una cuenta de revisor. En producción se suben a un bucket privado del servidor y solo
 * las leen el equipo de revisión y el servicio de verificación biométrica.
 */

export type IdentityDocumentsInput = {
  /** JPEG en Base64, sin el prefijo `data:` */
  idFront: string;
  idBack: string;
};

/** Una foto real de un DNI comprimida a ~1280 px pesa bastante más que esto. */
const MIN_BASE64_LENGTH = 20_000;
/** ~1,5 MB de JPEG. Las fotos ya llegan reducidas desde la app. */
const MAX_BASE64_LENGTH = 2_000_000;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
/** Todo JPEG empieza con los bytes FF D8 FF, que en Base64 son "/9j/". */
const JPEG_BASE64_PREFIX = '/9j/';

/** Valida una foto JPEG en Base64 (formato, tamaño mínimo y máximo). Devuelve el error o null. */
export function checkJpegBase64(value: unknown, missing: string): string | null {
  if (typeof value !== 'string' || !value) return missing;
  if (value.length > MAX_BASE64_LENGTH) return 'La foto es demasiado pesada. Sacala de nuevo.';
  if (!value.startsWith(JPEG_BASE64_PREFIX) || !BASE64_RE.test(value)) {
    return 'El archivo no es una foto válida. Sacala de nuevo.';
  }
  if (value.length < MIN_BASE64_LENGTH) return 'La foto no tiene suficiente calidad. Sacala de nuevo.';
  return null;
}

/** Devuelve los errores por campo (vacío si las dos fotos son válidas). */
export function validateIdentityDocuments(input: Partial<IdentityDocumentsInput>): Record<string, string> {
  const fields: Record<string, string> = {};
  const front = checkJpegBase64(input.idFront, 'Falta la foto del frente del DNI.');
  const back = checkJpegBase64(input.idBack, 'Falta la foto del dorso del DNI.');
  if (front) fields.idFront = front;
  if (back) fields.idBack = back;
  if (!front && !back && input.idFront === input.idBack) {
    fields.idBack = 'Es la misma foto que el frente. Sacale una foto al dorso del DNI.';
  }
  return fields;
}

/** Guarda las fotos. Se llama solo después de validarlas. */
export async function storeIdentityDocuments(userId: string, input: IdentityDocumentsInput, submittedAt: number) {
  try {
    await AsyncStorage.setItem(
      IDENTITY_KEY_PREFIX + userId,
      JSON.stringify({ front: input.idFront, back: input.idBack, submittedAt }),
    );
  } catch {
    throw new ApiError('No pudimos guardar las fotos del DNI. Liberá espacio en el teléfono y probá de nuevo.', 'invalid');
  }
}

/** Solo para el panel de revisión (el backend ya comprobó que quien pide es revisor). */
export async function readIdentityDocuments(userId: string): Promise<{ front: string; back: string } | null> {
  try {
    const raw = await AsyncStorage.getItem(IDENTITY_KEY_PREFIX + userId);
    const data = raw ? JSON.parse(raw) : null;
    return data && typeof data.front === 'string' && typeof data.back === 'string'
      ? { front: data.front, back: data.back }
      : null;
  } catch {
    return null;
  }
}

/** Para deshacer un registro que falló después de guardar las fotos. */
export async function removeIdentityDocuments(userId: string) {
  await AsyncStorage.removeItem(IDENTITY_KEY_PREFIX + userId).catch(() => undefined);
}
