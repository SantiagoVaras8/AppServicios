import { getCategory, isCategoryId, serviceLabel, type ServiceCategoryId } from '@/constants/services';
import { randomId } from '@/lib/crypto';
import { firstName, formatArrival, formatPrice, formatTime } from '@/lib/format';
import { approximate, distanceKm, formatDistance, isValidPoint } from '@/lib/geo';
import type {
  GeoPoint,
  JobPreview,
  Offer,
  PublicProfile,
  ServiceRequest,
  UserRecord,
} from '@/lib/types';
import {
  cleanText,
  LIMITS,
  validateAddressNote,
  validateArrival,
  validateDescription,
  validatePrice,
} from '@/lib/validation';

import { busyUntil, modeOf, providerTrades, requireMember as requireActor, toPublicProfile } from './auth';
import { db, getById } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { addSystemMessage } from './chat';
import { pushNotification } from './notifications';
import { closeJob, completionCodeFor, issueCompletionCode, verifyCompletionCode } from './completion';
import { conflictingPendingOffers, scheduleConflict, type ScheduleConflict } from './schedule';
import { arrivedAtOf, MIN_WORK_MS, newTrip, planFor, type TripPlan } from './trip-plan';

const MAX_OPEN_REQUESTS = 3;
/** Cada cambio de oferta le avisa al cliente: sin límite, un prestador podría llenarlo de notificaciones. */
const OFFER_UPDATE_COOLDOWN_MS = 30_000;

/** Mismo error para "no existe" y "no es tuyo": no se revela qué ids existen. */
const notFound = () => new ApiError('No encontramos ese pedido.', 'not_found');

function getRequestOrThrow(id: string) {
  const request = getById(db.read().requests, id);
  if (!request) throw notFound();
  return request;
}

function profileOf(userId: string): PublicProfile {
  const user = db.read().users[userId];
  if (!user) return { id: userId, name: 'Usuario', isProvider: false, trades: [], jobsDone: 0 };
  return toPublicProfile(user);
}

/* ------------------------------------------------------------------ */
/* Pedidos (lado cliente)                                              */
/* ------------------------------------------------------------------ */

export type CreateRequestInput = {
  category: ServiceCategoryId;
  subtype: string | null;
  description: string;
  addressNote: string;
  location: GeoPoint;
};

export function createRequestAs(
  actor: UserRecord,
  input: CreateRequestInput,
  options: { silent?: boolean } = {},
) {
  if (actor.authMethod !== 'demo' && modeOf(actor) !== 'client') {
    throw new ApiError('Dejá de trabajar para pedir un servicio.', 'forbidden');
  }
  if (!isCategoryId(input.category)) throw new ApiError('Elegí un servicio.', 'invalid');
  const category = getCategory(input.category);
  const fields: Record<string, string> = {};
  if (category.subtypes?.length) {
    if (!category.subtypes.some((s) => s.id === input.subtype)) fields.subtype = 'Elegí una opción.';
  }
  const descriptionError = validateDescription(input.description);
  if (descriptionError) fields.description = descriptionError;
  const addressError = validateAddressNote(input.addressNote);
  if (addressError) fields.addressNote = addressError;
  if (!isValidPoint(input.location)) fields.location = 'Necesitamos tu ubicación para buscar a alguien cerca.';
  if (Object.keys(fields).length) throw new ApiError('Revisá los datos marcados.', 'invalid', fields);

  const openCount = Object.values(db.read().requests).filter(
    (r) => r.clientId === actor.id && (r.status === 'open' || r.status === 'assigned'),
  ).length;
  if (actor.authMethod !== 'demo' && openCount >= MAX_OPEN_REQUESTS) {
    throw new ApiError(
      `Podés tener hasta ${MAX_OPEN_REQUESTS} pedidos activos. Finalizá o cancelá alguno.`,
      'conflict',
    );
  }

  const now = Date.now();
  const request: ServiceRequest = {
    id: randomId(),
    clientId: actor.id,
    category: category.id,
    subtype: category.subtypes?.length ? input.subtype : null,
    description: cleanText(input.description),
    addressNote: cleanText(input.addressNote),
    location: { latitude: input.location.latitude, longitude: input.location.longitude },
    status: 'open',
    acceptedOfferId: null,
    providerId: null,
    createdAt: now,
    updatedAt: now,
  };

  db.write((s) => {
    s.requests[request.id] = request;
  });

  if (!options.silent) notifyProviders(request);

  events.emit('requestCreated', { request });
  return request;
}

/** "Push" a los prestadores del rubro que están trabajando (modo prestador y no ocupados). */
export function notifyProviders(request: ServiceRequest, exclude: string[] = []) {
  const providers = Object.values(db.read().users).filter(
    (u) =>
      u.id !== request.clientId &&
      !exclude.includes(u.id) &&
      providerTrades(u).includes(request.category) &&
      modeOf(u) === 'provider' &&
      !busyUntil(u),
  );
  for (const provider of providers) {
    const distance = provider.location ? distanceKm(provider.location, request.location) : null;
    pushNotification(provider.id, {
      kind: 'new_request',
      title: `Nuevo pedido: ${serviceLabel(request.category, request.subtype)}`,
      body: distance !== null ? `A ${formatDistance(distance)} de tu zona. Mandá tu oferta.` : 'Mandá tu oferta.',
      requestId: request.id,
    });
  }
}

export function createRequest(token: string | null, input: CreateRequestInput) {
  return createRequestAs(requireActor(token), input);
}

export type MyRequestItem = ServiceRequest & { pendingOffers: number; provider: PublicProfile | null };

export function listMyRequests(token: string | null): MyRequestItem[] {
  const actor = requireActor(token);
  const { requests, offers } = db.read();
  const offerList = Object.values(offers);
  return Object.values(requests)
    .filter((r) => r.clientId === actor.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((r) => ({
      ...r,
      pendingOffers: offerList.filter((o) => o.requestId === r.id && o.status === 'pending').length,
      provider: r.providerId ? profileOf(r.providerId) : null,
    }));
}

/** La ubicación exacta del prestador no viaja al cliente: solo la distancia. */
export type OfferView = Omit<Offer, 'providerLocation'> & { provider: PublicProfile; distanceKm: number | null };

export type RequestDetail = {
  request: ServiceRequest;
  offers: OfferView[];
  acceptedOffer: OfferView | null;
  /** Horario comprometido, viaje y atrasos (solo con el trabajo asignado) */
  plan: TripPlan | null;
  /** Código de 4 números para cerrar el trabajo. Solo lo recibe el cliente, con el trabajo en curso. */
  completionCode: string | null;
};

export function getRequestDetail(token: string | null, requestId: string): RequestDetail {
  const actor = requireActor(token);
  const request = getRequestOrThrow(requestId);
  if (request.clientId !== actor.id) throw notFound();

  const offers = Object.values(db.read().offers)
    .filter((o) => o.requestId === request.id && o.status !== 'withdrawn')
    .sort((a, b) => a.createdAt - b.createdAt)
    .map<OfferView>(({ providerLocation, ...o }) => ({
      ...o,
      provider: profileOf(o.providerId),
      distanceKm: providerLocation ? distanceKm(providerLocation, request.location) : null,
    }));

  return {
    request,
    offers,
    acceptedOffer: offers.find((o) => o.id === request.acceptedOfferId) ?? null,
    plan: planFor(request),
    // Esta función ya exige que quien pide sea el cliente del pedido.
    completionCode: completionCodeFor(request),
  };
}

/** Lo que el cliente vio en pantalla al aceptar: si la oferta cambió desde entonces, no se acepta. */
export type AcceptTerms = { price: number; arrivalAt: number };

export function acceptOfferAs(actor: UserRecord, offerId: string, seen: AcceptTerms) {
  const offer = getById(db.read().offers, offerId);
  if (!offer) throw new ApiError('Esa oferta ya no está disponible.', 'not_found');
  const request = getRequestOrThrow(offer.requestId);
  if (request.clientId !== actor.id) throw notFound();
  if (request.status !== 'open') throw new ApiError('Este pedido ya tiene una oferta aceptada.', 'conflict');
  if (offer.status === 'expired') {
    throw new ApiError('Esta oferta caducó: el prestador tomó otro trabajo y ya no llega a ese horario. Elegí otra oferta.', 'conflict');
  }
  if (offer.status !== 'pending') throw new ApiError('Esa oferta ya no está disponible.', 'conflict');
  if (offer.price !== seen.price || offer.arrivalAt !== seen.arrivalAt) {
    throw new ApiError('El prestador cambió esta oferta. Revisá el nuevo precio y horario antes de aceptar.', 'conflict');
  }
  // Suspendido, dado de baja o con el certificado vencido después de ofertar: ya no se lo puede elegir.
  const provider = getById(db.read().users, offer.providerId);
  if (!provider || !providerTrades(provider).includes(request.category)) {
    throw new ApiError('Este prestador ya no está disponible. Elegí otra oferta.', 'conflict');
  }

  // Le aceptaron otro trabajo que se superpone con este horario: la oferta caducó.
  if (scheduleConflict(offer.providerId, { location: request.location, arrivalAt: offer.arrivalAt })) {
    db.write((s) => {
      s.offers[offer.id].status = 'expired';
    });
    throw new ApiError('Esta oferta caducó: el prestador tomó otro trabajo y ya no llega a ese horario. Elegí otra oferta.', 'conflict');
  }

  const now = Date.now();
  const updated = db.write((s) => {
    const r = s.requests[request.id];
    r.status = 'assigned';
    r.acceptedOfferId = offer.id;
    r.providerId = offer.providerId;
    r.trip = newTrip(now);
    r.updatedAt = now;
    for (const o of Object.values(s.offers)) {
      if (o.requestId === request.id) {
        if (o.id === offer.id) o.status = 'accepted';
        else if (o.status === 'pending') o.status = 'rejected';
      }
    }
    return { request: r, offer: s.offers[offer.id] };
  });
  // Código de cierre: lo ve solo el cliente y se lo da al prestador cuando termina.
  issueCompletionCode(request.id, offer.id, now);
  // Sus otras ofertas que se superponen con este trabajo caducan: el cliente ve "Caducó".
  const expired = expireConflictingOffers(offer.providerId);
  const pause = busyUntil(provider);

  addSystemMessage(
    request.id,
    `Oferta aceptada: ${formatPrice(offer.price)} en efectivo. Llegada ${formatArrival(offer.arrivalAt)}. ` +
      'Cuando el prestador inicie el viaje, el cliente lo va a ver en el mapa.',
  );
  pushNotification(offer.providerId, {
    kind: 'offer_accepted',
    title: '¡Aceptaron tu oferta!',
    body:
      `${actor.name} te espera ${formatArrival(offer.arrivalAt)}. Tocá "Iniciar viaje" al salir.` +
      (expired > 0
        ? ` ${expired === 1 ? 'Caducó 1 oferta tuya que se superponía' : `Caducaron ${expired} ofertas tuyas que se superponían`} con este horario.`
        : '') +
      (pause ? ` No vas a recibir otros pedidos hasta las ${formatTime(pause)}.` : ''),
    requestId: request.id,
  });
  events.emit('offerAccepted', updated);
  return updated.request;
}

/** Caducan las ofertas pendientes del prestador que ya no le dan los tiempos. Devuelve cuántas. */
export function expireConflictingOffers(providerId: string) {
  const conflicting = conflictingPendingOffers(providerId);
  if (!conflicting.length) return 0;
  db.write((s) => {
    for (const o of conflicting) s.offers[o.id].status = 'expired';
  });
  return conflicting.length;
}

/** Mensaje para el prestador cuando el horario elegido choca con un trabajo aceptado. */
export function scheduleConflictMessage(conflict: ScheduleConflict) {
  return (
    `Ese horario se superpone con un trabajo que ya aceptaste (llegás ${formatArrival(conflict.commitment.arrivalAt)} ` +
    `y te reservamos 40 minutos ahí). Elegí una llegada desde ${formatArrival(conflict.freeFrom)}.`
  );
}

export function acceptOffer(token: string | null, offerId: string, seen: AcceptTerms) {
  return acceptOfferAs(requireActor(token), offerId, seen);
}

export function cancelRequest(token: string | null, requestId: string) {
  const actor = requireActor(token);
  const request = getRequestOrThrow(requestId);
  if (request.clientId !== actor.id) throw notFound();
  if (request.status !== 'open') throw new ApiError('Solo podés cancelar pedidos sin oferta aceptada.', 'conflict');
  db.write((s) => {
    s.requests[requestId].status = 'cancelled';
    s.requests[requestId].updatedAt = Date.now();
    for (const o of Object.values(s.offers)) {
      if (o.requestId === requestId && o.status === 'pending') o.status = 'rejected';
    }
  });
}

/**
 * El prestador elegido marca el trabajo como terminado con el código de 4 números que le da el cliente.
 * Mientras trabaja no mira el celular: lo marca al terminar, y recién a partir de los 15 minutos de
 * haber llegado. El cliente no puede marcarlo, y sin su código el prestador tampoco.
 */
export function completeJobAs(actor: UserRecord, requestId: string, code: unknown) {
  const request = getRequestOrThrow(requestId);
  // Mismo error si no existe o si no es suyo: no se revela qué pedidos existen.
  if (request.providerId !== actor.id) throw notFound();
  if (request.status !== 'assigned') throw new ApiError('Este trabajo ya no está en curso.', 'conflict');
  const arrivedAt = arrivedAtOf(request);
  if (arrivedAt === null) {
    throw new ApiError('Primero tenés que llegar a lo del cliente: tocá "Llegué" cuando estés en la puerta.', 'conflict');
  }
  const now = Date.now();
  const allowedAt = arrivedAt + MIN_WORK_MS;
  // Antes de los 15 minutos no se prueba el código (ni se gasta un intento).
  if (now < allowedAt) {
    throw new ApiError(`Vas a poder marcarlo como terminado desde las ${formatTime(allowedAt)} (15 minutos después de llegar).`, 'conflict');
  }
  verifyCompletionCode(request, code, now);
  const trip = request.trip;
  if (trip && !trip.arrivedAt) {
    db.write((s) => {
      s.requests[requestId].trip = { ...trip, arrivedAt };
    });
  }
  return closeJob(db.read().requests[requestId], 'code', now);
}

export function completeJob(token: string | null, requestId: string, code: string) {
  return completeJobAs(requireActor(token), requestId, code);
}

/* ------------------------------------------------------------------ */
/* Trabajos (lado prestador)                                           */
/* ------------------------------------------------------------------ */

function canSeeJob(actor: UserRecord, request: ServiceRequest, myOffer: Offer | undefined) {
  if (request.providerId === actor.id) return true;
  if (myOffer) return true;
  return (
    request.status === 'open' &&
    request.clientId !== actor.id &&
    providerTrades(actor).includes(request.category)
  );
}

function toJobPreview(actor: UserRecord, request: ServiceRequest): JobPreview {
  const offers = Object.values(db.read().offers).filter((o) => o.requestId === request.id);
  const myOffer =
    offers
      .filter((o) => o.providerId === actor.id && o.status !== 'withdrawn')
      .sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
  const approx = approximate(request.location);
  const assignedToMe = request.providerId === actor.id;
  const client = profileOf(request.clientId);
  return {
    id: request.id,
    category: request.category,
    subtype: request.subtype,
    description: request.description,
    status: request.status,
    createdAt: request.createdAt,
    // Hasta que el cliente elige, el prestador solo ve su nombre de pila.
    client: assignedToMe ? client : { ...client, name: firstName(client.name) },
    approxLocation: approx,
    distanceKm: actor.location ? distanceKm(actor.location, approx) : null,
    myOffer,
    offersCount: offers.filter((o) => o.status === 'pending' || o.status === 'accepted').length,
    assignedToMe,
  };
}

export type JobFeed = {
  /** Pedidos nuevos para sus oficios: vacío en modo cliente o mientras está ocupado */
  available: JobPreview[];
  myOffers: JobPreview[];
  assigned: JobPreview[];
  busyUntil: number | null;
};

export function listJobFeed(token: string | null): JobFeed {
  const actor = requireActor(token);
  const busy = busyUntil(actor);
  const receiving = modeOf(actor) === 'provider' && !busy;
  const { requests, offers } = db.read();
  const offeredIds = new Set(
    Object.values(offers)
      .filter((o) => o.providerId === actor.id && o.status !== 'withdrawn')
      .map((o) => o.requestId),
  );

  const feed: JobFeed = { available: [], myOffers: [], assigned: [], busyUntil: busy };
  for (const request of Object.values(requests)) {
    if (request.providerId === actor.id) {
      feed.assigned.push(toJobPreview(actor, request));
    } else if (offeredIds.has(request.id)) {
      feed.myOffers.push(toJobPreview(actor, request));
    } else if (receiving && canSeeJob(actor, request, undefined)) {
      feed.available.push(toJobPreview(actor, request));
    }
  }
  feed.available.sort((a, b) => b.createdAt - a.createdAt);
  feed.myOffers.sort((a, b) => b.createdAt - a.createdAt);
  feed.assigned.sort((a, b) => b.createdAt - a.createdAt);
  return feed;
}

export type JobDetail = JobPreview & {
  /** Solo para el prestador elegido */
  exactLocation: GeoPoint | null;
  addressNote: string | null;
  /** Horario comprometido y viaje (solo para el prestador elegido, con el trabajo asignado) */
  plan: TripPlan | null;
};

export function getJob(token: string | null, requestId: string): JobDetail {
  const actor = requireActor(token);
  const request = getRequestOrThrow(requestId);
  const myOffer = Object.values(db.read().offers).find(
    (o) => o.requestId === requestId && o.providerId === actor.id && o.status !== 'withdrawn',
  );
  if (!canSeeJob(actor, request, myOffer)) throw notFound();
  const preview = toJobPreview(actor, request);
  return {
    ...preview,
    exactLocation: preview.assignedToMe ? request.location : null,
    addressNote: preview.assignedToMe ? request.addressNote : null,
    plan: preview.assignedToMe ? planFor(request) : null,
  };
}

export type OfferInput = { price: number; arrivalAt: number; note: string };

export function makeOfferAs(actor: UserRecord, requestId: string, input: OfferInput) {
  const request = getRequestOrThrow(requestId);
  if (request.clientId === actor.id) throw new ApiError('No podés ofertar en tu propio pedido.', 'forbidden');
  if (!providerTrades(actor).includes(request.category)) {
    throw new ApiError('Para ofertar tenés que tener este oficio en tu perfil.', 'forbidden');
  }
  if (request.status !== 'open') throw new ApiError('Este pedido ya no recibe ofertas.', 'conflict');
  const released = Object.values(db.read().offers).some(
    (o) => o.requestId === requestId && o.providerId === actor.id && o.status === 'released',
  );
  if (released) throw new ApiError('El cliente canceló con vos este pedido: no podés volver a ofertar.', 'forbidden');
  if (actor.authMethod !== 'demo' && modeOf(actor) !== 'provider') {
    throw new ApiError('Para ofertar empezá a trabajar desde Cuenta > Ofrecer servicios.', 'forbidden');
  }
  const price = Math.round(Number(input.price));
  const fields: Record<string, string> = {};
  const priceError = validatePrice(price);
  if (priceError) fields.price = priceError;
  const arrivalError = validateArrival(input.arrivalAt);
  if (arrivalError) fields.arrivalAt = arrivalError;
  const note = cleanText(input.note ?? '');
  if (note.length > LIMITS.offerNoteMax) fields.note = `Máximo ${LIMITS.offerNoteMax} caracteres.`;
  if (Object.keys(fields).length) throw new ApiError('Revisá los datos marcados.', 'invalid', fields);

  // El horario tiene que entrar en su agenda: terminar los trabajos aceptados y viajar hasta acá.
  const conflict = scheduleConflict(actor.id, { location: request.location, arrivalAt: input.arrivalAt });
  if (conflict) {
    const message = scheduleConflictMessage(conflict);
    throw new ApiError(message, 'conflict', { arrivalAt: message });
  }

  const existing = Object.values(db.read().offers).find(
    (o) => o.requestId === requestId && o.providerId === actor.id && o.status === 'pending',
  );

  const now = Date.now();
  if (existing && now - (existing.updatedAt ?? existing.createdAt) < OFFER_UPDATE_COOLDOWN_MS) {
    throw new ApiError('Acabás de mandar esta oferta. Esperá unos segundos para cambiarla.', 'rate_limited');
  }

  const offer = db.write((s) => {
    if (existing) {
      const o = s.offers[existing.id];
      o.price = price;
      o.arrivalAt = input.arrivalAt;
      o.note = note;
      o.providerLocation = actor.location;
      o.updatedAt = now;
      return o;
    }
    const o: Offer = {
      id: randomId(),
      requestId,
      providerId: actor.id,
      price,
      arrivalAt: input.arrivalAt,
      note,
      providerLocation: actor.location,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    s.offers[o.id] = o;
    return o;
  });

  pushNotification(request.clientId, {
    kind: 'new_offer',
    title: existing ? `${actor.name} actualizó su oferta` : `Nueva oferta: ${formatPrice(price)}`,
    body: `${actor.name} puede llegar ${formatArrival(input.arrivalAt)}.`,
    requestId,
  });
  events.emit('offerCreated', { offer, request });
  return offer;
}

export function makeOffer(token: string | null, requestId: string, input: OfferInput) {
  return makeOfferAs(requireActor(token), requestId, input);
}

export function withdrawOffer(token: string | null, offerId: string) {
  const actor = requireActor(token);
  const offer = getById(db.read().offers, offerId);
  if (!offer || offer.providerId !== actor.id) throw new ApiError('No encontramos esa oferta.', 'not_found');
  if (offer.status !== 'pending') throw new ApiError('Esa oferta ya no se puede retirar.', 'conflict');
  db.write((s) => {
    s.offers[offerId].status = 'withdrawn';
  });
}
