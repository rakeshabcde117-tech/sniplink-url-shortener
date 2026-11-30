import { Router } from 'express';
import { Url } from '../models/Url.js';
import { env } from '../config/env.js';
import { redis } from '../config/redis.js';
import { getCachedUrl, cacheUrl, invalidateUrlCache } from '../services/urlCache.js';
import { redirectIpLimiter } from '../middleware/rateLimit.js';
import { getReferrerHost, hashIp, parseUserAgent } from '../utils/analytics.js';

const router = Router();

router.get('/:code', redirectIpLimiter, async (req, res) => {
  const shortCode = req.params.code;
  let destination;
  let cached = false;

  try {
    let value = null;
    try { value = await getCachedUrl(shortCode); }
    catch (cacheError) { console.error('[cache] read failed; falling back to MongoDB:', cacheError.message); }
    if (value) {
      cached = true;
      if (value.isActive === false || (value.expiresAt && new Date(value.expiresAt).getTime() <= Date.now())) {
        try { await invalidateUrlCache(shortCode); } catch (cacheError) { console.error('[cache] invalidation failed:', cacheError.message); }
        return res.status(410).send('This short link has expired or is no longer active.');
      }
      destination = value;
    } else {
      const url = await Url.findOne({ shortCode, isActive: true }).lean();
      if (!url) return res.status(404).send('This short link does not exist.');
      if (url.expiresAt && new Date(url.expiresAt).getTime() <= Date.now()) {
        try { await invalidateUrlCache(shortCode); } catch (cacheError) { console.error('[cache] invalidation failed:', cacheError.message); }
        return res.status(410).send('This short link has expired.');
      }
      destination = {
        id: String(url._id), ownerId: String(url.owner),
        originalUrl: url.originalUrl, expiresAt: url.expiresAt, isActive: url.isActive
      };
      try { await cacheUrl({ ...url, _id: url._id }); }
      catch (cacheError) { console.error('[cache] warm failed; continuing redirect:', cacheError.message); }
    }

    const ua = req.get('user-agent') || '';
    const parsedUa = parseUserAgent(ua);
    const event = {
      linkId: destination.id,
      ownerId: destination.ownerId,
      clickedAt: new Date().toISOString(),
      referrerHost: getReferrerHost(req.get('referer')),
      device: parsedUa.device,
      browser: parsedUa.browser,
      os: parsedUa.os,
      ipHash: hashIp(req.ip, env.IP_HASH_SALT)
    };

    // Queue the click in Redis Streams. Analytics persistence is handled by a consumer worker.
    // Redirects still succeed if the analytics queue is temporarily unavailable.
    try {
      const streamFields = Object.entries(event).flatMap(([key, value]) => [key, String(value)]);
      await redis.sendCommand([
        'XADD', env.CLICK_STREAM, 'MAXLEN', '~', String(env.CLICK_STREAM_MAXLEN), '*', ...streamFields
      ]);
    } catch (queueError) {
      console.error('[analytics] could not enqueue click:', queueError.message);
    }

    res.setHeader('X-SnipLink-Cache', cached ? 'HIT' : 'MISS');
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, destination.originalUrl);
  } catch (error) {
    console.error('[redirect] failed:', error);
    return res.status(503).send('The redirect service is temporarily unavailable. Please try again.');
  }
});

export default router;
