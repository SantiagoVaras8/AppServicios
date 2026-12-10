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

import { busyUntil, modeOf, requireActor, toPublicProfile } from './auth';
import { db, getById } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { addSystemMessage } from './chat';
import { pushNotification } from './notifications';
import { clearTracking } from './tracking';

const MAX_OPEN_REQUESTS = 3;
/** Si el prestador dijo que llegaba en menos de esto, queda ocupado ese mismo tiempo. */
const BUSY_WINDOW_MS = 60 * 60_000;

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
    throw new ApiError('Cambiá a modo cliente para pedir un servicio.', 'forbidden');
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

  // "Push" a los prestadores del rubro que están trabajando (modo prestador y no ocupados).
  if (!options.silent) {
    const providers = Object.values(db.read().users).filter(
      (u) =>
        u.isProvider &&
        u.id !== actor.id &&
        u.trades.includes(category.id) &&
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

  events.emit('requestCreated', { request });
  return request;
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
  if (offer.status !== 'pending') throw new ApiError('Esa oferta ya no está disponible.', 'conflict');
  if (offer.price !== seen.price || offer.arrivalAt !== seen.arrivalAt) {
    throw new ApiError('El prestador cambió esta oferta. Revisá el nuevo precio y horario antes de aceptar.', 'conflict');
  }

  const now = Date.now();
  // Llega en menos de una hora: el prestador queda ocupado una hora y no recibe otros pedidos.
  const busy = offer.arrivalAt - now <= BUSY_WINDOW_MS;
  const updated = db.write((s) => {
    const r = s.requests[request.id];
    r.status = 'assigned';
    r.acceptedOfferId = offer.id;
    r.providerId = offer.providerId;
    r.updatedAt = now;
    for (const o of Object.values(s.offers)) {
      if (o.requestId === request.id) {
        if (o.id === offer.id) o.status = 'accepted';
        else if (o.status === 'pending') o.status = 'rejected';
      } else if (busy && o.providerId === offer.providerId && o.status === 'pending') {
        // Sus otras ofertas pendientes se retiran: no puede tomar otro trabajo en esa hora.
        o.status = 'withdrawn';
      }
    }
    if (busy && s.users[offer.providerId]) s.users[offer.providerId].busyUntil = now + BUSY_WINDOW_MS;
    return { request: r, offer: s.offers[offer.id] };
  });

  addSystemMessage(
    request.id,
    `Oferta aceptada: ${formatPrice(offer.price)} en efectivo. Llegada estimada ${formatArrival(offer.arrivalAt)}.`,
  );
  pushNotification(offer.providerId, {
    kind: 'offer_accepted',
    title: '¡Aceptaron tu oferta!',
    body: busy
      ? `${actor.name} eligió tu oferta de ${formatPrice(offer.price)}. No vas a recibir otros pedidos hasta las ${formatTime(now + BUSY_WINDOW_MS)}.`
      : `${actor.name} eligió tu oferta de ${formatPrice(offer.price)}. Coordiná por el chat.`,
    requestId: request.id,
  });
  events.emit('offerAccepted', updated);
  return updated.request;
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

export function completeRequest(token: string | null, requestId: string) {
  const actor = requireActor(token);
  const request = getRequestOrThrow(requestId);
  if (request.clientId !== actor.id) throw notFound();
  if (request.status !== 'assigned') throw new ApiError('El pedido no está en curso.', 'conflict');
  db.write((s) => {
    s.requests[requestId].status = 'completed';
    s.requests[requestId].updatedAt = Date.now();
  });
  // Terminado el trabajo se deja de compartir la ubicación y se borra el recorrido.
  clearTracking(requestId);
  addSystemMessage(requestId, 'El cliente marcó el trabajo como terminado. ¡Gracias por usar la app!');
}

/* ------------------------------------------------------------------ */
/* Trabajos (lado prestador)                                           */
/* ------------------------------------------------------------------ */

function canSeeJob(actor: UserRecord, request: ServiceRequest, myOffer: Offer | undefined) {
  if (request.providerId === actor.id) return true;
  if (myOffer) return true;
  return (
    actor.isProvider &&
    request.status === 'open' &&
    request.clientId !== actor.id &&
    actor.trades.includes(request.category)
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
  };
}

export type OfferInput = { price: number; arrivalAt: number; note: string };

export function makeOfferAs(actor: UserRecord, requestId: string, input: OfferInput) {
  const request = getRequestOrThrow(requestId);
  if (request.clientId === actor.id) throw new ApiError('No podés ofertar en tu propio pedido.', 'forbidden');
  if (!actor.isProvider || !actor.trades.includes(request.category)) {
    throw new ApiError('Para ofertar tenés que tener este oficio en tu perfil.', 'forbidden');
  }
  if (request.status !== 'open') throw new ApiError('Este pedido ya no recibe ofertas.', 'conflict');
  if (actor.authMethod !== 'demo' && modeOf(actor) !== 'provider') {
    throw new ApiError('Cambiá a modo prestador para ofertar.', 'forbidden');
  }
  const busy = busyUntil(actor);
  if (busy) {
    throw new ApiError(
      `Ya tenés un trabajo aceptado. Vas a poder ofertar de nuevo a las ${formatTime(busy)}.`,
      'conflict',
    );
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

  const existing = Object.values(db.read().offers).find(
    (o) => o.requestId === requestId && o.providerId === actor.id && o.status === 'pending',
  );

  const offer = db.write((s) => {
    if (existing) {
      const o = s.offers[existing.id];
      o.price = price;
      o.arrivalAt = input.arrivalAt;
      o.note = note;
      o.providerLocation = actor.location;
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
      createdAt: Date.now(),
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
