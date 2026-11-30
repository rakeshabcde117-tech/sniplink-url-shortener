import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGO_URI: z.string().default('mongodb://127.0.0.1:27017/sniplink'),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  JWT_SECRET: z.string().min(32).default('dev-only-change-this-secret-before-deploying-123456'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:8080'),
  FRONTEND_ORIGIN: z.string().default('http://localhost:5173,http://localhost:8080'),
  IP_HASH_SALT: z.string().min(16).default('dev-only-change-this-ip-hash-salt'),
  TRUST_PROXY: z.preprocess((value) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  }, z.boolean()).default(false),
  REDIRECT_CACHE_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  CLICK_STREAM: z.string().default('sniplink:click-events'),
  CLICK_STREAM_MAXLEN: z.coerce.number().int().min(1000).max(5_000_000).default(100_000),
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(180),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(12),
  CREATE_IP_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  CREATE_USER_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  REDIRECT_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(900)
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production' && (parsed.data.JWT_SECRET.startsWith('dev-only') || parsed.data.JWT_SECRET.startsWith('replace-this') || (parsed.data.IP_HASH_SALT.startsWith('replace-this') || parsed.data.IP_HASH_SALT.startsWith('dev-only')))) {
  console.error('Production requires unique JWT_SECRET and IP_HASH_SALT values in .env.');
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
export const allowedOrigins = env.FRONTEND_ORIGIN.split(',').map((value) => value.trim()).filter(Boolean);
