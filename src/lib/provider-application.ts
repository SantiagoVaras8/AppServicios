import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import { isCategoryId, type ServiceCategoryId } from '@/constants/services';
import { DAY_MS, RETENTION } from '@/lib/legal';
import type { ApplicationFields, ApplicationPhotoKind } from '@/lib/types';
import { cleanText, validatePhone } from '@/lib/validation';

/**
 * Reglas de la solicitud para trabajar. Las usan la app (para avisar rápido) y el
 * backend (que vuelve a validar todo: la app nunca es la última palabra).
 */

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const APPLICATION_LIMITS = {
  aboutMin: 30,
  aboutMax: 600,
  businessNameMax: 60,
  addressMin: 6,
  addressMax: 120,
  cityMax: 60,
  licenseMax: 30,
  yearsMax: 60,
  reviewNoteMin: 10,
  reviewNoteMax: 600,
} as const;

/** Oficios que exigen matrícula habilitante. */
export const LICENSED_TRADES: ServiceCategoryId[] = ['gasista', 'electricista'];

export function needsLicense(trades: ServiceCategoryId[]) {
  return trades.some((t) => LICENSED_TRADES.includes(t));
}

export function needsVehicle(trades: ServiceCategoryId[]) {
  return trades.includes('grua');
}

export type PhotoRequirement = { min: number; max: number; title: string; hint: string; icon: IconName };

/** Cuántas fotos de cada tipo se piden, según los oficios elegidos. */
export function photoRequirements(trades: ServiceCategoryId[]): Record<ApplicationPhotoKind, PhotoRequirement> {
  return {
    workplace: {
      min: 2,
      max: 4,
      title: 'Tu local o taller',
      hint: 'La fachada con el número de la calle a la vista y el interior.',
      icon: 'storefront-outline',
    },
    tools: {
      min: 2,
      max: 4,
      title: 'Tus herramientas',
      hint: 'Las herramientas y equipos que usás para tus oficios.',
      icon: 'toolbox-outline',
    },
    selfieAtWork: {
      min: 0,
      max: 1,
      title: 'Vos en tu lugar de trabajo (opcional)',
      hint: 'Una foto tuya en el local sosteniendo tu DNI. Acelera la revisión.',
      icon: 'account-box-outline',
    },
    training: {
      min: 1,
      max: 3,
      title: needsLicense(trades) ? 'Matrícula y capacitación' : 'Capacitación',
      hint: needsLicense(trades)
        ? 'Tu carnet o credencial de matrícula, y certificados de cursos o títulos.'
        : 'Certificados de cursos, títulos o constancias que muestren que sabés hacer el trabajo.',
      icon: 'certificate-outline',
    },
    criminalRecord: {
      min: 1,
      max: 2,
      title: 'Certificado de antecedentes penales',
      hint: 'Del Registro Nacional de Reincidencia, con menos de 90 días. Que se vea el código de verificación.',
      icon: 'file-document-check-outline',
    },
    vehicle: needsVehicle(trades)
      ? {
          min: 2,
          max: 3,
          title: 'Tu grúa y sus papeles',
          hint: 'El vehículo con la patente a la vista, la cédula y el seguro vigente.',
          icon: 'tow-truck',
        }
      : { min: 0, max: 0, title: 'Vehículo', hint: '', icon: 'tow-truck' },
    pastWork: {
      min: 0,
      max: 4,
      title: 'Trabajos realizados (opcional)',
      hint: 'Fotos de trabajos que hiciste. No muestres caras ni direcciones de tus clientes.',
      icon: 'image-multiple-outline',
    },
  };
}

export const PHOTO_KINDS: ApplicationPhotoKind[] = [
  'workplace',
  'tools',
  'selfieAtWork',
  'training',
  'criminalRecord',
  'vehicle',
  'pastWork',
];

/* ------------------------------------------------------------------ */
/* Validaciones de datos                                              */
/* ------------------------------------------------------------------ */

const CUIT_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const CUIT_PREFIXES = ['20', '23', '24', '27', '30', '33', '34'];

/** CUIT/CUIL: 11 dígitos, prefijo válido y dígito verificador (módulo 11). */
export function validateCuit(value: string): string | null {
  const digits = value.replace(/[\s-]/g, '');
  if (!digits) return 'Ingresá tu CUIT.';
  if (!/^\d{11}$/.test(digits)) return 'El CUIT tiene 11 números.';
  if (!CUIT_PREFIXES.includes(digits.slice(0, 2))) return 'Revisá el CUIT: el comienzo no es válido.';
  const sum = CUIT_WEIGHTS.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
  const mod = 11 - (sum % 11);
  const check = mod === 11 ? 0 : mod === 10 ? 9 : mod;
  if (check !== Number(digits[10])) return 'Revisá el CUIT: el número no es válido.';
  return null;
}

export function normalizeCuit(value: string) {
  return value.replace(/[\s-]/g, '');
}

/** Patentes argentinas: AAA123 (vieja) o AA123BB (Mercosur). */
export function normalizePlate(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, '');
}

export function validatePlate(value: string): string | null {
  const plate = normalizePlate(value);
  if (!plate) return 'Ingresá la patente de la grúa.';
  if (!/^([A-Z]{3}\d{3}|[A-Z]{2}\d{3}[A-Z]{2})$/.test(plate)) return 'Revisá la patente (ej: AB123CD o ABC123).';
  return null;
}

/** Limpia los campos de texto libres de una solicitud (mismo resultado en app y backend). */
export function cleanApplicationFields(input: ApplicationFields): ApplicationFields {
  const trades = Array.isArray(input.trades) ? [...new Set(input.trades.filter(isCategoryId))] : [];
  return {
    trades,
    yearsExperience: Number(input.yearsExperience),
    about: cleanText(String(input.about ?? '')),
    businessName: cleanText(String(input.businessName ?? '')).replace(/\s+/g, ' '),
    workAddress: cleanText(String(input.workAddress ?? '')).replace(/\s+/g, ' '),
    workCity: cleanText(String(input.workCity ?? '')).replace(/\s+/g, ' '),
    workPhone: String(input.workPhone ?? '').trim(),
    cuit: normalizeCuit(String(input.cuit ?? '')),
    license: needsLicense(trades) ? cleanText(String(input.license ?? '')).toUpperCase() : '',
    vehiclePlate: needsVehicle(trades) ? normalizePlate(String(input.vehiclePlate ?? '')) : '',
  };
}

/** Errores por campo de los datos de la solicitud (ya limpios). */
export function validateApplicationFields(f: ApplicationFields): Partial<Record<keyof ApplicationFields, string>> {
  const e: Partial<Record<keyof ApplicationFields, string>> = {};
  const L = APPLICATION_LIMITS;
  if (!f.trades.length) e.trades = 'Elegí al menos un oficio.';
  if (!Number.isInteger(f.yearsExperience) || f.yearsExperience < 0 || f.yearsExperience > L.yearsMax) {
    e.yearsExperience = 'Ingresá los años de experiencia (un número).';
  }
  if (f.about.length < L.aboutMin) e.about = `Contá un poco más (mínimo ${L.aboutMin} caracteres).`;
  else if (f.about.length > L.aboutMax) e.about = `Máximo ${L.aboutMax} caracteres.`;
  if (f.businessName.length > L.businessNameMax) e.businessName = `Máximo ${L.businessNameMax} caracteres.`;
  if (f.workAddress.length < L.addressMin || !/\d/.test(f.workAddress)) {
    e.workAddress = 'Ingresá calle y número del local o taller.';
  } else if (f.workAddress.length > L.addressMax) e.workAddress = `Máximo ${L.addressMax} caracteres.`;
  if (f.workCity.length < 2) e.workCity = 'Ingresá la localidad.';
  else if (f.workCity.length > L.cityMax) e.workCity = `Máximo ${L.cityMax} caracteres.`;
  const phone = validatePhone(f.workPhone);
  if (phone) e.workPhone = phone;
  const cuit = validateCuit(f.cuit);
  if (cuit) e.cuit = cuit;
  if (needsLicense(f.trades)) {
    if (f.license.length < 3) e.license = 'La matrícula es obligatoria para gas y electricidad.';
    else if (f.license.length > L.licenseMax || !/^[A-Z0-9./-]+$/.test(f.license.replace(/\s/g, ''))) {
      e.license = 'Usá solo letras, números, puntos o guiones.';
    }
  }
  if (needsVehicle(f.trades)) {
    const plate = validatePlate(f.vehiclePlate);
    if (plate) e.vehiclePlate = plate;
  }
  return e;
}

/* ------------------------------------------------------------------ */
/* Checklist del revisor                                              */
/* ------------------------------------------------------------------ */

export type ChecklistItem = { id: string; label: string };

/** Todo lo que el revisor tiene que comprobar a mano antes de aprobar. Sin todos los ítems, no se puede aprobar. */
export function reviewChecklist(trades: ServiceCategoryId[]): ChecklistItem[] {
  return [
    { id: 'identity', label: 'El DNI es legible, no está alterado y coincide con el nombre de la cuenta.' },
    { id: 'phone', label: 'Llamé al teléfono (ya verificado por SMS) y atendió el solicitante.' },
    { id: 'address', label: 'La dirección existe y coincide con las fotos del local (mapa, Street View o visita).' },
    { id: 'cuit', label: 'El CUIT está activo y a nombre del solicitante (constancia en ARCA, ex AFIP).' },
    ...(needsLicense(trades)
      ? [{ id: 'license', label: 'La matrícula figura vigente en el registro oficial y es del solicitante.' }]
      : []),
    {
      id: 'criminal',
      label: 'El certificado de antecedentes es auténtico (código de verificación), tiene menos de 90 días y no registra causas.',
    },
    { id: 'photos', label: 'Las fotos son reales y propias: no están sacadas de internet (búsqueda inversa de imágenes).' },
    { id: 'skills', label: 'Las herramientas, la capacitación y la experiencia respaldan cada oficio pedido.' },
    ...(needsVehicle(trades)
      ? [{ id: 'vehicle', label: 'La grúa, la patente, la cédula, el seguro y la VTV están en regla.' }]
      : []),
  ];
}

/**
 * El prestador ya aprobado puede renovar su certificado de antecedentes desde
 * RETENTION.criminalRecordRenewWindowDays días antes del vencimiento (o una vez vencido).
 */
export function criminalRecordRenewalOpen(validUntil: number | null | undefined, now = Date.now()) {
  return typeof validUntil === 'number' && validUntil - now <= RETENTION.criminalRecordRenewWindowDays * DAY_MS;
}
