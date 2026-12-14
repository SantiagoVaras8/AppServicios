import type { ReportReason } from '@/lib/types';

/** Motivos de denuncia. Los graves aparecen primero en el panel y se avisa al equipo por email. */
export const REPORT_REASONS: { id: ReportReason; label: string; serious: boolean }[] = [
  { id: 'aggression', label: 'Agresión o amenazas', serious: true },
  { id: 'theft', label: 'Robo o faltante', serious: true },
  { id: 'harassment', label: 'Acoso o trato inapropiado', serious: true },
  { id: 'no_show', label: 'No vino o abandonó el trabajo', serious: false },
  { id: 'overcharge', label: 'Cobró más de lo acordado', serious: false },
  { id: 'bad_work', label: 'Trabajo mal hecho o peligroso', serious: false },
  { id: 'other', label: 'Otro motivo', serious: false },
];

export function isReportReason(value: unknown): value is ReportReason {
  return REPORT_REASONS.some((r) => r.id === value);
}

export function reportReasonLabel(reason: ReportReason) {
  return REPORT_REASONS.find((r) => r.id === reason)?.label ?? reason;
}

export const MODERATION_LIMITS = {
  descriptionMin: 20,
  descriptionMax: 1000,
  reasonMin: 10,
  reasonMax: 600,
  /** Días posibles de una suspensión temporal */
  suspensionDays: [3, 7, 15, 30, 90] as const,
  /** Denuncias por cliente cada 24 h */
  reportsPerDay: 5,
};
