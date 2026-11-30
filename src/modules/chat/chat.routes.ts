import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { identity } from '../auth/auth.controller.js';
import { success } from '../../utils/api-response.util.js';
import { propertyId } from '../properties/property.validator.js';
import * as service from './chat.service.js';
export const chatRouter = Router();
chatRouter.use(authenticate);
chatRouter.get('/', async (req, res) =>
  success(res, await service.listConversations(identity(req).userId)),
);
chatRouter.post('/', async (req, res) => {
  const body = z.object({ propertyId }).strict().parse(req.body);
  return success(res, await service.openConversation(body.propertyId, identity(req).userId));
});
chatRouter.get('/:id/messages', async (req, res) => {
  const query = z.object({ before: z.iso.datetime().optional() }).strict().parse(req.query);
  return success(
    res,
    await service.listMessages(
      propertyId.parse(req.params.id),
      identity(req).userId,
      query.before ? new Date(query.before) : undefined,
    ),
  );
});
chatRouter.post('/:id/messages', async (req, res) => {
  const body = z
    .object({ text: z.string().trim().min(1).max(2000) })
    .strict()
    .parse(req.body);
  return success(
    res,
    await service.sendMessage(propertyId.parse(req.params.id), identity(req).userId, body.text),
    'Message sent',
    201,
  );
});
