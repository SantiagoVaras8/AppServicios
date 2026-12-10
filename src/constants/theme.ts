/**
 * Tokens de diseño de Oficios y Servicios.
 *
 * Dirección visual: cartelería de oficios. Un azul "overol" para la estructura,
 * un naranja de señalización reservado para la acción principal y lo urgente,
 * y un gris azulado frío como papel de fondo.
 */

export const Palette = {
  /** Texto principal */
  ink: '#13202F',
  /** Azul overol: estructura, navegación, botones secundarios */
  overol: '#1B3A5C',
  overolSoft: '#DCE5EF',
  /** Naranja señal: acción principal y lo que está "en vivo" */
  senal: '#F2651C',
  senalSoft: '#FDE6D8',
  /** Fondo general */
  paper: '#ECEFF3',
  surface: '#FFFFFF',
  line: '#D3DAE3',
  muted: '#566375',
  ok: '#1C7C54',
  okSoft: '#DDF1E7',
  danger: '#B83228',
  dangerSoft: '#F8E0DE',
} as const;

export const Fonts = {
  display: 'BarlowCondensed_700Bold',
  displaySemi: 'BarlowCondensed_600SemiBold',
  regular: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  semibold: 'Barlow_600SemiBold',
  bold: 'Barlow_700Bold',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Radios distintos según jerarquía: tarjetas de oficio > tarjetas > campos > chips */
export const Radius = {
  tile: 18,
  card: 12,
  field: 10,
  pill: 999,
} as const;

export const MaxContentWidth = 560;
