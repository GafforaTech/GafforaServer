import { Router } from 'express';
import mongoose from 'mongoose';
import { success } from '../../utils/api-response.util.js';
import { rateLimitReady } from '../../config/rate-limit.config.js';
export const healthRouter = Router();
healthRouter.get('/', (_req, res) => success(res, { status: 'alive' }));
healthRouter.get('/live', (_req, res) => success(res, { status: 'alive' }));
healthRouter.get('/ready', (_req, res) => {
  const ready = mongoose.connection.readyState === 1 && rateLimitReady();
  success(
    res,
    { status: ready ? 'ready' : 'unavailable' },
    ready ? 'Infrastructure ready' : 'Infrastructure unavailable',
    ready ? 200 : 503,
  );
});
