import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { identity } from '../auth/auth.controller.js';
import { success } from '../../utils/api-response.util.js';
import { recommendations } from './recommendations.service.js';
export const recommendationsRouter = Router();
const querySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).default(20) })
  .strict();
recommendationsRouter.get('/', authenticate, async (req, res) => {
  const { limit } = querySchema.parse(req.query);
  res.setHeader('Cache-Control', 'private, no-store');
  return success(res, await recommendations(identity(req).userId, limit));
});
