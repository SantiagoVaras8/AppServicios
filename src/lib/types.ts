import type { ServiceCategoryId } from '@/constants/services';

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

/** staff: cuentas internas (revisores). En la demo se crean solo en desarrollo. */
export type AuthMethod = 'password' | 'google' | 'demo' | 'staff';

/** reviewer: persona del equipo que revisa y da de alta a los prestadores. No usa el marketplace. */
export type UserRole = 'user' | 'reviewer';

/** Una cuenta puede pedir y ofrecer servicios, pero usa la app en un modo por vez. */
export type AppMode = 'client' | 'provider';

/**
 * Verificación de identidad. Las fotos del DNI se guardan aparte (ver backend/identity)
 * y nunca vuelven a la app: acá solo está el estado.
 * pending: enviado, falta la verificación biométrica (todavía no implementada).
 */
export type IdentityStatus = 'pending' | 'verified' | 'rejected';

export type IdentityInfo = {
  status: IdentityStatus;
  submittedAt: number;
};

/** Consentimiento expreso (Ley 25.326): qué versión de los textos aceptó y cuándo. */
export type ConsentRecord = {
  version: string;
  /** Términos y Política de privacidad */
  termsAt: number;
  /** Tratamiento de datos sensibles: foto del DNI y datos biométricos */
  sensitiveDataAt: number;
};

/**
 * Suspensión como prestador. temporary: con fecha de fin. permanent: baja definitiva
 * (pierde los oficios aprobados y no puede volver a pedir el alta).
 */
export type Suspension = {
  kind: 'temporary' | 'permanent';
  reason: string;
  at: number;
  until: number | null;
  byId: string;
};

/** Lo que ve el propio usuario de su suspensión (sin quién la decidió). */
export type SuspensionInfo = Omit<Suspension, 'byId'>;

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
  /** Oficios activos (los que elige recibir). Siempre dentro de approvedTrades. */
  trades: ServiceCategoryId[];
  /** Oficios que un revisor aprobó. Solo los cambia una revisión, nunca la propia cuenta. */
  approvedTrades?: ServiceCategoryId[];
  role?: UserRole;
  location: GeoPoint | null;
  /** Modo activo. Puede faltar en cuentas creadas antes de existir el interruptor. */
  mode?: AppMode;
  /** Prestador ocupado: tras una oferta aceptada con llegada en menos de 1 h, no recibe pedidos hasta esta hora. */
  busyUntil?: number | null;
  /** DNI enviado. Falta en cuentas creadas antes de pedirlo: no pueden usar la app hasta enviarlo. */
  identity?: IdentityInfo;
  /** Email confirmado con un código. Sin esto (y el teléfono) la cuenta no opera. */
  emailVerifiedAt?: number | null;
  /** Teléfono confirmado con un código por SMS. */
  phoneVerifiedAt?: number | null;
  consent?: ConsentRecord;
  suspension?: Suspension | null;
  /** Vencimiento del certificado de antecedentes: después no recibe pedidos hasta renovarlo. */
  criminalRecordValidUntil?: number | null;
  /** Último aviso de que el certificado está por vencer */
  criminalRecordWarnedAt?: number | null;
  /** Cuenta borrada por el usuario: los datos de perfil ya se anonimizaron. */
  deletedAt?: number | null;
  /** Cuándo se eliminaron definitivamente el DNI y las fotos (política de guarda). */
  documentsPurgedAt?: number | null;
  createdAt: number;
};

/** Lo que la app conoce del usuario logueado (sin credenciales). */
export type CurrentUser = Omit<
  UserRecord,
  | 'passwordHash'
  | 'passwordSalt'
  | 'mode'
  | 'busyUntil'
  | 'identity'
  | 'approvedTrades'
  | 'role'
  | 'suspension'
  | 'criminalRecordWarnedAt'
  | 'documentsPurgedAt'
> & {
  /** Suspensión vigente como prestador (null si no hay) */
  suspension: SuspensionInfo | null;
  mode: AppMode;
  busyUntil: number | null;
  identity: IdentityInfo | null;
  approvedTrades: ServiceCategoryId[];
  role: UserRole;
};

/* ------------------------------------------------------------------ */
/* Solicitud para trabajar como prestador                              */
/* ------------------------------------------------------------------ */

/** withdrawn: el trabajador borró su cuenta antes de la decisión. */
export type ApplicationStatus = 'pending' | 'changes_requested' | 'approved' | 'rejected' | 'withdrawn';

export type ApplicationPhotoKind =
  | 'workplace'
  | 'tools'
  | 'selfieAtWork'
  | 'training'
  | 'criminalRecord'
  | 'vehicle'
  | 'pastWork';

/** Lo que completa el trabajador (sin las fotos, que van aparte). */
export type ApplicationFields = {
  trades: ServiceCategoryId[];
  yearsExperience: number;
  about: string;
  businessName: string;
  workAddress: string;
  workCity: string;
  workPhone: string;
  cuit: string;
  /** Matrícula (obligatoria para gas y electricidad) */
  license: string;
  /** Patente (obligatoria para grúa) */
  vehiclePlate: string;
};

export type ApplicationAction =
  | 'submitted'
  | 'resubmitted'
  | 'approved'
  | 'rejected'
  | 'changes_requested'
  /** Un revisor abrió el DNI y las fotos: queda registrado quién vio datos sensibles */
  | 'documents_viewed'
  | 'withdrawn'
  /** Se borraron las fotos por la política de guarda */
  | 'photos_purged';

/** Registro de auditoría: quién hizo qué y cuándo. Nunca se borra ni se edita. */
export type ApplicationEvent = {
  at: number;
  actorId: string;
  action: ApplicationAction;
  note: string;
  /** Ítems del checklist que el revisor marcó (solo en decisiones) */
  checklist?: string[];
};

export type ProviderApplication = ApplicationFields & {
  id: string;
  userId: string;
  status: ApplicationStatus;
  photoCounts: Record<ApplicationPhotoKind, number>;
  /** Cuándo aceptó que los pedidos pueden llegar las 24 h */
  accepted24hAt: number;
  /** Cuándo firmó la declaración jurada */
  declarationAt: number;
  submittedAt: number;
  decidedAt: number | null;
  /** Último mensaje del revisor (motivo del rechazo o qué corregir) */
  reviewNote: string | null;
  /** Consentimiento para tratar los documentos (antecedentes, CUIT, fotos) */
  consentAt?: number;
  /** Renovación del certificado de antecedentes de un prestador ya aprobado: id de la solicitud anterior */
  renewalOf?: string | null;
  /** Las fotos ya se borraron (política de guarda): quedan los datos de la decisión */
  photosPurgedAt?: number | null;
  history: ApplicationEvent[];
};

/** Email o SMS a enviar. En la demo queda en la bandeja de salida; en producción lo despacha el servidor. */
export type OutboxMessage = {
  id: string;
  channel: 'email' | 'sms';
  to: string;
  subject: string | null;
  body: string;
  userId: string | null;
  createdAt: number;
  /** Lleva un código de verificación: el panel lo muestra tapado */
  secret?: boolean;
};

/* ------------------------------------------------------------------ */
/* Verificación de email y teléfono                                    */
/* ------------------------------------------------------------------ */

export type ContactChannel = 'email' | 'phone';

/** Código pendiente. Solo se guarda el hash: el código en claro va únicamente en el email o SMS. */
export type VerificationRecord = {
  userId: string;
  channel: ContactChannel;
  /** verify: confirmar el dato actual. change: confirmar un teléfono nuevo antes de guardarlo. */
  purpose: 'verify' | 'change';
  /** Email o teléfono al que se mandó el código */
  target: string;
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  /** Envíos recientes (para limitar reenvíos) */
  sends: number[];
};

/* ------------------------------------------------------------------ */
/* Denuncias y moderación                                              */
/* ------------------------------------------------------------------ */

export type ReportReason = 'aggression' | 'theft' | 'harassment' | 'no_show' | 'bad_work' | 'overcharge' | 'other';

export type ReportResolution = 'dismissed' | 'action_taken';

export type Report = {
  id: string;
  reporterId: string;
  reportedId: string;
  requestId: string;
  reason: ReportReason;
  description: string;
  /** Agresión, robo o acoso: van primero en el panel y se avisa al equipo por email */
  serious: boolean;
  status: 'open' | 'resolved';
  createdAt: number;
  resolvedAt: number | null;
  resolvedById: string | null;
  resolution: ReportResolution | null;
  resolutionNote: string;
};

export type ModerationAction = 'suspended' | 'banned' | 'reinstated' | 'report_resolved';

/** Historial de moderación de una cuenta. Nunca se borra ni se edita. */
export type ModerationEvent = {
  id: string;
  userId: string;
  actorId: string;
  action: ModerationAction;
  reason: string;
  until: number | null;
  reportId: string | null;
  at: number;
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
  /** Viaje del prestador elegido. Puede faltar en pedidos creados antes de existir "Iniciar viaje". */
  trip?: TripState | null;
  createdAt: number;
  updatedAt: number;
};

/**
 * Viaje del prestador elegido hacia el cliente. Se crea al aceptar la oferta.
 * El horario de la oferta es el horario comprometido: si no sale a tiempo, se avisa a los dos.
 */
export type TripState = {
  /** Cuándo se aceptó la oferta (el chat muestra solo los mensajes desde acá). */
  assignedAt: number;
  /** Cuándo tocó "Iniciar viaje": recién ahí el cliente ve su ubicación en vivo. */
  startedAt: number | null;
  /** Aviso a ambos de que no llega al horario comprometido (se reinicia al reprogramar). */
  lateNoticeAt: number | null;
  /** Último recordatorio al prestador para que reprograme. */
  remindedAt: number | null;
  /** Aviso al cliente de que pasó el horario y puede buscar a otro prestador. */
  overdueNoticeAt: number | null;
  /** Veces que el prestador reprogramó la llegada, y la última. */
  reschedules: number;
  rescheduledAt: number | null;
  /** Llegó a lo del cliente (GPS o "Llegué"). Desde acá cuentan los 15 min para poder terminar. */
  arrivedAt?: number | null;
  /** Cómo se registró la llegada: por GPS en la puerta, o a mano ("Llegué") sin GPS que lo confirme. */
  arrivalMethod?: 'gps' | 'manual';
  /** Aviso al cliente de que inició el viaje y a los 45 min del horario todavía no llegó. */
  noShowNoticeAt?: number | null;
  /** Recordatorio al prestador de marcar el trabajo como terminado. */
  finishRemindedAt?: number | null;
  /** Se cerró el trabajo (con el código del cliente o solo, a las 4 h de llegar). */
  completedAt?: number | null;
  completionMethod?: CompletionMethod;
};

/** code: el prestador ingresó el código del cliente. auto: se cerró solo a las 4 h de la llegada. */
export type CompletionMethod = 'code' | 'auto';

/** released: el cliente canceló con este prestador (no salió a tiempo o no le sirvió el nuevo horario). */
/** expired: le aceptaron otro trabajo y ya no le dan los tiempos para llegar a este horario. */
export type OfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'released' | 'expired';

export type Offer = {
  id: string;
  requestId: string;
  providerId: string;
  /** Precio en pesos, pago en efectivo */
  price: number;
  /** Hora a la que se compromete a llegar (epoch ms). Si reprograma, se actualiza. */
  arrivalAt: number;
  note: string;
  providerLocation: GeoPoint | null;
  status: OfferStatus;
  createdAt: number;
  /** Última vez que el prestador la modificó (para limitar cambios seguidos) */
  updatedAt?: number;
};

export type Message = {
  id: string;
  requestId: string;
  /** null = mensaje del sistema */
  senderId: string | null;
  text: string;
  createdAt: number;
};

export type NotificationKind =
  | 'new_request'
  | 'new_offer'
  | 'offer_accepted'
  | 'new_message'
  | 'provider_arrived'
  /** Al cliente: el prestador inició el viaje */
  | 'trip_started'
  /** Al cliente: el prestador no llega a horario (se reprograma) o ya pasó el horario */
  | 'arrival_late'
  /** Al cliente: el prestador eligió un nuevo horario */
  | 'arrival_rescheduled'
  /** Al prestador: no sale a tiempo, tiene que reprogramar */
  | 'reschedule_needed'
  /** Al prestador: el cliente canceló con él */
  | 'job_released'
  /** Al trabajador: resultado de su solicitud (requestId = id de la solicitud) */
  | 'application_approved'
  | 'application_changes'
  | 'application_rejected'
  /** Al prestador: suspensión, baja o fin de la suspensión (requestId vacío) */
  | 'provider_suspended'
  | 'provider_reinstated'
  /** Al prestador: el certificado de antecedentes vence pronto o venció */
  | 'criminal_record_expiring'
  /** Al cliente: el prestador asignado ya no puede hacer el trabajo; el pedido vuelve a recibir ofertas */
  | 'provider_unavailable'
  /** Al cliente (y al prestador si se cerró solo): el trabajo se cerró */
  | 'job_completed'
  /** Al prestador: su trabajo se cerró solo a las 4 h de llegar, sin el código */
  | 'job_auto_closed'
  /** Al cliente: ingresaron mal su código de cierre varias veces */
  | 'completion_code_failed'
  /** Al prestador: ya puede marcar el trabajo como terminado y todavía no lo hizo */
  | 'finish_reminder';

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
