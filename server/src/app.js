import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { allowedOrigins } from './config/env.js';
import authRoutes from './routes/auth.js';
import urlRoutes from './routes/urls.js';
import redirectRoutes from './routes/redirect.js';
import { apiIpLimiter } from './middleware/rateLimit.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { redis } from './config/redis.js';
import mongoose from 'mongoose';

export const app = express();
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  },
  credentials: false
}));
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

app.get('/api/health', async (req, res) => {
  const mongoReady = mongoose.connection.readyState === 1;
  let redisReady = false;
  try { redisReady = redis.isReady && (await redis.ping()) === 'PONG'; } catch { redisReady = false; }
  const healthy = mongoReady && redisReady;
  return res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    services: { mongodb: mongoReady ? 'up' : 'down', redis: redisReady ? 'up' : 'down' }
  });
});

app.use('/api', apiIpLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/urls', urlRoutes);
app.use('/r', redirectRoutes);
app.use(notFoundHandler);
app.use(errorHandler);
