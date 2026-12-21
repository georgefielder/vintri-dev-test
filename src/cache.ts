import { createRequire } from 'node:module';
import type { BeerSummary } from './types.js';

interface MemoryCacheInstance {
  get(key: string): unknown;
  put(key: string, value: unknown, time?: number): unknown;
  clear(): void;
}

const require = createRequire(import.meta.url);
const memoryCacheModule = require('memory-cache') as {
  Cache: new () => MemoryCacheInstance;
};

/** Thin, typed wrapper around the memory-cache module (Task 5). */
export class BeerCache {
  private readonly cache: MemoryCacheInstance;

  constructor(private readonly ttlMs: number) {
    this.cache = new memoryCacheModule.Cache();
  }

  get(key: string): BeerSummary[] | undefined {
    const value = this.cache.get(key);
    return value === null || value === undefined ? undefined : (value as BeerSummary[]);
  }

  put(key: string, value: BeerSummary[]): void {
    this.cache.put(key, value, this.ttlMs);
  }

  clear(): void {
    this.cache.clear();
  }
}

/**
 * Cache keys are normalised so "Punk", "punk" and "  PUNK  " share one entry.
 */
export function beerCacheKey(name: string): string {
  const normalized = name.trim().replace(/\s+/g, ' ').toLowerCase();
  return `beers:${normalized}`;
}
