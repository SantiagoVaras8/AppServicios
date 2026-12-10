import { getCategory, SERVICE_CATEGORIES, type ServiceCategoryId } from '@/constants/services';
import { randomId } from '@/lib/crypto';
import { firstName, formatArrival } from '@/lib/format';
import { DEFAULT_LOCATION, distanceKm, offsetPoint, pointsAlong } from '@/lib/geo';
import type { GeoPoint, ServiceRequest, UserRecord } from '@/lib/types';

import { sendMessageAs } from './chat';
import { db, getById } from './db';
import { events } from './events';
import { acceptOfferAs, createRequestAs, makeOfferAs } from './marketplace';
import { shareLiveLocationAs } from './tracking';

/**
 * Simulador SOLO PARA LA DEMO.
 * Con un solo dispositivo no hay otros usuarios reales, así que este módulo crea
 * prestadores y clientes ficticios que ofertan, aceptan y responden mensajes.
 * Las cuentas ficticias no tienen contraseña: no se puede iniciar sesión con ellas.
 * Al conectar un backend real este archivo se elimina.
 */

const DEMO_PROVIDERS: Record<ServiceCategoryId, string[]> = {
  cerrajeria: ['Ramón Ibáñez', 'Sergio Llaves', 'Marta Quiroga'],
  electricista: ['Javier Gómez', 'Luz Benítez', 'Hernán Sosa'],
  gasista: ['Héctor Paz', 'Pablo Ferreyra', 'Norma Díaz'],
  plomero: ['Tito Rivas', 'Carla Méndez', 'Omar Vera'],
  grua: ['Darío Molina', 'Grúas del Oeste', 'Auxilio Panamericana'],
  cloacal: ['Leo Acosta', 'Hidrojet Ruiz', 'Cecilia Ortiz'],
};

const DEMO_CLIENTS = ['Ana Paredes', 'Martín Giménez', 'Sofía López', 'Diego Romero', 'Valeria Núñez', 'Lucas Farías'];

const DEMO_JOBS: Record<ServiceCategoryId, { subtype?: string; description: string }[]> = {
  cerrajeria: [
    { subtype: 'vivienda', description: 'Me quedé afuera de casa, la llave quedó adentro. Puerta de madera con cerradura doble paleta.' },
    { subtype: 'automotor', description: 'Perdí la llave del auto (Gol Trend 2015). Necesito apertura y una copia.' },
    { subtype: 'vivienda', description: 'Quiero cambiar el combinado de la puerta de entrada, se traba seguido.' },
  ],
  electricista: [
    { description: 'Salta la térmica cada vez que prendo el aire acondicionado.' },
    { description: 'No tengo luz en la mitad de la casa, el resto anda bien.' },
    { description: 'Necesito instalar dos tomas nuevos en la cocina.' },
  ],
  gasista: [
    { description: 'Siento olor a gas cerca del calefón. Ya cerré la llave de paso.' },
    { description: 'El horno no enciende, la hornalla sí. Cocina Longvie.' },
    { description: 'Necesito conectar una estufa tiro balanceado nueva.' },
  ],
  plomero: [
    { description: 'Pierde agua la canilla de la cocina y gotea abajo de la mesada.' },
    { description: 'El termotanque no calienta bien y pierde por la válvula.' },
    { description: 'Se tapó la pileta del baño y el agua no baja.' },
  ],
  grua: [
    { description: 'Auto que no arranca en la calle, hay que llevarlo al taller a 8 km.' },
    { description: 'Camioneta con la rueda rota, necesito traslado urgente.' },
  ],
  cloacal: [
    { description: 'Se tapó la cloaca del patio, rebalsa la cámara.' },
    { description: 'Mal olor y desagüe lento en todo el baño, creo que es la cámara séptica.' },
  ],
};

const PROVIDER_GREETINGS = [
  (client: string, arrival: string) =>
    `¡Hola ${client}! Vi tu pedido, ya salgo para allá. Llego ${arrival} aprox. Te aviso cuando esté cerca.`,
  (client: string, arrival: string) =>
    `Hola ${client}, gracias por elegirme. Calculo llegar ${arrival}. ¿Me pasás alguna referencia para encontrarte?`,
];

const PROVIDER_REPLIES = [
  'Dale, perfecto.',
  'Ok, gracias por avisar.',
  'Estoy a unos 10 minutos.',
  'Listo, cualquier cosa te escribo por acá.',
  'Entendido. Llevo todo lo necesario.',
];

const CLIENT_REPLIES = [
  'Genial, te espero.',
  'Perfecto, gracias.',
  'Tocá el timbre del 2B cuando llegues.',
  'Ok, avisame cuando estés cerca.',
];

const timers = new Set<ReturnType<typeof setTimeout>>();
let unsubscribers: (() => void)[] = [];
let activeUserId: string | null = null;

const rand = (min: number, max: number) => min + Math.random() * (max - min);
/** Rumbo aleatorio hacia el sur/oeste: en CABA evita que los puntos de prueba caigan en el río. */
const landBearing = () => rand(160, 340);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

function later(ms: number, fn: () => void) {
  const t = setTimeout(() => {
    timers.delete(t);
    try {
      fn();
    } catch (e) {
      // En la demo es normal que una acción simulada ya no aplique (p. ej. el pedido se canceló).
      if (__DEV__) console.log('[demo]', (e as Error).message);
    }
  }, ms);
  timers.add(t);
}

function isDemo(userId: string | null | undefined) {
  return !!userId && db.read().users[userId]?.authMethod === 'demo';
}

function createDemoUser(name: string, isProvider: boolean, trades: ServiceCategoryId[]): UserRecord {
  return {
    id: randomId(),
    name,
    email: `demo-${randomId()}@demo.invalid`,
    phone: '',
    passwordHash: '',
    passwordSalt: '',
    authMethod: 'demo',
    isProvider,
    trades,
    location: null,
    createdAt: Date.now(),
  };
}

function ensureDemoUsers() {
  const users = Object.values(db.read().users).filter((u) => u.authMethod === 'demo');
  if (users.length) return;
  db.write((s) => {
    for (const category of SERVICE_CATEGORIES) {
      for (const name of DEMO_PROVIDERS[category.id]) {
        const u = createDemoUser(name, true, [category.id]);
        s.users[u.id] = u;
      }
    }
    for (const name of DEMO_CLIENTS) {
      const u = createDemoUser(name, false, []);
      s.users[u.id] = u;
    }
  });
}

function demoProvidersFor(category: ServiceCategoryId) {
  return Object.values(db.read().users).filter(
    (u) => u.authMethod === 'demo' && u.isProvider && u.trades.includes(category),
  );
}

function demoClients() {
  return Object.values(db.read().users).filter((u) => u.authMethod === 'demo' && !u.isProvider);
}

/* ---------------- Ofertas automáticas a pedidos del usuario ---------------- */

function scheduleDemoOffers(request: ServiceRequest, alreadyOffered: Set<string> = new Set()) {
  const category = getCategory(request.category);
  const providers = demoProvidersFor(request.category).filter((p) => !alreadyOffered.has(p.id));
  let delay = rand(2500, 4500);
  for (const provider of providers) {
    later(delay, () => {
      const current = db.read().requests[request.id];
      if (!current || current.status !== 'open') return;
      // Cada prestador ficticio está a unos km del cliente (la ubicación viaja con la oferta).
      const location = offsetPoint(request.location, rand(1.2, 6), landBearing());
      const [min, max] = category.priceRange;
      makeOfferAs({ ...db.read().users[provider.id], location }, request.id, {
        price: roundTo(rand(min, max), 500),
        arrivalAt: roundTo(Date.now() + rand(15, 90) * 60_000, 5 * 60_000),
        note: pick(['Tengo los repuestos en la camioneta.', 'Matriculado/a, con garantía.', '', 'Puedo ir ya mismo.']),
      });
    });
    delay += rand(3500, 7000);
  }
}

/* ---------------- Pedidos de clientes ficticios para el prestador ---------------- */

function baseLocation(user: UserRecord): GeoPoint {
  return user.location ?? DEFAULT_LOCATION;
}

function createDemoJob(user: UserRecord, category: ServiceCategoryId, silent: boolean) {
  const clients = demoClients();
  if (!clients.length) return;
  const openByClient = (id: string) =>
    Object.values(db.read().requests).filter((r) => r.clientId === id && r.status === 'open').length;
  const client = [...clients].sort((a, b) => openByClient(a.id) - openByClient(b.id))[0];
  const template = pick(DEMO_JOBS[category]);
  createRequestAs(
    client,
    {
      category,
      subtype: template.subtype ?? null,
      description: template.description,
      addressNote: 'Timbre 2B. Entre Corrientes y Lavalle.',
      location: offsetPoint(baseLocation(user), rand(0.8, 5), landBearing()),
    },
    { silent },
  );
}

function seedJobsFor(user: UserRecord) {
  if (!user.isProvider) return;
  for (const category of user.trades) {
    const open = Object.values(db.read().requests).filter(
      (r) => r.category === category && r.status === 'open' && isDemo(r.clientId),
    ).length;
    for (let i = open; i < 2; i++) createDemoJob(user, category, true);
  }
}

/* ---------------- Prestador ficticio en camino (seguimiento en vivo) ---------------- */

const DRIVE_STEP_MS = 2_000;
const driving = new Set<string>();

/** Recorrido escalonado, como por calles en damero. */
function streetRoute(from: GeoPoint, to: GeoPoint): GeoPoint[] {
  const dLat = to.latitude - from.latitude;
  const dLon = to.longitude - from.longitude;
  return [
    from,
    { latitude: from.latitude + dLat * 0.45, longitude: from.longitude },
    { latitude: from.latitude + dLat * 0.45, longitude: from.longitude + dLon * 0.7 },
    { latitude: to.latitude, longitude: from.longitude + dLon * 0.7 },
    to,
  ];
}

/**
 * El prestador ficticio "maneja" hasta el cliente publicando su ubicación cada 2 s,
 * por la misma función que usa un prestador real. El viaje está acelerado (~1-2 min).
 */
function simulateDrive(requestId: string, from: GeoPoint) {
  if (driving.has(requestId)) return;
  const request = db.read().requests[requestId];
  if (!request || request.status !== 'assigned' || !isDemo(request.providerId)) return;
  const route = streetRoute(from, request.location);
  const km = route.slice(1).reduce((sum, p, i) => sum + distanceKm(route[i], p), 0);
  // Tramos de ~150 m cada 2 s: dentro de lo que el servidor acepta como movimiento real.
  const points = [from, ...pointsAlong(route, Math.max(20, Math.ceil(km / 0.15)))];
  driving.add(requestId);
  let i = 0;

  const step = () => {
    const current = db.read().requests[requestId];
    const provider = current?.providerId ? db.read().users[current.providerId] : undefined;
    if (!current || current.status !== 'assigned' || !provider) {
      driving.delete(requestId);
      return;
    }
    let arrived = false;
    try {
      arrived = !!shareLiveLocationAs(provider, requestId, points[i]).arrivedAt;
    } catch (e) {
      driving.delete(requestId);
      throw e;
    }
    i++;
    if (arrived || i >= points.length) {
      driving.delete(requestId);
      later(rand(1500, 2500), () => sendMessageAs(provider, requestId, '¡Llegué! Estoy en la puerta.'));
      return;
    }
    later(DRIVE_STEP_MS, step);
  };
  step();
}

/* ---------------- Ciclo de vida ---------------- */

export function startSimulator(userId: string) {
  if (activeUserId === userId) return stopSimulator;
  stopSimulator();
  activeUserId = userId;
  ensureDemoUsers();

  const me = () => db.read().users[userId];

  unsubscribers = [
    // El usuario pidió un servicio: los prestadores ficticios del rubro ofertan.
    events.on('requestCreated', ({ request }) => {
      if (request.clientId === userId) scheduleDemoOffers(request);
    }),

    // El usuario aceptó la oferta de un prestador ficticio: el prestador escribe.
    events.on('offerAccepted', ({ offer, request }) => {
      if (request.clientId !== userId || !isDemo(offer.providerId)) return;
      later(rand(1500, 2500), () => {
        const provider = db.read().users[offer.providerId];
        const greeting = pick(PROVIDER_GREETINGS)(firstName(me().name), formatArrival(offer.arrivalAt));
        sendMessageAs(provider, request.id, greeting);
      });
      // Sale para allá: empieza a compartir su ubicación en vivo.
      const from = offer.providerLocation ?? offsetPoint(request.location, 3, landBearing());
      later(rand(4000, 5500), () => simulateDrive(request.id, from));
    }),

    // El usuario (como prestador) ofertó a un cliente ficticio: el cliente la acepta.
    events.on('offerCreated', ({ offer, request }) => {
      if (offer.providerId !== userId || !isDemo(request.clientId)) return;
      later(rand(5000, 8000), () => {
        const client = db.read().users[request.clientId];
        const current = db.read().offers[offer.id];
        acceptOfferAs(client, offer.id, { price: current.price, arrivalAt: current.arrivalAt });
        later(rand(1500, 2500), () => {
          sendMessageAs(client, request.id, `Hola ${firstName(me().name)}, acepté tu oferta. Te espero, avisame cuando estés cerca.`);
        });
      });
    }),

    // Respuestas automáticas en el chat.
    events.on('messageSent', ({ message, request }) => {
      if (message.senderId !== userId) return;
      const counterpartId = request.clientId === userId ? request.providerId : request.clientId;
      if (!counterpartId || !isDemo(counterpartId)) return;
      later(rand(2000, 3500), () => {
        const counterpart = db.read().users[counterpartId];
        const replies = request.clientId === userId ? PROVIDER_REPLIES : CLIENT_REPLIES;
        sendMessageAs(counterpart, request.id, pick(replies));
      });
    }),

    // Al activar oficios nuevos aparecen pedidos para esos oficios.
    events.on('profileUpdated', ({ user }) => {
      if (user.id === userId) seedJobsFor(user);
    }),
  ];

  // Si la app se cerró mientras un pedido recibía ofertas, se retoma.
  const { requests, offers } = db.read();
  for (const request of Object.values(requests)) {
    if (request.clientId !== userId || request.status !== 'open') continue;
    if (Date.now() - request.createdAt > 60 * 60_000) continue;
    const offered = new Set(
      Object.values(offers)
        .filter((o) => o.requestId === request.id)
        .map((o) => o.providerId),
    );
    scheduleDemoOffers(request, offered);
  }

  // Si se cerró la app con un prestador ficticio en camino, sigue viaje desde donde estaba.
  const { tracking } = db.read();
  for (const request of Object.values(requests)) {
    if (request.clientId !== userId || request.status !== 'assigned' || !isDemo(request.providerId)) continue;
    const record = getById(tracking, request.id);
    if (record?.arrivedAt) continue;
    const offer = request.acceptedOfferId ? getById(offers, request.acceptedOfferId) : undefined;
    const from = record?.location ?? offer?.providerLocation;
    if (from) later(1000, () => simulateDrive(request.id, from));
  }

  seedJobsFor(me());

  // Simula la push de un pedido nuevo que llega mientras el prestador usa la app.
  later(30_000, () => {
    const user = me();
    if (user?.isProvider && user.trades.length) createDemoJob(user, pick(user.trades), false);
  });

  return stopSimulator;
}

export function stopSimulator() {
  timers.forEach(clearTimeout);
  timers.clear();
  driving.clear();
  unsubscribers.forEach((u) => u());
  unsubscribers = [];
  activeUserId = null;
}
