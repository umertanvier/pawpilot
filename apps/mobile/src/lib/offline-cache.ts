import Storage from 'expo-sqlite/kv-store';

/**
 * Small JSON cache kept in the app's private storage on this phone — used so the Emergency Pet
 * Card opens with no connection (M15). Holds only what the person could already see.
 */
export const offlineCache = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await Storage.getItem(`pp.cache.${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    try {
      await Storage.setItem(`pp.cache.${key}`, JSON.stringify(value));
    } catch {
      // A full or unavailable store only means no offline copy this time.
    }
  },
  async remove(key: string): Promise<void> {
    await Storage.removeItem(`pp.cache.${key}`).catch(() => {});
  },
};
