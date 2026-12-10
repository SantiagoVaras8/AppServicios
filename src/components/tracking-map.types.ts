import type { GeoPoint } from '@/lib/types';

export type TrackingMapProps = {
  client: GeoPoint;
  /** Última ubicación conocida del prestador */
  provider: GeoPoint | null;
  /** Rumbo del prestador (0 = norte) si está en camino */
  heading: number | null;
  /** Recorrido reciente del prestador */
  trail: GeoPoint[];
  /** true si la ubicación del prestador llega en vivo */
  live: boolean;
  clientLabel: string;
  providerLabel: string;
  /** Espacio ocupado por el panel inferior, para que los pines no queden tapados */
  bottomInset: number;
};
