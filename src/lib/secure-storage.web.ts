/**
 * En web (solo vista previa de la demo) no hay llavero del sistema.
 * Se usa sessionStorage: la sesión se pierde al cerrar la pestaña.
 */
const store = typeof window !== 'undefined' ? window.sessionStorage : undefined;

export const secureStorage = {
  get: async (key: string) => store?.getItem(key) ?? null,
  set: async (key: string, value: string) => store?.setItem(key, value),
  remove: async (key: string) => store?.removeItem(key),
};
