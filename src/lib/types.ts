import type { ServiceCategoryId } from '@/constants/services';

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export type AuthMethod = 'password' | 'google' | 'demo';

/** Una cuenta puede pedir y ofrecer servicios, pero usa la app en un modo por vez. */
export type AppMode = 'client' | 'provider';

/** Registro completo del usuario. Nunca sale de la capa de backend. */
export type UserRecord = {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  passwordSalt: string;
  authMethod: AuthMethod;
  /** Todo usuario puede pedir servicios; si es prestador además puede ofrecerlos. */
  isProvider: boolean;
  trades: ServiceCategoryId[];
  location: GeoPoint | null;
  /** Modo activo. Puede faltar en cuentas creadas antes de existir el interruptor. */
  mode?: AppMode;
  /** Prestador ocupado: tras una oferta aceptada con llegada en menos de 1 h, no recibe pedidos hasta esta hora. */
  busyUntil?: number | null;
  createdAt: number;
};

/** Lo que la app conoce del usuario logueado (sin credenciales). */
export type CurrentUser = Omit<UserRecord, 'passwordHash' | 'passwordSalt' | 'mode' | 'busyUntil'> & {
  mode: AppMode;
  busyUntil: number | null;
};

/** Lo que otros usuarios pueden ver de alguien. */
export type PublicProfile = {
  id: string;
  name: string;
  isProvider: boolean;
  trades: ServiceCategoryId[];
  jobsDone: number;
};

export type RequestStatus = 'open' | 'assigned' | 'completed' | 'cancelled';

export type ServiceRequest = {
  id: string;
  clientId: string;
  category: ServiceCategoryId;
  subtype: string | null;
  description: string;
  location: GeoPoint;
  /** Referencia escrita por el cliente (piso, timbre, entre calles). */
  addressNote: string;
  status: RequestStatus;
  acceptedOfferId: string | null;
  providerId: string | null;
  createdAt: number;
  updatedAt: number;
};

export type OfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

export type Offer = {
  id: string;
  requestId: string;
  providerId: string;
  /** Precio en pesos, pago en efectivo */
  price: number;
  /** Hora estimada de llegada (epoch ms) */
  arrivalAt: number;
  note: string;
  providerLocation: GeoPoint | null;
  status: OfferStatus;
  createdAt: number;
};

export type Message = {
  id: string;
  requestId: string;
  /** null = mensaje del sistema */
  senderId: string | null;
  text: string;
  createdAt: number;
};

export type NotificationKind = 'new_request' | 'new_offer' | 'offer_accepted' | 'new_message' | 'provider_arrived';

export type TrackPoint = GeoPoint & { t: number };

/**
 * Ubicación en vivo del prestador para un trabajo en curso.
 * Existe solo mientras el pedido está asignado; se borra al terminar.
 */
export type LiveTrackingRecord = {
  requestId: string;
  providerId: string;
  location: GeoPoint;
  /** Rumbo en grados (0 = norte), para orientar el ícono */
  heading: number | null;
  updatedAt: number;
  /** Recorrido reciente (últimos puntos) */
  trail: TrackPoint[];
  arrivedAt: number | null;
};

/** Notificación in-app. Simula la notificación push del producto final. */
export type AppNotification = {
  id: string;
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  requestId: string;
  read: boolean;
  createdAt: number;
};

/** Vista de un pedido para un prestador que todavía no fue elegido: sin ubicación exacta. */
export type JobPreview = {
  id: string;
  category: ServiceCategoryId;
  subtype: string | null;
  description: string;
  status: RequestStatus;
  createdAt: number;
  client: PublicProfile;
  /** Zona aproximada (grilla de ~1 km), nunca la dirección exacta */
  approxLocation: GeoPoint;
  distanceKm: number | null;
  myOffer: Offer | null;
  offersCount: number;
  /** true si el pedido fue asignado a este prestador */
  assignedToMe: boolean;
};
