import { Router } from 'express';
import * as controller from './auth.controller.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import * as schema from './auth.validator.js';
export const authRouter = Router();
authRouter.post('/register', validate(schema.registerSchema), controller.register);
authRouter.post('/login', validate(schema.loginSchema), controller.login);
authRouter.post('/refresh', validate(schema.refreshSchema), controller.refresh);
authRouter.post('/logout', authenticate, controller.logout);
authRouter.post('/logout-all', authenticate, controller.logoutAll);
authRouter.post('/forgot-password', validate(schema.emailRequestSchema), controller.forgot);
authRouter.post('/reset-password', validate(schema.resetSchema), controller.reset);
authRouter.post('/change-password', authenticate, validate(schema.changeSchema), controller.change);
authRouter.post('/verify-email', validate(schema.tokenSchema), controller.verify);
authRouter.post('/resend-verification', validate(schema.emailRequestSchema), controller.resend);

authRouter.post('/request-code', validate(schema.codeRequestSchema), controller.requestCode);
authRouter.post('/verify-code', validate(schema.codeVerifySchema), controller.verifyCode);

authRouter.post('/complete-signup', validate(schema.tokenSchema), controller.completeSignup);

authRouter.post('/login/2fa', validate(schema.twoFactorLoginSchema), controller.completeTwoFactor);
