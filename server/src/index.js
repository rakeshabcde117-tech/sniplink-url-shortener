import { app } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { connectRedis, disconnectRedis } from './config/redis.js';

let server;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`[api] received ${signal}; shutting down`);
  if (server) await new Promise((resolve) => server.close(resolve));
  await Promise.allSettled([disconnectRedis(), disconnectDatabase()]);
  process.exit(0);
}

async function start() {
  await connectDatabase();
  await connectRedis();
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);
  server = app.listen(env.PORT, '0.0.0.0', () => {
    console.info(`[api] listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch(async (error) => {
  console.error('[api] startup failed:', error);
  await Promise.allSettled([disconnectRedis(), disconnectDatabase()]);
  process.exit(1);
});
