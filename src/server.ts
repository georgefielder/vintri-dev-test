import { createApp } from './app.js';
import { BeerCache } from './cache.js';
import { createCatalogueService } from './catalogue.js';
import { loadConfig } from './config.js';
import { createPunkApiClient } from './punkapi.js';
import { createSqliteStore } from './store.js';

const config = loadConfig();
const store = createSqliteStore(config.dbPath);
const punkApi = createPunkApiClient({
  baseUrl: config.punkApiBaseUrl,
  timeoutMs: config.punkApiTimeoutMs,
  perPage: config.punkApiPerPage,
});
const cache = new BeerCache(config.cacheTtlMs);
const catalogue = createCatalogueService({
  punkApi,
  ttlMs: config.catalogueCacheTtlMs,
});

const app = createApp({
  store,
  punkApi,
  cache,
  catalogue,
  webDistPath: config.webDistPath,
  corsOrigins: config.corsOrigins,
});

const server = app.listen(config.port, config.host, () => {
  console.log(
    `vintri-dev-test listening on http://${config.host}:${config.port} (${config.nodeEnv})`,
  );
  console.log(`Punk API base: ${config.punkApiBaseUrl}`);
});

server.on('error', (error) => {
  console.error('Server failed to start:', error);
  process.exitCode = 1;
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    store.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => shutdown(signal));
}
