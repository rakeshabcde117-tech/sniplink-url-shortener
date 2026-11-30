import { redis } from '../config/redis.js';
import { env } from '../config/env.js';

const CACHE_PREFIX = 'sniplink:url:v1:';

export async function getCachedUrl(shortCode) {
  const cached = await redis.get(`${CACHE_PREFIX}${shortCode}`);
  if (!cached) return null;
  try {
    return JSON.parse(cached);
  } catch {
    await redis.del(`${CACHE_PREFIX}${shortCode}`);
    return null;
  }
}

export async function cacheUrl(url) {
  const now = Date.now();
  let ttl = env.REDIRECT_CACHE_TTL_SECONDS;
  if (url.expiresAt) {
    const remaining = Math.floor((new Date(url.expiresAt).getTime() - now) / 1000);
    if (remaining <= 0) return;
    ttl = Math.min(ttl, remaining);
  }
  const value = {
    id: String(url._id ?? url.id),
    ownerId: String(url.owner),
    originalUrl: url.originalUrl,
    expiresAt: url.expiresAt ? new Date(url.expiresAt).toISOString() : null,
    isActive: url.isActive !== false
  };
  await redis.set(`${CACHE_PREFIX}${url.shortCode}`, JSON.stringify(value), { EX: Math.max(1, ttl) });
}

export async function invalidateUrlCache(shortCode) {
  await redis.del(`${CACHE_PREFIX}${shortCode}`);
}
