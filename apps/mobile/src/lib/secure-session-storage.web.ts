/**
 * Web build only (used to preview and smoke-test the app's screens in a browser — the real
 * website is the Next.js app). Browsers have no Keychain/Keystore, so the session lives in
 * sessionStorage and disappears when the tab closes. The iOS/Android builds use
 * secure-session-storage.ts (encrypted, device-protected key).
 */
export const secureSessionStorage = {
  async getItem(name: string): Promise<string | null> {
    try {
      return globalThis.sessionStorage?.getItem(name) ?? null;
    } catch {
      return null;
    }
  },
  async setItem(name: string, value: string): Promise<void> {
    try {
      globalThis.sessionStorage?.setItem(name, value);
    } catch {
      // Storage unavailable (private mode): the session lasts for this page only.
    }
  },
  async removeItem(name: string): Promise<void> {
    try {
      globalThis.sessionStorage?.removeItem(name);
    } catch {
      // ignore
    }
  },
};
