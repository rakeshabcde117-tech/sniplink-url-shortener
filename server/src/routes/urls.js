import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Url } from '../models/Url.js';
import { Click } from '../models/Click.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createIpLimiter, createUserLimiter } from '../middleware/rateLimit.js';
import { cacheUrl, invalidateUrlCache } from '../services/urlCache.js';
import { generateShortCode } from '../utils/base62.js';
import { isValidAlias, normalizeAndValidateUrl } from '../utils/urlValidation.js';
import { makeDailySeries } from '../utils/analytics.js';

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  url: z.string().min(1).max(2048),
  customAlias: z.string().trim().max(32).optional().or(z.literal('')),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional()
});

function mapUrl(doc) {
  return {
    id: String(doc._id),
    originalUrl: doc.originalUrl,
    shortCode: doc.shortCode,
    shortUrl: `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/r/${doc.shortCode}`,
    isCustomAlias: doc.isCustomAlias,
    expiresAt: doc.expiresAt,
    isExpired: Boolean(doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()),
    clickCount: doc.clickCount,
    createdAt: doc.createdAt
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const filter = { owner: req.user.id };
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { originalUrl: { $regex: escaped, $options: 'i' } },
      { shortCode: { $regex: escaped, $options: 'i' } }
    ];
  }
  const docs = await Url.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  return res.json({ urls: docs.map(mapUrl) });
}));

router.post('/', createIpLimiter, createUserLimiter, asyncHandler(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Review the link details and try again.', details: parsed.error.flatten().fieldErrors });

  let originalUrl;
  try {
    originalUrl = normalizeAndValidateUrl(parsed.data.url);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const alias = parsed.data.customAlias?.trim() || null;
  if (alias && !isValidAlias(alias)) {
    return res.status(400).json({ error: 'Custom aliases must be 3–32 characters and use letters, numbers, _ or -.' });
  }

  const expiresAt = parsed.data.expiresInDays
    ? new Date(Date.now() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  const attempts = alias ? 1 : 6;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const shortCode = alias || generateShortCode(6);
    try {
      const created = await Url.create({
        owner: req.user.id, originalUrl, shortCode,
        isCustomAlias: Boolean(alias), expiresAt
      });
      try { await cacheUrl(created.toObject()); }
      catch (cacheError) { console.error('[cache] URL created but cache warm failed:', cacheError.message); }
      return res.status(201).json({ url: mapUrl(created) });
    } catch (error) {
      if (error.code === 11000) {
        if (alias) return res.status(409).json({ error: 'That custom alias is already in use. Try another one.' });
        continue;
      }
      throw error;
    }
  }
  return res.status(503).json({ error: 'Could not allocate a short code. Please try again.' });
}));

router.get('/:id/analytics', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid link identifier.' });
  const link = await Url.findOne({ _id: req.params.id, owner: req.user.id }).lean();
  if (!link) return res.status(404).json({ error: 'Link not found.' });

  const allowedRanges = { '7d': 7, '30d': 30, '90d': 90 };
  const range = typeof req.query.range === 'string' && allowedRanges[req.query.range] ? req.query.range : '7d';
  const days = allowedRanges[range];
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const match = { urlId: link._id, clickedAt: { $gte: from } };

  const [dailyRows, referrers, devices, browsers, rangeTotal] = await Promise.all([
    Click.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$clickedAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]),
    Click.aggregate([{ $match: match }, { $group: { _id: '$referrerHost', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 6 }]),
    Click.aggregate([{ $match: match }, { $group: { _id: '$device', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Click.aggregate([{ $match: match }, { $group: { _id: '$browser', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Click.countDocuments(match)
  ]);

  return res.json({
    link: mapUrl(link), range,
    totalClicks: rangeTotal,
    allTimeClicks: link.clickCount,
    daily: makeDailySeries(dailyRows, days),
    referrers: referrers.map((item) => ({ name: item._id || 'Direct', clicks: item.count })),
    devices: devices.map((item) => ({ name: item._id || 'Unknown', clicks: item.count })),
    browsers: browsers.map((item) => ({ name: item._id || 'Other', clicks: item.count }))
  });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid link identifier.' });
  const deleted = await Url.findOneAndDelete({ _id: req.params.id, owner: req.user.id });
  if (!deleted) return res.status(404).json({ error: 'Link not found.' });
  await invalidateUrlCache(deleted.shortCode);
  return res.status(204).send();
}));

router.get('/overview/summary', asyncHandler(async (req, res) => {
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [urlStats, clickStats, dailyRows] = await Promise.all([
    Url.aggregate([
      { $match: { owner: ownerId } },
      { $group: {
        _id: null,
        totalLinks: { $sum: 1 },
        totalClicks: { $sum: '$clickCount' },
        activeLinks: { $sum: { $cond: [{ $or: [{ $eq: ['$expiresAt', null] }, { $gt: ['$expiresAt', new Date()] }] }, 1, 0] } }
      } }
    ]),
    Click.countDocuments({ ownerId, clickedAt: { $gte: since } }),
    Click.aggregate([
      { $match: { ownerId, clickedAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$clickedAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ])
  ]);
  const stats = urlStats[0] || { totalLinks: 0, totalClicks: 0, activeLinks: 0 };
  return res.json({
    stats: {
      totalLinks: stats.totalLinks,
      totalClicks: stats.totalClicks,
      activeLinks: stats.activeLinks,
      clicksLast7Days: clickStats
    },
    daily: makeDailySeries(dailyRows, 7)
  });
}));

export default router;
