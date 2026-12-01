/** Web build of the offline cache (browser storage); the phone apps use the private SQLite store. */
export const offlineCache = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = globalThis.localStorage?.getItem(`pp.cache.${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    try {
      globalThis.localStorage?.setItem(`pp.cache.${key}`, JSON.stringify(value));
    } catch {
      // Storage full or blocked: no offline copy this time.
    }
  },
  async remove(key: string): Promise<void> {
    try {
      globalThis.localStorage?.removeItem(`pp.cache.${key}`);
    } catch {
      // ignore
    }
  },
};
