import { limiter } from '../../config/rate-limit.config.js';
import { Router } from 'express';
import * as controller from './user.controller.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requirePermissions } from '../../middlewares/role.middleware.js';
export const userRouter = Router();
userRouter.use(authenticate);
userRouter.get('/me', controller.me);
userRouter.patch('/me', limiter('profile-edit', 20, 15 * 60 * 1000), controller.update);
userRouter.post(
  '/me/recovery-email/verify',
  limiter('recovery-verify', 20, 15 * 60 * 1000),
  controller.verifyRecovery,
);
userRouter.post(
  '/me/recovery-email/resend',
  limiter('recovery-resend', 10, 15 * 60 * 1000),
  controller.resendRecovery,
);
userRouter.put('/me/onboarding', controller.onboarding);
userRouter.get('/', requirePermissions('users:read'), controller.list);
