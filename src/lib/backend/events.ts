import type { Message, Offer, ServiceRequest, UserRecord } from '@/lib/types';

/**
 * Eventos del backend. En producción serían triggers de la base de datos
 * o funciones del servidor (p. ej. enviar push a los prestadores del rubro).
 * En la demo los escucha el simulador para generar respuestas de otros usuarios.
 */
type EventMap = {
  requestCreated: { request: ServiceRequest };
  offerCreated: { offer: Offer; request: ServiceRequest };
  offerAccepted: { offer: Offer; request: ServiceRequest };
  messageSent: { message: Message; request: ServiceRequest };
  profileUpdated: { user: UserRecord };
  /** El prestador tocó "Iniciar viaje" */
  tripStarted: { request: ServiceRequest };
  /** No salió a tiempo: se avisó a ambos que se reprograma */
  lateNotice: { request: ServiceRequest };
  arrivalRescheduled: { request: ServiceRequest; offer: Offer };
  /** El cliente canceló con el prestador y el pedido vuelve a recibir ofertas */
  requestReopened: { request: ServiceRequest; releasedProviderId: string };
};

type Handler<K extends keyof EventMap> = (payload: EventMap[K]) => void;

const handlers: { [K in keyof EventMap]?: Set<Handler<K>> } = {};

export const events = {
  on<K extends keyof EventMap>(event: K, handler: Handler<K>) {
    const existing = handlers[event] as Set<Handler<K>> | undefined;
    const set = existing ?? new Set<Handler<K>>();
    if (!existing) (handlers as Record<string, unknown>)[event] = set;
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  },
  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]) {
    const set = handlers[event] as Set<Handler<K>> | undefined;
    set?.forEach((h) => {
      try {
        h(payload);
      } catch (e) {
        console.warn(`[events] ${event}`, e);
      }
    });
  },
};
