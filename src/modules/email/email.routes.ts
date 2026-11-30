import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requirePermissions } from '../../middlewares/role.middleware.js';
import { getMailStatus } from './email.controller.js';
export const emailRouter = Router();
emailRouter.get('/:id', authenticate, requirePermissions('email:dispatch'), getMailStatus);
