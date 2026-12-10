import { useSyncExternalStore } from 'react';

/**
 * Estado del envío de ubicación en vivo del prestador (lo maneja <LiveLocationSharer />).
 * Vive fuera de React para que cualquier pantalla pueda mostrarlo o pedir un reintento.
 */
export type LiveSharingStatus = 'idle' | 'starting' | 'active' | 'no_permission' | 'error';

type State = { status: LiveSharingStatus; attempt: number };

let state: State = { status: 'idle', attempt: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const liveSharing = {
  get: () => state,
  setStatus(status: LiveSharingStatus) {
    if (state.status === status) return;
    state = { ...state, status };
    emit();
  },
  /** Vuelve a intentar (por ejemplo, después de que el usuario dio el permiso). */
  retry() {
    state = { ...state, attempt: state.attempt + 1 };
    emit();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useLiveSharing() {
  return useSyncExternalStore(liveSharing.subscribe, liveSharing.get, liveSharing.get);
}
