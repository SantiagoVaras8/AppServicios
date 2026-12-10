import * as SecureStore from 'expo-secure-store';

/** Guarda secretos (token de sesión) en el llavero del sistema (Keychain / Keystore). */
export const secureStorage = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
