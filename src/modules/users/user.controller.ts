import { z } from 'zod';
import type { Request, Response } from 'express';
import * as service from './user.service.js';
import { identity } from '../auth/auth.controller.js';
import { success } from '../../utils/api-response.util.js';
import { listUsersSchema, updateUserSchema, onboardingSchema } from './user.validator.js';
export async function me(req: Request, res: Response) {
  return success(res, await service.getUser(identity(req).userId));
}
export async function update(req: Request, res: Response) {
  return success(
    res,
    await service.updateUser(identity(req).userId, updateUserSchema.parse(req.body)),
  );
}
export async function list(req: Request, res: Response) {
  const result = await service.listUsers(listUsersSchema.parse(req.query));
  return success(res, result.users, 'Users retrieved', 200, result.meta);
}

export async function onboarding(req: Request, res: Response) {
  return success(
    res,
    await service.saveOnboarding(identity(req).userId, onboardingSchema.parse(req.body)),
  );
}

export async function verifyRecovery(req: Request, res: Response) {
  const { code } = z
    .object({ code: z.string().regex(/^\d{6}$/) })
    .strict()
    .parse(req.body);
  success(res, await service.verifyRecoveryEmail(identity(req).userId, code));
}
export async function resendRecovery(req: Request, res: Response) {
  await service.resendRecoveryEmail(identity(req).userId);
  success(res, null, 'Verification code requested');
}
