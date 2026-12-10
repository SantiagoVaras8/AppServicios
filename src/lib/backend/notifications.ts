import { randomId } from '@/lib/crypto';
import type { AppNotification, NotificationKind } from '@/lib/types';

import { requireActor } from './auth';
import { db } from './db';

/**
 * Notificaciones in-app. Representan las push del producto final:
 * en producción, `pushNotification` además enviaría la push (Expo Push / FCM / APNs).
 */
export function pushNotification(
  userId: string,
  data: { kind: NotificationKind; title: string; body: string; requestId: string },
) {
  const notification: AppNotification = {
    id: randomId(),
    userId,
    ...data,
    read: false,
    createdAt: Date.now(),
  };
  db.write((s) => {
    s.notifications[notification.id] = notification;
  });
  return notification;
}

export function listNotifications(token: string | null) {
  const actor = requireActor(token);
  return Object.values(db.read().notifications)
    .filter((n) => n.userId === actor.id)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function markNotificationsRead(token: string | null, filter: { requestId?: string; ids?: string[] }) {
  const actor = requireActor(token);
  const ids = filter.ids ? new Set(filter.ids) : null;
  const pending = Object.values(db.read().notifications).filter(
    (n) =>
      n.userId === actor.id &&
      !n.read &&
      (!filter.requestId || n.requestId === filter.requestId) &&
      (!ids || ids.has(n.id)),
  );
  if (!pending.length) return;
  db.write((s) => {
    for (const n of pending) s.notifications[n.id].read = true;
  });
}
