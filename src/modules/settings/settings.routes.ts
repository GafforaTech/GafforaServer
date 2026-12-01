import { requireRoles } from '../../middlewares/role.middleware.js';
import { SupportRequest } from './settings.model.js';
import { AppError } from '../../utils/app-error.js';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { identity } from '../auth/auth.controller.js';
import { success } from '../../utils/api-response.util.js';
import { settingsPatchSchema } from '../../contracts/account-settings.js';
import { limiter } from '../../config/rate-limit.config.js';
import * as service from './settings.service.js';
export const settingsRouter = Router();
const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
settingsRouter.use(authenticate, (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});
settingsRouter.get('/', async (req, res) =>
  success(res, await service.getSettings(identity(req).userId)),
);
settingsRouter.patch('/', async (req, res) =>
  success(
    res,
    await service.updateSettings(identity(req).userId, settingsPatchSchema.parse(req.body)),
  ),
);
settingsRouter.get('/sessions', async (req, res) =>
  success(res, await service.listSessions(identity(req).userId, identity(req).sessionId)),
);
settingsRouter.delete('/sessions/:id', async (req, res) => {
  await service.revokeSession(identity(req).userId, idSchema.parse(req.params.id));
  return success(res, null);
});
settingsRouter.get('/login-activity', async (req, res) => {
  const { before } = z.object({ before: z.string().datetime().optional() }).parse(req.query);
  return success(
    res,
    await service.activity(identity(req).userId, before ? new Date(before) : undefined),
  );
});
settingsRouter.get('/blocked-users', async (req, res) =>
  success(res, await service.blocked(identity(req).userId)),
);
settingsRouter.put('/blocked-users/:id', async (req, res) => {
  await service.block(identity(req).userId, idSchema.parse(req.params.id), true);
  return success(res, null);
});
settingsRouter.delete('/blocked-users/:id', async (req, res) => {
  await service.block(identity(req).userId, idSchema.parse(req.params.id), false);
  return success(res, null);
});
settingsRouter.post('/support-requests', limiter('support-write', 20, 3600000), async (req, res) =>
  success(
    res,
    await service.submitRequest(identity(req).userId, service.supportSchema.parse(req.body)),
    'Request received',
    201,
  ),
);
for (const action of ['deactivate', 'delete'] as const)
  settingsRouter.post(
    `/account/${action}`,
    limiter('account-action', 5, 900000),
    async (req, res) => {
      const input = z
        .object({ currentPassword: z.string().min(1).max(200) })
        .strict()
        .parse(req.body);
      return success(
        res,
        await service.accountAction(identity(req).userId, input.currentPassword, action),
      );
    },
  );

import * as security from './security.service.js';
const passwordInput = z.object({ currentPassword: z.string().min(1).max(200) }).strict();
const factorCode = z.string().regex(/^(\d{6}|[a-f0-9]{20})$/);
settingsRouter.get('/security', async (req, res) =>
  success(res, await security.securityStatus(identity(req).userId)),
);
settingsRouter.post('/security/2fa/setup', limiter('2fa-setup', 10, 900000), async (req, res) =>
  success(
    res,
    await security.setup(identity(req).userId, passwordInput.parse(req.body).currentPassword),
  ),
);
settingsRouter.post('/security/2fa/confirm', limiter('2fa-confirm', 10, 900000), async (req, res) =>
  success(
    res,
    await security.confirmSetup(
      identity(req).userId,
      z.object({ code: factorCode }).strict().parse(req.body).code,
      identity(req).sessionId,
    ),
  ),
);
settingsRouter.post(
  '/security/2fa/disable',
  limiter('2fa-disable', 10, 900000),
  async (req, res) => {
    const input = passwordInput.extend({ code: factorCode }).parse(req.body);
    await security.disable(identity(req).userId, input.currentPassword, input.code);
    return success(res, null);
  },
);

settingsRouter.get('/support-requests', async (req, res) => {
  const rows = await SupportRequest.find({ userId: identity(req).userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .select('kind subject status createdAt')
    .lean();
  return success(
    res,
    rows.map(({ _id, ...row }) => ({ ...row, id: String(_id) })),
  );
});
settingsRouter.get('/admin/requests', requireRoles('ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const input = z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      status: z.enum(['received', 'in_review', 'resolved']).optional(),
    })
    .parse(req.query);
  const rows = await SupportRequest.find(input.status ? { status: input.status } : {})
    .sort({ createdAt: -1 })
    .skip((input.page - 1) * 50)
    .limit(51)
    .lean();
  return success(res, {
    items: rows.slice(0, 50).map(({ _id, ...row }) => ({ ...row, id: String(_id) })),
    hasMore: rows.length > 50,
  });
});
settingsRouter.patch(
  '/admin/requests/:id',
  requireRoles('ADMIN', 'SUPER_ADMIN'),
  async (req, res) => {
    const { status } = z
      .object({ status: z.enum(['received', 'in_review', 'resolved']) })
      .strict()
      .parse(req.body);
    const row = await SupportRequest.findByIdAndUpdate(
      idSchema.parse(req.params.id),
      { $set: { status } },
      { returnDocument: 'after' },
    );
    if (!row) throw new AppError(404, 'REQUEST_NOT_FOUND', 'Request not found');
    return success(res, { id: row.id, status: row.status });
  },
);
