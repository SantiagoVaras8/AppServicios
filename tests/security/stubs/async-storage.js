const store = new Map();
const AsyncStorage = {
  async getItem(k) { return store.has(k) ? store.get(k) : null; },
  async setItem(k, v) { store.set(k, String(v)); },
  async removeItem(k) { store.delete(k); },
  async getAllKeys() { return [...store.keys()]; },
  async multiRemove(keys) { keys.forEach((k) => store.delete(k)); },
  async multiSet(pairs) { pairs.forEach(([k, v]) => store.set(k, String(v))); },
  async multiGet(keys) { return keys.map((k) => [k, store.has(k) ? store.get(k) : null]); },
  __store: store,
};
export default AsyncStorage;
