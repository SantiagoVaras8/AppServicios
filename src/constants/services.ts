import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export type ServiceCategoryId =
  | 'cerrajeria'
  | 'electricista'
  | 'gasista'
  | 'plomero'
  | 'grua'
  | 'cloacal';

export type ServiceSubtype = {
  id: string;
  label: string;
  icon: IconName;
};

export type ServiceCategory = {
  id: ServiceCategoryId;
  /** Nombre del servicio, para el que lo pide */
  name: string;
  /** Nombre del oficio, para el que lo ofrece */
  trade: string;
  description: string;
  icon: IconName;
  color: string;
  subtypes?: ServiceSubtype[];
  /** Rango de precio orientativo (ARS) usado por la demo */
  priceRange: [number, number];
};

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'cerrajeria',
    name: 'Cerrajería',
    trade: 'Cerrajero/a',
    description: 'Aperturas, cambio de cerraduras y copias',
    icon: 'key-variant',
    color: '#A36A12',
    subtypes: [
      { id: 'vivienda', label: 'Vivienda', icon: 'home-lock' },
      { id: 'automotor', label: 'Automotor', icon: 'car-key' },
    ],
    priceRange: [25000, 60000],
  },
  {
    id: 'electricista',
    name: 'Electricidad',
    trade: 'Electricista',
    description: 'Cortes, tableros, enchufes e instalaciones',
    icon: 'lightning-bolt',
    color: '#B58500',
    priceRange: [20000, 70000],
  },
  {
    id: 'gasista',
    name: 'Gas',
    trade: 'Gasista',
    description: 'Pérdidas, artefactos y conexiones de gas',
    icon: 'fire',
    color: '#2C66A8',
    priceRange: [30000, 90000],
  },
  {
    id: 'plomero',
    name: 'Plomería',
    trade: 'Plomero/a',
    description: 'Pérdidas de agua, canillas, termotanques',
    icon: 'pipe-wrench',
    color: '#167F8C',
    priceRange: [20000, 60000],
  },
  {
    id: 'grua',
    name: 'Grúa',
    trade: 'Servicio de grúa',
    description: 'Auxilio y traslado de vehículos',
    icon: 'tow-truck',
    color: '#C24A14',
    priceRange: [60000, 180000],
  },
  {
    id: 'cloacal',
    name: 'Cloacas',
    trade: 'Destapaciones',
    description: 'Destapaciones de cloacas y cámaras',
    icon: 'pipe-leak',
    color: '#5F6E2F',
    priceRange: [35000, 100000],
  },
];

const BY_ID = new Map(SERVICE_CATEGORIES.map((c) => [c.id, c]));

export function getCategory(id: ServiceCategoryId): ServiceCategory {
  const category = BY_ID.get(id);
  if (!category) throw new Error(`Categoría desconocida: ${id}`);
  return category;
}

export function isCategoryId(value: unknown): value is ServiceCategoryId {
  return typeof value === 'string' && BY_ID.has(value as ServiceCategoryId);
}

export function getSubtype(categoryId: ServiceCategoryId, subtypeId?: string | null) {
  if (!subtypeId) return undefined;
  return getCategory(categoryId).subtypes?.find((s) => s.id === subtypeId);
}

export function serviceLabel(categoryId: ServiceCategoryId, subtypeId?: string | null) {
  const category = getCategory(categoryId);
  const subtype = getSubtype(categoryId, subtypeId);
  return subtype ? `${category.name} (${subtype.label.toLowerCase()})` : category.name;
}
