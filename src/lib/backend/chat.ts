import { randomId } from '@/lib/crypto';
import { firstName } from '@/lib/format';
import type { Message, PublicProfile, ServiceRequest, UserRecord } from '@/lib/types';
import { cleanText, validateMessage } from '@/lib/validation';

import { requireMember as requireActor, toPublicProfile } from './auth';
import { db, getById } from './db';
import { ApiError } from './errors';
import { events } from './events';
import { pushNotification } from './notifications';
import { tripOf } from './trip-plan';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_MESSAGES = 20;

const notFound = () => new ApiError('No encontramos esta conversación.', 'not_found');

/** Solo cliente y prestador elegido, y solo después de aceptar una oferta. */
function getChatRequest(actor: UserRecord, requestId: string): ServiceRequest {
  const request = getById(db.read().requests, requestId);
  if (!request) throw notFound();
  const participant = request.clientId === actor.id || request.providerId === actor.id;
  if (!participant || !request.providerId) throw notFound();
  if (request.status !== 'assigned' && request.status !== 'completed') throw notFound();
  return request;
}

export function addSystemMessage(requestId: string, text: string) {
  const message: Message = { id: randomId(), requestId, senderId: null, text, createdAt: Date.now() };
  db.write((s) => {
    s.messages[message.id] = message;
  });
}

export type Conversation = {
  request: ServiceRequest;
  me: string;
  counterpart: PublicProfile;
  messages: Message[];
  canWrite: boolean;
};

export function getConversation(token: string | null, requestId: string): Conversation {
  const actor = requireActor(token);
  const request = getChatRequest(actor, requestId);
  const counterpartId = request.clientId === actor.id ? request.providerId! : request.clientId;
  const counterpartUser = db.read().users[counterpartId];
  const since = request.trip ? (tripOf(request)?.assignedAt ?? 0) : 0;
  return {
    request,
    me: actor.id,
    counterpart: counterpartUser
      ? toPublicProfile(counterpartUser)
      : { id: counterpartId, name: 'Usuario', isProvider: false, trades: [], jobsDone: 0 },
    // Si el cliente canceló con un prestador anterior, esa conversación no la ve el nuevo.
    messages: Object.values(db.read().messages)
      .filter((m) => m.requestId === requestId && m.createdAt >= since)
      .sort((a, b) => a.createdAt - b.createdAt),
    canWrite: request.status === 'assigned',
  };
}

export function sendMessageAs(actor: UserRecord, requestId: string, text: string) {
  const request = getChatRequest(actor, requestId);
  if (request.status !== 'assigned') throw new ApiError('Esta conversación está cerrada.', 'conflict');
  const error = validateMessage(text);
  if (error) throw new ApiError(error, 'invalid');

  const now = Date.now();
  const recent = Object.values(db.read().messages).filter(
    (m) => m.senderId === actor.id && now - m.createdAt < RATE_WINDOW_MS,
  ).length;
  if (recent >= RATE_MAX_MESSAGES) {
    throw new ApiError('Estás enviando mensajes muy rápido. Esperá un momento.', 'rate_limited');
  }

  const message: Message = {
    id: randomId(),
    requestId,
    senderId: actor.id,
    text: cleanText(text),
    createdAt: now,
  };
  db.write((s) => {
    s.messages[message.id] = message;
  });

  const counterpartId = request.clientId === actor.id ? request.providerId! : request.clientId;
  pushNotification(counterpartId, {
    kind: 'new_message',
    title: `Mensaje de ${firstName(actor.name)}`,
    body: message.text.length > 80 ? `${message.text.slice(0, 80)}…` : message.text,
    requestId,
  });
  events.emit('messageSent', { message, request });
  return message;
}

export function sendMessage(token: string | null, requestId: string, text: string) {
  return sendMessageAs(requireActor(token), requestId, text);
}
