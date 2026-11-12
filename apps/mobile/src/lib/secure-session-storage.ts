import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';

/**
 * Encrypted session storage (SECURITY_PLAN.md §2, §5).
 * Supabase sessions are larger than the Keychain/Keystore comfortably holds, so we:
 *   • keep a random AES-256 key in SecureStore (iOS Keychain / Android Keystore), and
 *   • store the AES-GCM-encrypted session in the app's private SQLite key-value store.
 * Without the device-protected key, the stored blob is unreadable.
 */
const KEY_NAME = 'pp.session.key.v1';

let cachedKey: Promise<AESEncryptionKey> | null = null;

async function getKey(): Promise<AESEncryptionKey> {
  cachedKey ??= (async () => {
    const existing = await SecureStore.getItemAsync(KEY_NAME);
    if (existing) return AESEncryptionKey.import(existing, 'base64');
    const key = await AESEncryptionKey.generate();
    await SecureStore.setItemAsync(KEY_NAME, await key.encoded('base64'), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
    return key;
  })();
  return cachedKey;
}

const toB64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};
const fromBytes = (b: Uint8Array) => new TextDecoder().decode(b);

export const secureSessionStorage = {
  async getItem(name: string): Promise<string | null> {
    const blob = await Storage.getItemAsync(name);
    if (!blob) return null;
    try {
      const plain = await aesDecryptAsync(AESSealedData.fromCombined(blob), await getKey());
      return fromBytes(plain);
    } catch {
      // Corrupt or key lost (e.g. app reinstalled): treat as signed out.
      await Storage.removeItemAsync(name);
      return null;
    }
  },
  async setItem(name: string, value: string): Promise<void> {
    const sealed = await aesEncryptAsync(toB64(value), await getKey());
    await Storage.setItemAsync(name, await sealed.combined('base64'));
  },
  async removeItem(name: string): Promise<void> {
    await Storage.removeItemAsync(name);
  },
};
