import { createRequire } from 'node:module';

interface MemoryCacheInstance {
  get(key: string): unknown;
  put(key: string, value: unknown, time?: number): unknown;
  clear(): void;
}

const require = createRequire(import.meta.url);
const memoryCacheModule = require('memory-cache') as {
  Cache: new () => MemoryCacheInstance;
};

export interface MemoryCache<T> {
  get(key: string): T | undefined;
  put(key: string, value: T): void;
  clear(): void;
}

/**
 * Typed wrapper around memory-cache, one instance per call: the module's own
 * default instance is a shared singleton and would leak entries between the
 * search cache, the catalogue cache and the tests.
 */
export function createMemoryCache<T>(ttlMs: number): MemoryCache<T> {
  const cache = new memoryCacheModule.Cache();

  return {
    get(key) {
      const value = cache.get(key);
      return value === null || value === undefined ? undefined : (value as T);
    },

    put(key, value) {
      cache.put(key, value, ttlMs);
    },

    clear() {
      cache.clear();
    },
  };
}
