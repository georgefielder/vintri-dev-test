export interface Config {
  nodeEnv: string;
  host: string;
  port: number;
  punkApiBaseUrl: string;
  punkApiTimeoutMs: number;
  punkApiPerPage: number;
  cacheTtlMs: number;
  catalogueCacheTtlMs: number;
  dbPath: string;
  webDistPath: string;
  corsOrigins: string[];
}

interface IntOptions {
  min?: number;
  max?: number;
}

function readInt(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  options: IntOptions = {},
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;

  const value = Number(raw);
  const min = options.min ?? 0;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(
      `Invalid ${name}: expected an integer between ${min} and ${max}, got ${JSON.stringify(raw)}`,
    );
  }
  return value;
}

/** Comma-separated list; blank entries are dropped so "a, ,b" reads as ["a", "b"]. */
function readList(env: NodeJS.ProcessEnv, name: string): string[] {
  const raw = env[name];
  if (raw === undefined) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    nodeEnv: env.NODE_ENV ?? 'development',
    host: env.HOST ?? '127.0.0.1',
    port: readInt(env, 'PORT', 3000, { min: 1, max: 65535 }),
    punkApiBaseUrl: env.PUNK_API_BASE_URL ?? 'https://punkapi.dev/api/v3',
    punkApiTimeoutMs: readInt(env, 'PUNK_API_TIMEOUT_MS', 8_000, { min: 100 }),
    punkApiPerPage: readInt(env, 'PUNK_API_PER_PAGE', 80, { min: 10, max: 80 }),
    cacheTtlMs: readInt(env, 'CACHE_TTL_MS', 300_000, { min: 1 }),
    catalogueCacheTtlMs: readInt(env, 'CATALOGUE_CACHE_TTL_MS', 600_000, { min: 1 }),
    dbPath: env.DB_PATH ?? './data/beer-ratings.sqlite',
    webDistPath: env.WEB_DIST_PATH ?? './web/dist',
    corsOrigins: readList(env, 'CORS_ORIGINS'),
  };
}
