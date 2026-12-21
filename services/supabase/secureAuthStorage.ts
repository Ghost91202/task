export interface KeyValueStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

const DEFAULT_CHUNK_SIZE = 1800;

export function sanitizeSecureKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function splitIntoChunks(value: string, chunkSize: number): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += chunkSize) {
    chunks.push(value.slice(i, i + chunkSize));
  }
  return chunks.length > 0 ? chunks : [''];
}

export interface MigratingSecureStorageOptions {
  secure: KeyValueStorage;
  legacy: KeyValueStorage;
  chunkSize?: number;
}

/**
 * Stores Supabase auth tokens encrypted via SecureStore (Android Keystore / iOS Keychain)
 * with chunking for large JWT/session payloads and one-time migration from AsyncStorage.
 */
export function createMigratingSecureStorage({
  secure,
  legacy,
  chunkSize = DEFAULT_CHUNK_SIZE,
}: MigratingSecureStorageOptions): KeyValueStorage {
  const manifestKey = (base: string) => `${base}__chunks`;
  const chunkKey = (base: string, index: number) => `${base}__chunk_${index}`;

  async function readFromSecure(base: string): Promise<string | null> {
    const rawCount = await secure.getItem(manifestKey(base));
    if (rawCount !== null) {
      const count = Number(rawCount);
      if (!Number.isInteger(count) || count <= 0) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const part = await secure.getItem(chunkKey(base, i));
        if (part === null) return null;
        parts.push(part);
      }
      return parts.join('');
    }
    return secure.getItem(base);
  }

  async function clearSecure(base: string): Promise<void> {
    const rawCount = await secure.getItem(manifestKey(base));
    if (rawCount !== null) {
      const count = Number(rawCount);
      if (Number.isInteger(count) && count > 0) {
        await Promise.all(
          Array.from({ length: count }, (_, i) => secure.removeItem(chunkKey(base, i))),
        );
      }
      await secure.removeItem(manifestKey(base));
    }
    await secure.removeItem(base);
  }

  async function writeToSecure(base: string, value: string): Promise<void> {
    await clearSecure(base);
    if (value.length <= chunkSize) {
      await secure.setItem(base, value);
      return;
    }
    const chunks = splitIntoChunks(value, chunkSize);
    for (let i = 0; i < chunks.length; i++) {
      await secure.setItem(chunkKey(base, i), chunks[i]);
    }
    await secure.setItem(manifestKey(base), String(chunks.length));
  }

  return {
    async getItem(key: string): Promise<string | null> {
      const base = sanitizeSecureKey(key);
      const secureValue = await readFromSecure(base);
      if (secureValue !== null) return secureValue;

      const legacyValue = await legacy.getItem(key);
      if (legacyValue === null) return null;

      try {
        await writeToSecure(base, legacyValue);
        await legacy.removeItem(key);
      } catch {
        // Return the legacy value so existing sessions remain usable if migration fails.
      }
      return legacyValue;
    },

    async setItem(key: string, value: string): Promise<void> {
      const base = sanitizeSecureKey(key);
      await writeToSecure(base, value);
      await legacy.removeItem(key).catch(() => {});
    },

    async removeItem(key: string): Promise<void> {
      const base = sanitizeSecureKey(key);
      await clearSecure(base);
      await legacy.removeItem(key).catch(() => {});
    },
  };
}
