import os from 'node:os';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { connectRedis, disconnectRedis, redis } from '../config/redis.js';
import { env } from '../config/env.js';
import { Click } from '../models/Click.js';
import { Url } from '../models/Url.js';

const GROUP = 'sniplink-analytics-v1';
const CONSUMER = `${os.hostname()}-${process.pid}`;
let stopping = false;

async function ensureConsumerGroup() {
  try {
    await redis.xGroupCreate(env.CLICK_STREAM, GROUP, '0', { MKSTREAM: true });
  } catch (error) {
    if (!String(error.message).includes('BUSYGROUP')) throw error;
  }
}

async function persistMessages(messages) {
  if (!messages?.length) return;
  const operations = [];
  const validIds = [];
  const touchedUrlIds = new Set();

  for (const message of messages) {
    const fields = message.message;
    if (!mongoose.isValidObjectId(fields.linkId) || !mongoose.isValidObjectId(fields.ownerId)) {
      validIds.push(message.id);
      continue;
    }
    const clickedAt = new Date(fields.clickedAt);
    if (Number.isNaN(clickedAt.getTime())) {
      validIds.push(message.id);
      continue;
    }
    const click = {
      eventId: message.id,
      urlId: fields.linkId,
      ownerId: fields.ownerId,
      clickedAt,
      referrerHost: fields.referrerHost || 'Direct',
      device: fields.device || 'Unknown',
      browser: fields.browser || 'Other',
      os: fields.os || 'Other',
      ipHash: fields.ipHash || 'unavailable'
    };
    operations.push({ updateOne: { filter: { eventId: message.id }, update: { $setOnInsert: click }, upsert: true } });
    touchedUrlIds.add(fields.linkId);
    validIds.push(message.id);
  }

  if (operations.length) {
    // Upsert by stream ID: replaying a pending event cannot create a duplicate click.
    await Click.bulkWrite(operations, { ordered: false });

    // Reconcile denormalized counters from persisted events. $max prevents a stale
    // aggregate from a concurrent worker from moving a counter backwards. This also
    // repairs a crash after the click upsert but before the counter update.
    const objectIds = [...touchedUrlIds].map((id) => new mongoose.Types.ObjectId(id));
    const counts = await Click.aggregate([
      { $match: { urlId: { $in: objectIds } } },
      { $group: { _id: '$urlId', count: { $sum: 1 } } }
    ]);
    const countByUrlId = new Map(counts.map((item) => [String(item._id), item.count]));
    await Url.bulkWrite([...touchedUrlIds].map((id) => ({
      updateOne: {
        filter: { _id: new mongoose.Types.ObjectId(id) },
        update: { $max: { clickCount: countByUrlId.get(id) || 0 } }
      }
    })), { ordered: false });
  }

  if (validIds.length) await redis.xAck(env.CLICK_STREAM, GROUP, validIds);
}

async function readNewMessages() {
  const streams = await redis.xReadGroup(GROUP, CONSUMER,
    [{ key: env.CLICK_STREAM, id: '>' }], { COUNT: 100, BLOCK: 5_000 });
  return streams?.flatMap((stream) => stream.messages) ?? [];
}

async function reclaimPendingMessages() {
  // Recover messages left pending after a worker crash. Requires Redis 6.2+.
  try {
    const claimed = await redis.xAutoClaim(env.CLICK_STREAM, GROUP, CONSUMER, 60_000, '0-0', { COUNT: 100 });
    return claimed.messages ?? [];
  } catch (error) {
    console.warn('[worker] pending-message recovery unavailable:', error.message);
    return [];
  }
}

async function run() {
  await connectDatabase();
  await connectRedis();
  await ensureConsumerGroup();
  console.info(`[worker] consuming ${env.CLICK_STREAM} as ${CONSUMER}`);

  let lastRecovery = 0;
  while (!stopping) {
    try {
      if (Date.now() - lastRecovery > 30_000) {
        const pending = await reclaimPendingMessages();
        if (pending.length) await persistMessages(pending);
        lastRecovery = Date.now();
      }
      const messages = await readNewMessages();
      if (messages.length) await persistMessages(messages);
    } catch (error) {
      console.error('[worker] batch processing failed; messages will be retried:', error);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.info(`[worker] received ${signal}; stopping`);
  await Promise.allSettled([disconnectRedis(), disconnectDatabase()]);
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

run().catch(async (error) => {
  console.error('[worker] fatal startup error:', error);
  await Promise.allSettled([disconnectRedis(), disconnectDatabase()]);
  process.exit(1);
});
