import { createMemoryCache, type MemoryCache } from './memoryCache.js';
import type { BeerSummary } from './types.js';

/** Task 5's search cache: a typed memory-cache instance with its own TTL. */
export class BeerCache {
  private readonly cache: MemoryCache<BeerSummary[]>;

  constructor(ttlMs: number) {
    this.cache = createMemoryCache<BeerSummary[]>(ttlMs);
  }

  get(key: string): BeerSummary[] | undefined {
    return this.cache.get(key);
  }

  put(key: string, value: BeerSummary[]): void {
    this.cache.put(key, value);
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
