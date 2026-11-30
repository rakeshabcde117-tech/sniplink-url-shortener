import { randomUUID } from 'node:crypto';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';

// Atomic Redis sorted-set sliding window. The script executes as one Redis operation,
// so requests handled by multiple API replicas share the same limit.
const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local member = ARGV[3]
local limit = tonumber(ARGV[4])
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  redis.call('PEXPIRE', key, window)
  return {0, count, tonumber(oldest[2])}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, count + 1, 0}
`;

export function slidingWindowRateLimit({ keyPrefix, limit, windowMs, keyGenerator }) {
  return async (req, res, next) => {
    const identity = keyGenerator(req);
    const key = `sniplink:rate:${keyPrefix}:${identity}`;
    const now = Date.now();

    try {
      const result = await redis.eval(SLIDING_WINDOW_SCRIPT, {
        keys: [key],
        arguments: [String(now), String(windowMs), `${now}:${randomUUID()}`, String(limit)]
      });
      const [allowed, count, oldestTimestamp] = result.map(Number);
      const remaining = Math.max(0, limit - count);
      res.setHeader('RateLimit-Limit', String(limit));
      res.setHeader('RateLimit-Remaining', String(allowed ? remaining : 0));
      res.setHeader('RateLimit-Policy', `${limit};w=${Math.ceil(windowMs / 1000)}`);

      if (!allowed) {
        const retryAfter = Math.max(1, Math.ceil((oldestTimestamp + windowMs - now) / 1000));
        res.setHeader('Retry-After', String(retryAfter));
        return res.status(429).json({
          error: 'Too many requests. Please slow down and try again.',
          retryAfterSeconds: retryAfter
        });
      }
      return next();
    } catch (error) {
      // Availability-first fallback: a Redis outage should not take down redirects/API traffic.
      // Alert on this log in a production deployment; rate-limit enforcement is degraded.
      console.error('[rate-limit] Redis unavailable; allowing request:', error.message);
      return next();
    }
  };
}

export const apiIpLimiter = slidingWindowRateLimit({
  keyPrefix: 'api-ip', limit: env.API_RATE_LIMIT_PER_MINUTE, windowMs: 60_000, keyGenerator: (req) => req.ip || 'unknown'
});

export const authIpLimiter = slidingWindowRateLimit({
  keyPrefix: 'auth-ip', limit: env.AUTH_RATE_LIMIT_PER_MINUTE, windowMs: 60_000, keyGenerator: (req) => req.ip || 'unknown'
});

export const createIpLimiter = slidingWindowRateLimit({
  keyPrefix: 'create-ip', limit: env.CREATE_IP_RATE_LIMIT_PER_MINUTE, windowMs: 60_000, keyGenerator: (req) => req.ip || 'unknown'
});

export const createUserLimiter = slidingWindowRateLimit({
  keyPrefix: 'create-user', limit: env.CREATE_USER_RATE_LIMIT_PER_MINUTE, windowMs: 60_000, keyGenerator: (req) => req.user?.id || 'anonymous'
});

export const redirectIpLimiter = slidingWindowRateLimit({
  keyPrefix: 'redirect-ip', limit: env.REDIRECT_RATE_LIMIT_PER_MINUTE, windowMs: 60_000, keyGenerator: (req) => req.ip || 'unknown'
});
