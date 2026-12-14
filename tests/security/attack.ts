/**
 * Auditoría: ataca la API del backend directamente, como lo haría un cliente modificado
 * hablando con el servidor. Cada caso dice qué debería pasar; se informa lo que pasó.
 */
const realNow = Date.now.bind(Date);
let skew = 0;
Date.now = () => realNow() + skew;
const advance = (ms: number) => (skew += ms);

import * as auth from '@/lib/backend/auth';
import { db } from '@/lib/backend/db';
import { api } from '@/lib/backend';
import { pauseUntil } from '@/lib/backend/schedule';
import { checkPunctuality } from '@/lib/backend/trips';

type Result = { id: string; area: string; attack: string; expected: string; got: string; pass: boolean };
const results: Result[] = [];

async function attempt(id: string, area: string, attack: string, expected: 'ok' | string, fn: () => unknown) {
  let got: string;
  let pass: boolean;
  try {
    const r = await fn();
    got = 'ok' + (r !== undefined && typeof r !== 'object' ? ` (${String(r)})` : '');
    pass = expected === 'ok';
  } catch (e: any) {
    got = `${e?.code ?? 'EXCEPTION'}: ${e?.message ?? e}`;
    pass = expected !== 'ok' && (got.startsWith(expected) || new RegExp(expected).test(got));
  }
  results.push({ id, area, attack, expected, got, pass });
}
function check(id: string, area: string, attack: string, expected: string, cond: boolean, got: string) {
  results.push({ id, area, attack, expected, got, pass: cond });
}

const jpeg = (c: string) => '/9j/' + c.repeat(24000);
const BA = { latitude: -34.6037, longitude: -58.3816 };
const near = (dLat: number) => ({ latitude: BA.latitude + dLat, longitude: BA.longitude });

async function newUser(name: string, email: string, phone: string) {
  const { token } = await auth.register({
    name, email, phone, password: 'clave1234', idFront: jpeg('A'), idBack: jpeg('B'), location: BA,
    acceptTerms: true, acceptSensitiveData: true,
  } as any);
  for (const ch of ['email', 'phone'] as const) {
    await api.sendVerificationCode(token, ch);
    await api.confirmVerificationCode(token, ch, api.devPeekCode(token, ch)!);
  }
  const id = Object.values(db.read().users).find((u) => u.email === email)!.id;
  return { token, id };
}
/** Simula una solicitud aprobada (el flujo de aprobación se auditó en la ronda anterior). */
function approve(id: string) {
  db.write((s) => {
    Object.assign(s.users[id], {
      isProvider: true, trades: ['plomero'], approvedTrades: ['plomero'],
      criminalRecordValidUntil: Date.now() + 300 * 86400000, mode: 'provider',
    });
  });
}
const req = (token: string, dLat = 0.01) =>
  api.createRequest(token, { category: 'plomero', subtype: null, description: 'Pierde la canilla de la cocina, gotea mucho', addressNote: '', location: near(dLat) });
const offersOf = (requestId: string) => Object.values(db.read().offers).filter((o) => o.requestId === requestId);
const min = (m: number) => Math.ceil((Date.now() + m * 60000) / 60000) * 60000;

async function main() {
  await db.load();
  const carla = await newUser('Carla Cliente', 'carla@x.com', '11 4000 0001');
  const dani = await newUser('Dani Cliente', 'dani@x.com', '11 4000 0002');
  const pablo = await newUser('Pablo Plomero', 'pablo@x.com', '11 4000 0003');
  const otro = await newUser('Otro Plomero', 'otro@x.com', '11 4000 0004');
  approve(pablo.id);
  approve(otro.id);
  const reviewer = await auth.devReviewerSignIn();

  /* ---------------- Terminar el trabajo ---------------- */
  const r1 = req(carla.token);
  await attempt('T1', 'Terminar', 'Pablo oferta en el pedido de Carla (llega en 40 min)', 'ok', () =>
    api.makeOffer(pablo.token, r1.id, { price: 20000, arrivalAt: min(40), note: '' }));
  const o1 = offersOf(r1.id)[0];
  await attempt('T2', 'Terminar', 'Carla acepta', 'ok', () => api.acceptOffer(carla.token, o1.id, { price: o1.price, arrivalAt: o1.arrivalAt }));
  const code1 = api.getRequestDetail(carla.token, r1.id).completionCode!;
  check('T2b', 'Código', 'Carla ve un código de 4 números', '4 dígitos', /^\d{4}$/.test(code1 ?? ''), String(code1));
  await attempt('T3', 'Terminar', 'La CLIENTA intenta marcar terminado con su propio código', 'not_found', () => api.completeJob(carla.token, r1.id, code1));
  await attempt('T4', 'Terminar', 'Otro prestador intenta terminar un trabajo ajeno con el código correcto', 'not_found', () => api.completeJob(otro.token, r1.id, code1));
  await attempt('T5', 'Terminar', 'Pablo termina sin haber llegado (con el código correcto)', 'conflict', () => api.completeJob(pablo.token, r1.id, code1));
  await attempt('T6', 'Terminar', 'Pablo toca "Llegué" sin iniciar el viaje', 'conflict', () => api.markArrived(pablo.token, r1.id));
  await attempt('T7', 'Terminar', 'Pablo inicia el viaje', 'ok', () => api.startTrip(pablo.token, r1.id));
  await attempt('T8', 'Terminar', 'Pablo manda un GPS imposible (salto de 50 km)', 'invalid', async () => {
    api.shareLiveLocation(pablo.token, r1.id, near(0.0));
    advance(2000);
    return api.shareLiveLocation(pablo.token, r1.id, near(0.45));
  });
  await attempt('T9', 'Terminar', 'Pablo llega (GPS en la puerta)', 'ok', () => { advance(60_000); return api.shareLiveLocation(pablo.token, r1.id, near(0.01)); });
  advance(14 * 60_000);
  await attempt('T10', 'Terminar', 'Pablo termina a los 14 min de llegar (código correcto)', 'conflict.*15 minutos', () => api.completeJob(pablo.token, r1.id, code1));
  advance(61_000);
  // Antes de los 15 minutos no se gastaron intentos; ahora se ataca el código.
  await attempt('K10', 'Código', 'Pablo manda un código vacío', 'invalid', () => api.completeJob(pablo.token, r1.id, ''));
  await attempt('K11', 'Código', 'Pablo manda letras / 5 dígitos / objeto', 'invalid', async () => {
    for (const bad of ['abcd', '12345', { toString: () => code1 }]) {
      try { api.completeJob(pablo.token, r1.id, bad as any); } catch (e: any) { if (e.code !== 'invalid') throw e; }
    }
    throw Object.assign(new Error('rechazados'), { code: 'invalid' });
  });
  const wrong = (n: number) => String((Number(code1) + n) % 10000).padStart(4, '0');
  for (let i = 1; i <= 4; i++) {
    await attempt('K12', 'Código', `Pablo prueba un código incorrecto (${i}/5)`, 'invalid', () => api.completeJob(pablo.token, r1.id, wrong(i)));
  }
  await attempt('K13', 'Código', 'Quinto error: se bloquea 15 minutos', 'invalid.*Probá de nuevo a las', () => api.completeJob(pablo.token, r1.id, wrong(5)));
  check('K14', 'Código', 'Carla recibe el aviso de intentos fallidos', 'completion_code_failed',
    Object.values(db.read().notifications).some((n) => n.userId === carla.id && n.kind === 'completion_code_failed'), 'ver');
  await attempt('K15', 'Código', 'Bloqueado: ni el código correcto entra', 'rate_limited', () => api.completeJob(pablo.token, r1.id, code1));
  advance(15 * 60_000 + 1000);
  check('T11', 'Terminar', 'Mientras trabaja, no recibe pedidos', 'pausa activa', pauseUntil(db.read().users[pablo.id]) !== null, String(pauseUntil(db.read().users[pablo.id])));
  await attempt('T12', 'Terminar', 'Pablo termina con el código correcto', 'ok', () => api.completeJob(pablo.token, r1.id, code1));
  check('T12b', 'Código', 'Queda como confirmado por código y cuenta en su perfil', 'code / 1 trabajo',
    db.read().requests[r1.id].trip?.completionMethod === 'code' && auth.toPublicProfile(db.read().users[pablo.id]).jobsDone === 1,
    `${db.read().requests[r1.id].trip?.completionMethod} / ${auth.toPublicProfile(db.read().users[pablo.id]).jobsDone}`);
  check('T12c', 'Código', 'El código se borra al cerrar', 'sin código', !db.read().completionCodes[r1.id], db.read().completionCodes[r1.id] ? 'QUEDÓ' : 'borrado');
  await attempt('T13', 'Terminar', 'Pablo lo termina dos veces', 'conflict', () => api.completeJob(pablo.token, r1.id, code1));
  check('T14', 'Terminar', 'Al terminar se libera la agenda', 'sin pausa', pauseUntil(db.read().users[pablo.id]) === null, String(pauseUntil(db.read().users[pablo.id])));
  check('T15', 'Terminar', 'Al terminar se borra el recorrido GPS', 'sin tracking', !db.read().tracking[r1.id], db.read().tracking[r1.id] ? 'QUEDÓ' : 'borrado');
  await attempt('T16', 'Terminar', 'Pablo sigue mandando GPS después de terminar', 'conflict', () => api.shareLiveLocation(pablo.token, r1.id, near(0.01)));
  check('T17', 'Terminar', 'Carla recibe el aviso de trabajo terminado', 'notificación job_completed',
    Object.values(db.read().notifications).some((n) => n.userId === carla.id && n.kind === 'job_completed'), 'ver');
  await attempt('T18', 'Terminar', 'Carla puede denunciar después de terminado', 'ok', () => {
    const s = api.getReportState(carla.token, r1.id);
    if (!s.canReport) throw Object.assign(new Error('no puede denunciar'), { code: 'FAIL' });
  });
  for (const bad of ['__proto__', 'constructor', 'toString', '', 'x'.repeat(5000)]) {
    await attempt('T19', 'Terminar', `completeJob con id malicioso "${bad.slice(0, 12)}"`, 'not_found', () => api.completeJob(pablo.token, bad, '0000'));
  }

  /* ---------------- Llegada falsa (manual) ---------------- */
  const rFake = req(dani.token, 0.05);
  await api.makeOffer(pablo.token, rFake.id, { price: 20000, arrivalAt: min(40), note: '' });
  const oFake = offersOf(rFake.id)[0];
  await api.acceptOffer(dani.token, oFake.id, { price: oFake.price, arrivalAt: oFake.arrivalAt });
  await api.startTrip(pablo.token, rFake.id);
  advance(2000);
  // Pablo está a ~5 km (su GPS lo dice) y toca "Llegué" igual.
  api.shareLiveLocation(pablo.token, rFake.id, near(0.0));
  await attempt('L1', 'Llegada', 'Pablo, a 5 km según su propio GPS, toca "Llegué"', 'conflict', () => api.markArrived(pablo.token, rFake.id));

  /* ---------------- Agenda y ofertas ---------------- */
  // rFake sigue en curso para Pablo: llegada en ~40 min.
  const r2 = req(carla.token, 0.012);
  await attempt('A1', 'Agenda', 'Pablo oferta encimado con su trabajo aceptado', 'conflict.*superpone', () =>
    api.makeOffer(pablo.token, r2.id, { price: 20000, arrivalAt: min(45), note: '' }));
  await attempt('A2', 'Agenda', 'Pablo oferta en un horario libre (5 h)', 'ok', () =>
    api.makeOffer(pablo.token, r2.id, { price: 20000, arrivalAt: min(300), note: '' }));
  advance(31_000);
  await attempt('A3', 'Agenda', 'Pablo "modifica" esa oferta para encimarla', 'conflict.*superpone', () =>
    api.makeOffer(pablo.token, r2.id, { price: 20000, arrivalAt: min(50), note: '' }));
  // Reprogramar: solo antes de salir, así que se prueba con un trabajo de "otro" sin iniciar.
  const rO = req(dani.token, -0.01);
  await api.makeOffer(otro.token, rO.id, { price: 20000, arrivalAt: min(60), note: '' });
  const oO = offersOf(rO.id)[0];
  await api.acceptOffer(dani.token, oO.id, { price: oO.price, arrivalAt: oO.arrivalAt });
  const rX = req(carla.token, -0.012);
  await attempt('A4', 'Agenda', 'Otro oferta a las 5 h (libre)', 'ok', () => api.makeOffer(otro.token, rX.id, { price: 20000, arrivalAt: min(300), note: '' }));
  await attempt('A5', 'Agenda', 'Otro reprograma su trabajo aceptado para pisar esa oferta (la oferta caduca)', 'ok', () => api.rescheduleArrival(otro.token, rO.id, min(290)));
  check('A6', 'Agenda', 'La oferta encimada por la reprogramación caducó', 'expired', offersOf(rX.id)[0].status === 'expired', offersOf(rX.id)[0].status);
  const oX = offersOf(rX.id)[0];
  await attempt('A7', 'Agenda', 'Carla intenta aceptar la oferta caducada', 'conflict.*caducó', () => api.acceptOffer(carla.token, oX.id, { price: oX.price, arrivalAt: oX.arrivalAt }));
  const rY = req(carla.token, -0.013);
  await api.makeOffer(otro.token, rY.id, { price: 20000, arrivalAt: min(120), note: '' });
  const oY = offersOf(rY.id)[0];
  await attempt('A8', 'Agenda', 'Carla acepta otra oferta de Otro que sí entra (2 h)', 'ok', () => api.acceptOffer(carla.token, oY.id, { price: oY.price, arrivalAt: oY.arrivalAt }));
  advance(61_000);
  await attempt('A9', 'Agenda', 'Otro reprograma un trabajo para encimarlo con su otro trabajo aceptado', 'conflict.*superpone', () => api.rescheduleArrival(otro.token, rO.id, min(130)));
  const bads: [string, unknown][] = [['NaN', NaN], ['texto', '18:30'], ['pasado', Date.now() - 3600000], ['8 días', Date.now() + 8 * 86400000], ['Infinity', Infinity]];
  for (const [label, value] of bads) {
    await attempt('A10', 'Agenda', `Horario inválido: ${label}`, 'invalid', () =>
      api.makeOffer(otro.token, r2.id, { price: 20000, arrivalAt: value as number, note: '' }));
  }
  for (const [label, value] of [['negativo', -5], ['cero', 0], ['enorme', 1e12], ['texto', 'gratis']] as [string, unknown][]) {
    await attempt('A11', 'Agenda', `Precio inválido: ${label}`, 'invalid', () =>
      api.makeOffer(otro.token, r2.id, { price: value as number, arrivalAt: min(60), note: '' }));
  }
  await attempt('A12', 'Agenda', 'Pablo oferta en su propio pedido', 'forbidden', async () => {
    const own = req(pablo.token, 0.02);
    return api.makeOffer(pablo.token, own.id, { price: 20000, arrivalAt: min(400), note: '' });
  });
  await attempt('A13', 'Agenda', 'Un prestador acepta una oferta (no es el cliente)', 'not_found', async () => {
    await api.makeOffer(otro.token, r2.id, { price: 21000, arrivalAt: min(2000), note: '' });
    const o = offersOf(r2.id).find((x) => x.status === 'pending')!;
    return api.acceptOffer(otro.token, o.id, { price: o.price, arrivalAt: o.arrivalAt });
  });
  await attempt('A14', 'Agenda', 'Carla acepta con un precio distinto al vigente', 'conflict', () => {
    const o = offersOf(r2.id).find((x) => x.status === 'pending')!;
    return api.acceptOffer(carla.token, o.id, { price: 1, arrivalAt: o.arrivalAt });
  });

  /* ---------------- Acceso a datos ajenos ---------------- */
  await attempt('D1', 'Acceso', 'Dani lee el pedido de Carla', 'not_found', () => api.getRequestDetail(dani.token, r2.id));
  await attempt('D2', 'Acceso', 'Dani lee el chat del trabajo de Carla', 'not_found', () => api.getConversation(dani.token, r1.id));
  await attempt('D3', 'Acceso', 'Dani escribe en el chat de Carla', 'not_found', () => api.sendMessage(dani.token, r1.id, 'hola'));
  await attempt('D4', 'Acceso', 'Otro prestador mira el GPS de un trabajo ajeno', 'not_found', () => api.getTracking(otro.token, rFake.id));
  await attempt('D5', 'Acceso', 'Un prestador no elegido pide la dirección exacta', 'ok', () => {
    const j = api.getJob(otro.token, r2.id);
    if (j.exactLocation !== null) throw Object.assign(new Error('VE LA DIRECCIÓN'), { code: 'FAIL' });
  });
  await attempt('D6', 'Acceso', 'Dani denuncia en el pedido de Carla', 'not_found', () => api.createReport(dani.token, r1.id, { reason: 'other', description: 'x'.repeat(40) } as any));
  for (const [name, fn] of [
    ['listReports', () => api.listReports(carla.token)],
    ['listOutbox (códigos y mails)', () => api.listOutbox(carla.token)],
    ['listApplications', () => api.listApplications(carla.token)],
    ['listProviders', () => api.listProviders(pablo.token)],
    ['suspendProvider', () => api.suspendProvider(carla.token, pablo.id, { kind: 'permanent', reason: 'me cae mal, lo quiero afuera' })],
    ['getProviderModeration', () => api.getProviderModeration(pablo.token, otro.id)],
  ] as [string, () => unknown][]) {
    await attempt('D7', 'Acceso', `Usuario común llama a ${name}`, 'forbidden|unauthorized', fn);
  }
  for (const [label, token] of [['sin token', null], ['token vacío', ''], ['token inventado', 'a'.repeat(64)]] as [string, string | null][]) {
    await attempt('D8', 'Acceso', `Llamada con ${label}`, 'unauthorized', () => api.listJobFeed(token));
  }
  await attempt('D9', 'Acceso', 'Revisor se suspende a sí mismo', 'not_found|forbidden', () =>
    api.suspendProvider(reviewer.token, reviewer.user.id, { kind: 'permanent', reason: 'prueba de autosuspensión' }));

  /* ---------------- Escalada de privilegios ---------------- */
  await attempt('P1', 'Privilegios', 'Carla se cambia el rol con updateProfile({role, isProvider, approvedTrades})', 'ok', () =>
    api.updateProfile(carla.token, { name: 'Carla Cliente', role: 'reviewer', isProvider: true, approvedTrades: ['gasista'] } as any));
  const c = db.read().users[carla.id];
  check('P2', 'Privilegios', '...y no cambió nada más que el nombre', 'sin rol ni oficios', (c.role ?? 'user') === 'user' && !c.isProvider && !(c.approvedTrades ?? []).length, JSON.stringify({ role: c.role, isProvider: c.isProvider, approved: c.approvedTrades }));
  await attempt('P3', 'Privilegios', 'Carla se pone en modo prestador sin aprobación', 'forbidden|conflict', () => api.setMode(carla.token, 'provider'));
  await attempt('P4', 'Privilegios', 'Pablo se agrega "gasista" sin matrícula aprobada', 'forbidden', () => api.updateTrades(pablo.token, ['plomero', 'gasista'] as any));
  check('P5', 'Privilegios', '...pero no recibe pedidos de gas', 'solo plomero', JSON.stringify(auth.providerTrades(db.read().users[pablo.id])) === '["plomero"]', JSON.stringify(auth.providerTrades(db.read().users[pablo.id])));

  /* ---------------- Fuerza bruta ---------------- */
  for (let i = 0; i < 5; i++) await auth.login('dani@x.com', 'malamala' + i).catch(() => {});
  await attempt('F1', 'Fuerza bruta', 'Login con la clave correcta tras 5 fallos', 'rate_limited', () => auth.login('dani@x.com', 'clave1234'));
  const eve = await auth.register({ name: 'Eve Atacante', email: 'eve@x.com', phone: '11 4000 0099', password: 'clave1234', idFront: jpeg('C'), idBack: jpeg('D'), location: BA, acceptTerms: true, acceptSensitiveData: true } as any);
  await api.sendVerificationCode(eve.token, 'email');
  for (let i = 0; i < 5; i++) await api.confirmVerificationCode(eve.token, 'email', String(100000 + i)).catch(() => {});
  await attempt('F2', 'Fuerza bruta', 'Código correcto después de 5 intentos fallidos', 'rate_limited|invalid|conflict', () =>
    api.confirmVerificationCode(eve.token, 'email', api.devPeekCode(eve.token, 'email')!));
  await attempt('F3', 'Fuerza bruta', 'Cuenta sin verificar intenta pedir un servicio', 'forbidden|unauthorized', () => req(eve.token));

  /* ---------------- Baja de cuenta ---------------- */
  await attempt('B1', 'Baja', 'Pablo borra su cuenta con un trabajo en curso', 'conflict', () => api.deleteAccount(pablo.token, { password: 'clave1234', confirm: true }));

  /* ---------------- Mass report ---------------- */
  await attempt('R1', 'Denuncias', 'Descripción demasiado corta', 'invalid', () => api.createReport(dani.token, rFake.id, { reason: 'other', description: 'mal' } as any));
  await attempt('R2', 'Denuncias', 'Motivo inventado', 'invalid', () => api.createReport(dani.token, rFake.id, { reason: 'hacker', description: 'x'.repeat(40) } as any));


  /* ---------------- Fugas de datos personales ---------------- */
  const leaks = (label: string, data: unknown, forbidden: string[]) => {
    const json = JSON.stringify(data);
    const found = forbidden.filter((f) => f && json.includes(f));
    check('X1', 'Fugas', label, 'sin datos privados', found.length === 0, found.length ? `FILTRA: ${found.join(', ')}` : 'limpio');
  };
  const u = (id: string) => db.read().users[id];
  const privados = (id: string) => [u(id).email, u(id).phone, u(id).passwordHash, u(id).passwordSalt];
  const rLeak = req(dani.token, 0.03);
  await api.makeOffer(otro.token, rLeak.id, { price: 20000, arrivalAt: min(3000), note: '' });
  leaks('El cliente ve las ofertas: ¿aparecen email/teléfono/hash del prestador?', api.getRequestDetail(dani.token, rLeak.id), privados(otro.id));
  leaks('El prestador ve el pedido: ¿aparecen email/teléfono del cliente?', api.getJob(otro.token, rLeak.id), privados(dani.id));
  const feed = api.listJobFeed(pablo.token);
  leaks('Feed del prestador: ¿datos del cliente?', feed, [...privados(dani.id), ...privados(carla.id)]);
  const item = [...feed.available, ...feed.myOffers].find((j) => j.id === rLeak.id);
  check('X2', 'Fugas', 'Feed del prestador: la ubicación es aproximada, no la exacta', 'aproximada',
    !item || JSON.stringify(item.approxLocation) !== JSON.stringify(db.read().requests[rLeak.id].location), item ? JSON.stringify(item.approxLocation) : 'no está en el feed (ocupado)');
  leaks('Chat: ¿aparecen email/teléfono de la otra parte?', api.getConversation(dani.token, rFake.id), privados(pablo.id));
  leaks('Usuario actual: ¿devuelve hash o sal de la contraseña?', auth.getCurrentUser(dani.token), [u(dani.id).passwordHash, u(dani.id).passwordSalt]);

  /* ---------------- Chat y notificaciones ---------------- */
  await attempt('C1', 'Chat', 'Mensaje de 10.000 caracteres', 'invalid', () => api.sendMessage(dani.token, rFake.id, 'x'.repeat(10000)));
  await attempt('C2', 'Chat', 'Inundar el chat con 40 mensajes seguidos', 'rate_limited', async () => {
    for (let i = 0; i < 40; i++) api.sendMessage(dani.token, rFake.id, `spam ${i}`);
  });
  await attempt('C3', 'Chat', 'Escribir en el chat de un trabajo terminado', 'conflict', () => api.sendMessage(carla.token, r1.id, 'hola'));
  const ajenas = Object.values(db.read().notifications).filter((n) => n.userId === carla.id && !n.read).map((n) => n.id);
  api.markNotificationsRead(dani.token, { ids: ajenas });
  check('C4', 'Chat', 'Dani marca como leídas notificaciones de Carla', 'no cambian',
    ajenas.every((id) => !db.read().notifications[id].read), `${ajenas.length} ajenas, leídas: ${ajenas.filter((id) => db.read().notifications[id].read).length}`);
  check('C5', 'Chat', 'Dani lista notificaciones: solo las suyas', 'solo propias',
    api.listNotifications(dani.token).every((n) => n.userId === dani.id), 'ver');

  /* ---------------- Pedidos ---------------- */
  await attempt('Q1', 'Pedidos', 'Categoría inventada', 'invalid', () => api.createRequest(carla.token, { category: 'hacker' as any, subtype: null, description: 'x'.repeat(40), addressNote: '', location: BA }));
  await attempt('Q2', 'Pedidos', 'Ubicación fuera del planeta', 'invalid', () => api.createRequest(carla.token, { category: 'plomero', subtype: null, description: 'x'.repeat(40), addressNote: '', location: { latitude: 999, longitude: 0 } }));
  await attempt('Q3', 'Pedidos', 'Cancelar un pedido con prestador asignado', 'conflict', () => api.cancelRequest(dani.token, rFake.id));
  await attempt('Q4', 'Pedidos', 'Dani "libera" al prestador sin motivo (no se atrasó ni reprogramó)', 'conflict', () => api.releaseProvider(dani.token, rFake.id));
  await attempt('Q5', 'Pedidos', 'Pablo inicia el viaje de un trabajo ajeno', 'not_found', () => api.startTrip(pablo.token, rO.id));
  await attempt('Q6', 'Pedidos', 'Cliente sin oficios mira un pedido abierto ajeno', 'not_found', () => api.getJob(dani.token, r2.id));

  /* ---------------- Denuncias ---------------- */
  await attempt('R3', 'Denuncias', 'Dani denuncia a Pablo (trabajo en curso)', 'ok', () => api.createReport(dani.token, rFake.id, { reason: 'other', description: 'Llegó tarde y fue muy maleducado conmigo.' } as any));
  await attempt('R4', 'Denuncias', 'Denuncia repetida mientras la primera está abierta', 'conflict', () => api.createReport(dani.token, rFake.id, { reason: 'other', description: 'Llegó tarde y fue muy maleducado conmigo.' } as any));

  /* ---------------- Suspensión ---------------- */
  await attempt('S1', 'Suspensión', 'Revisor suspende a Pablo 7 días', 'ok', () => api.suspendProvider(reviewer.token, pablo.id, { kind: 'temporary', days: 7, reason: 'Denuncia por maltrato verificada por el equipo.' }));
  check('S2', 'Suspensión', 'Su trabajo en curso vuelve a recibir ofertas', 'open', db.read().requests[rFake.id].status === 'open', db.read().requests[rFake.id].status);
  await attempt('S3', 'Suspensión', 'Pablo suspendido intenta terminar ese trabajo', 'not_found', () => api.completeJob(pablo.token, rFake.id, '0000'));
  await attempt('S4', 'Suspensión', 'Pablo suspendido intenta ofertar', 'forbidden', () => api.makeOffer(pablo.token, rLeak.id, { price: 20000, arrivalAt: min(4000), note: '' }));
  await attempt('S5', 'Suspensión', 'Pablo suspendido vuelve a modo trabajo', 'forbidden', () => api.setMode(pablo.token, 'provider'));
  await attempt('S6', 'Suspensión', 'Días de suspensión fuera de lista (10000)', 'invalid', () => api.suspendProvider(reviewer.token, otro.id, { kind: 'temporary', days: 10000, reason: 'Prueba de días fuera de rango.' }));
  await attempt('S7', 'Suspensión', 'Suspender sin motivo', 'invalid', () => api.suspendProvider(reviewer.token, otro.id, { kind: 'temporary', days: 7, reason: '' }));

  /* ---------------- Código: fugas y cierre automático ---------------- */
  // Trabajo nuevo de Otro (no suspendido) para Eli: el código no puede llegarle al prestador por ningún lado.
  const eli = await newUser('Eli Clienta', 'eli@x.com', '11 4000 0005');
  const rC = req(eli.token, -0.02);
  await api.makeOffer(otro.token, rC.id, { price: 20000, arrivalAt: min(6000), note: '' });
  const oC = offersOf(rC.id).find((o) => o.status === 'pending')!;
  await api.acceptOffer(eli.token, oC.id, { price: oC.price, arrivalAt: oC.arrivalAt });
  const codeC = api.getRequestDetail(eli.token, rC.id).completionCode!;
  const seenByProvider = JSON.stringify([
    api.getJob(otro.token, rC.id), api.listJobFeed(otro.token), api.getConversation(otro.token, rC.id),
    api.listNotifications(otro.token), auth.getCurrentUser(otro.token),
  ]);
  check('K20', 'Código', 'El prestador no recibe el código en ninguna respuesta (pedido, feed, chat, avisos)', 'no aparece',
    !seenByProvider.includes(`"${codeC}"`) && !seenByProvider.includes('completionCode'), seenByProvider.includes(codeC) ? `aparece "${codeC}" (revisar si es casualidad)` : 'no aparece');
  await attempt('K21', 'Código', 'Otro prestador pide el detalle del pedido (donde está el código)', 'not_found', () => api.getRequestDetail(otro.token, rC.id));
  await api.startTrip(otro.token, rC.id);
  advance(2000);
  await api.markArrived(otro.token, rC.id);
  advance(16 * 60_000);
  const wrongC = (n: number) => String((Number(codeC) + n) % 10000).padStart(4, '0');
  for (let round = 0; round < 2; round++) {
    for (let i = 1; i <= 5; i++) await attempt('K16', 'Código', `Adivinar: ronda ${round + 1}, intento ${i}`, 'invalid', () => api.completeJob(otro.token, rC.id, wrongC(round * 5 + i)));
    advance(15 * 60_000 + 1000);
  }
  await attempt('K17', 'Código', 'Tras 10 errores ni el código correcto entra (queda el cierre automático)', 'rate_limited.*demasiadas veces', () => api.completeJob(otro.token, rC.id, codeC));
  advance(3 * 60 * 60_000 + 59 * 60_000 - 16 * 60_000 - 2 * (15 * 60_000 + 1000));
  checkPunctuality();
  check('K22', 'Código', 'A las 3 h 59 min de llegar sigue en curso', 'assigned', db.read().requests[rC.id].status === 'assigned', db.read().requests[rC.id].status);
  advance(2 * 60_000);
  checkPunctuality();
  const closed = db.read().requests[rC.id];
  check('K23', 'Código', 'A las 4 h se cierra solo', 'completed / auto', closed.status === 'completed' && closed.trip?.completionMethod === 'auto', `${closed.status} / ${closed.trip?.completionMethod}`);
  check('K24', 'Código', 'El cierre automático NO suma trabajos en el perfil', '0 trabajos', auth.toPublicProfile(db.read().users[otro.id]).jobsDone === 0, String(auth.toPublicProfile(db.read().users[otro.id]).jobsDone));
  /* ---------------- No llega: inició el viaje y nunca aparece ---------------- */
  const nico = await newUser('Nico Plomero', 'nico@x.com', '11 4000 0006');
  approve(nico.id);
  const fede = await newUser('Fede Cliente', 'fede@x.com', '11 4000 0007');
  const rN = req(fede.token, 0.015);
  await api.makeOffer(nico.token, rN.id, { price: 18000, arrivalAt: min(30), note: '' });
  const oN = offersOf(rN.id).find((o) => o.status === 'pending')!;
  await api.acceptOffer(fede.token, oN.id, { price: oN.price, arrivalAt: oN.arrivalAt });
  const codeN = api.getRequestDetail(fede.token, rN.id).completionCode!;
  await api.startTrip(nico.token, rN.id);
  await attempt('N1', 'No llega', 'Fede cancela apenas Nico sale (todavía está en horario)', 'conflict.*en camino', () => api.releaseProvider(fede.token, rN.id));
  advance(oN.arrivalAt - Date.now() + 44 * 60_000);
  await attempt('N2', 'No llega', 'Fede cancela a los 44 min del horario (falta 1 min)', 'conflict.*45 minutos', () => api.releaseProvider(fede.token, rN.id));
  checkPunctuality();
  const noShowNotices = () => Object.values(db.read().notifications).filter((n: any) => n.userId === fede.id && n.requestId === rN.id && /todavía no llegó/.test(n.title)).length;
  check('N3', 'No llega', 'A los 44 min no se avisa todavía al cliente', '0 avisos', noShowNotices() === 0, `${noShowNotices()} avisos`);
  advance(2 * 60_000);
  checkPunctuality();
  checkPunctuality();
  check('N4', 'No llega', 'A los 45 min se avisa al cliente una sola vez', '1 aviso', noShowNotices() === 1, `${noShowNotices()} avisos`);
  await attempt('N5', 'No llega', 'Otro cliente intenta cancelar el trabajo de Fede', 'not_found', () => api.releaseProvider(dani.token, rN.id));
  await attempt('N6', 'No llega', 'Nico (el prestador) intenta "cancelar" él mismo por el cliente', 'not_found', () => api.releaseProvider(nico.token, rN.id));
  await attempt('N7', 'No llega', 'Fede cancela a los 46 min sin que haya llegado', 'ok', () => api.releaseProvider(fede.token, rN.id));
  const rNAfter = db.read().requests[rN.id];
  check('N8', 'No llega', 'El pedido vuelve a recibir ofertas y la oferta queda liberada', 'open / released',
    rNAfter.status === 'open' && rNAfter.providerId === null && db.read().offers[oN.id].status === 'released', `${rNAfter.status} / ${db.read().offers[oN.id].status}`);
  check('N9', 'No llega', 'Se borra el recorrido GPS de Nico', 'sin tracking', !db.read().tracking[rN.id], db.read().tracking[rN.id] ? 'QUEDÓ' : 'borrado');
  check('N10', 'No llega', 'La agenda de Nico queda libre', 'sin pausa', pauseUntil(db.read().users[nico.id]) === null, String(pauseUntil(db.read().users[nico.id])));
  await attempt('N11', 'No llega', 'Nico toca "Llegué" después de que lo cancelaron', 'not_found|conflict', () => api.markArrived(nico.token, rN.id));
  await attempt('N12', 'No llega', 'Nico intenta cerrar el trabajo con el código viejo', 'not_found|conflict', () => api.completeJob(nico.token, rN.id, codeN));
  await attempt('N13', 'No llega', 'Nico sigue mandando GPS del pedido cancelado', 'not_found|conflict', () => api.shareLiveLocation(nico.token, rN.id, near(0.015)));
  await attempt('N14', 'No llega', 'Nico vuelve a aceptar su oferta liberada (como si fuera el cliente)', 'not_found|conflict|invalid', () => api.acceptOffer(nico.token, oN.id, { price: oN.price, arrivalAt: oN.arrivalAt }));
  await attempt('N15', 'No llega', 'Fede re-acepta la oferta liberada de Nico', 'conflict|invalid', () => api.acceptOffer(fede.token, oN.id, { price: oN.price, arrivalAt: oN.arrivalAt }));
  // Llegó tarde pero llegó: ya no se puede cancelar con él.
  const rN2 = req(fede.token, 0.016);
  await api.makeOffer(nico.token, rN2.id, { price: 18000, arrivalAt: min(30), note: '' });
  const oN2 = offersOf(rN2.id).find((o) => o.status === 'pending')!;
  await api.acceptOffer(fede.token, oN2.id, { price: oN2.price, arrivalAt: oN2.arrivalAt });
  await api.startTrip(nico.token, rN2.id);
  advance(oN2.arrivalAt - Date.now() + 50 * 60_000);
  await api.shareLiveLocation(nico.token, rN2.id, near(0.016));
  check('N16', 'No llega', 'Nico llega tarde (50 min) y el GPS lo confirma', 'gps', db.read().requests[rN2.id].trip?.arrivalMethod === 'gps', String(db.read().requests[rN2.id].trip?.arrivalMethod));
  await attempt('N17', 'No llega', 'Fede cancela cuando Nico llegó tarde pero llegó (GPS)', 'conflict.*ya llegó', () => api.releaseProvider(fede.token, rN2.id));
  // Truco: apagar el GPS y tocar "Llegué" a mano para que el cliente no pueda cancelar.
  const rN3 = req(fede.token, 0.017);
  advance(60 * 60_000);
  await api.makeOffer(otro.token, rN3.id, { price: 18000, arrivalAt: min(30), note: '' });
  const oN3 = offersOf(rN3.id).find((o) => o.status === 'pending')!;
  await api.acceptOffer(fede.token, oN3.id, { price: oN3.price, arrivalAt: oN3.arrivalAt });
  await api.startTrip(otro.token, rN3.id);
  advance(oN3.arrivalAt - Date.now() + 10 * 60_000);
  await api.markArrived(otro.token, rN3.id);
  await attempt('N18', 'No llega', 'Otro marcó "Llegué" sin GPS: Fede cancela a los 10 min del horario', 'conflict', () => api.releaseProvider(fede.token, rN3.id));
  advance(36 * 60_000);
  await attempt('N19', 'No llega', 'Llegada sin GPS y 46 min del horario: Fede puede cancelar igual', 'ok', () => api.releaseProvider(fede.token, rN3.id));

  /* ---------------- Sesión ---------------- */
  auth.logout(dani.token);
  await attempt('K1', 'Sesión', 'Reusar el token después de cerrar sesión', 'unauthorized', () => api.listNotifications(dani.token));
  await attempt('K2', 'Sesión', 'Restaurar sesión con token mal formado', 'unauthorized', () => auth.restoreSession('../../etc/passwd'));
  advance(8 * 86400000);
  await attempt('K3', 'Sesión', 'Token de Carla después de 8 días (vence a los 7)', 'unauthorized', () => api.listNotifications(carla.token));

  return results;
}

main()
  .then((r) => {
    const fails = r.filter((x) => !x.pass);
    for (const x of r) console.log(`${x.pass ? 'OK  ' : 'FAIL'} [${x.id}] ${x.area} | ${x.attack}\n       esperado: ${x.expected} | obtenido: ${x.got.slice(0, 170)}`);
    console.log(`\n${r.length} casos, ${fails.length} fallidos`);
    process.exit(0);
  })
  .catch((e) => {
    console.error('HARNESS ERROR', e);
    process.exit(1);
  });
