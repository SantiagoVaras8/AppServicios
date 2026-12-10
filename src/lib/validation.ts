/**
 * Validaciones compartidas por la UI y el backend.
 * El backend vuelve a validar todo: la UI solo valida para dar feedback rápido.
 */

export const LIMITS = {
  nameMax: 60,
  emailMax: 254,
  passwordMin: 8,
  passwordMax: 128,
  descriptionMin: 10,
  descriptionMax: 500,
  addressNoteMax: 120,
  offerNoteMax: 200,
  messageMax: 1000,
  priceMin: 1000,
  priceMax: 10_000_000,
  /** Hasta cuántos días adelante se puede ofrecer un horario */
  arrivalMaxDays: 7,
} as const;

const NAME_RE = /^[\p{L}][\p{L}\s'.-]*$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function validateName(name: string): string | null {
  const value = name.trim();
  if (value.length < 2) return 'Ingresá tu nombre (mínimo 2 letras).';
  if (value.length > LIMITS.nameMax) return `Máximo ${LIMITS.nameMax} caracteres.`;
  if (!NAME_RE.test(value)) return 'Usá solo letras, espacios, puntos o guiones.';
  return null;
}

export function validateEmail(email: string): string | null {
  const value = normalizeEmail(email);
  if (!value) return 'Ingresá tu email.';
  if (value.length > LIMITS.emailMax || !EMAIL_RE.test(value)) return 'Revisá el formato del email.';
  return null;
}

export function validatePhone(phone: string): string | null {
  const value = phone.trim();
  if (!value) return 'Ingresá tu teléfono.';
  if (!/^[+\d\s()-]+$/.test(value)) return 'Usá solo números, espacios, + o guiones.';
  const digits = value.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return 'Ingresá un teléfono con código de área.';
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < LIMITS.passwordMin) return `Mínimo ${LIMITS.passwordMin} caracteres.`;
  if (password.length > LIMITS.passwordMax) return `Máximo ${LIMITS.passwordMax} caracteres.`;
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Combiná letras y números.';
  return null;
}

export function validateDescription(text: string): string | null {
  const value = text.trim();
  if (value.length < LIMITS.descriptionMin)
    return `Contá un poco más del problema (mínimo ${LIMITS.descriptionMin} caracteres).`;
  if (value.length > LIMITS.descriptionMax) return `Máximo ${LIMITS.descriptionMax} caracteres.`;
  return null;
}

export function validateAddressNote(text: string): string | null {
  if (text.trim().length > LIMITS.addressNoteMax) return `Máximo ${LIMITS.addressNoteMax} caracteres.`;
  return null;
}

export function validatePrice(price: number): string | null {
  if (!Number.isInteger(price)) return 'Ingresá un precio en pesos, sin centavos.';
  if (price < LIMITS.priceMin) return `El precio mínimo es $${LIMITS.priceMin}.`;
  if (price > LIMITS.priceMax) return 'El precio es demasiado alto.';
  return null;
}

export function validateArrival(arrivalAt: number, now = Date.now()): string | null {
  if (!Number.isFinite(arrivalAt)) return 'Elegí un horario.';
  if (arrivalAt < now - 60_000) return 'El horario ya pasó.';
  if (arrivalAt > now + LIMITS.arrivalMaxDays * 86_400_000) return 'Elegí un horario dentro de la semana.';
  return null;
}

export function validateMessage(text: string): string | null {
  const value = text.trim();
  if (!value) return 'Escribí un mensaje.';
  if (value.length > LIMITS.messageMax) return `Máximo ${LIMITS.messageMax} caracteres.`;
  return null;
}

/** Quita caracteres de control (salvo saltos de línea) de texto libre. */
export function cleanText(text: string) {
  return text.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
}
