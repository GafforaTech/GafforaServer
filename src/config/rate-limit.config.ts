import { createClient } from 'redis';
import { RedisStore } from 'rate-limit-redis';
import { rateLimit, type Options } from 'express-rate-limit';
import { env } from './env.config.js';
import { logger } from '../utils/logger.util.js';
// express-rate-limit invokes init when middleware is constructed. Defer Redis
// commands until bootstrap has connected, keeping app imports infrastructure-free.
export class DeferredRedisStore extends RedisStore {
  private configuration: Options | undefined;
  override async init(options: Options) {
    this.configuration = options;
  }
  async initialize() {
    if (this.configuration) await super.init(this.configuration);
  }
}
const stores: DeferredRedisStore[] = [];
let redis: ReturnType<typeof createClient> | undefined;
export async function connectRateLimitStore() {
  if (!env.REDIS_URL) return;
  if (!redis) {
    redis = createClient({
      url: env.REDIS_URL,
      socket: { connectTimeout: 5000, reconnectStrategy: false },
    });
    redis.on('error', () => logger.error('Redis connection failed'));
  }
  if (!redis.isOpen) await redis.connect();
  await Promise.all(stores.map((store) => store.initialize()));
}
export async function disconnectRateLimitStore() {
  if (redis?.isOpen) await redis.quit();
}
export function rateLimitReady() {
  return !env.REDIS_URL || Boolean(redis?.isReady);
}
export function limiter(prefix: string, max: number, windowMs: number) {
  const store = env.REDIS_URL
    ? new DeferredRedisStore({
        prefix: `gaffora:${prefix}:`,
        sendCommand: async (...args: string[]) => {
          if (!redis?.isReady) throw new Error('Rate limit store unavailable');
          return redis.sendCommand(args);
        },
      })
    : undefined;
  if (store) stores.push(store);
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: 'Too many requests; retry later',
        code: 'RATE_LIMITED',
        errors: [],
      });
    },
  });
}
