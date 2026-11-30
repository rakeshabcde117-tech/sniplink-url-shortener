import { createClient } from 'redis';
import { env } from './env.js';

export const redis = createClient({
  url: env.REDIS_URL,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 250, 3_000)
  }
});

redis.on('error', (error) => console.error('[redis] client error:', error.message));
redis.on('ready', () => console.info('[redis] ready'));

export async function connectRedis() {
  if (!redis.isOpen) await redis.connect();
  await redis.ping();
}

export async function disconnectRedis() {
  if (redis.isOpen) await redis.quit();
}
