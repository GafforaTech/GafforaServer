import { Router } from 'express';
import * as controller from './user.controller.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requirePermissions } from '../../middlewares/role.middleware.js';
export const userRouter = Router();
userRouter.use(authenticate);
userRouter.get('/me', controller.me);
userRouter.patch('/me', controller.update);
userRouter.get('/', requirePermissions('users:read'), controller.list);
