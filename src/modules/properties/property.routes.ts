import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { identity } from '../auth/auth.controller.js';
import { success } from '../../utils/api-response.util.js';
import { propertyId, propertySearch } from './property.validator.js';
import * as service from './property.service.js';
export const propertyRouter = Router();
propertyRouter.use(authenticate, (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});
propertyRouter.get('/', async (req, res) =>
  success(res, await service.listProperties(propertySearch.parse(req.query), identity(req).userId)),
);
propertyRouter.get('/saved', async (req, res) =>
  success(
    res,
    await service.listProperties(propertySearch.parse(req.query), identity(req).userId, true),
  ),
);
propertyRouter.get('/:id', async (req, res) =>
  success(res, await service.propertyDetail(propertyId.parse(req.params.id), identity(req).userId)),
);
propertyRouter.put('/:id/saved', async (req, res) =>
  success(
    res,
    await service.saveProperty(propertyId.parse(req.params.id), identity(req).userId, true),
  ),
);
propertyRouter.delete('/:id/saved', async (req, res) =>
  success(
    res,
    await service.saveProperty(propertyId.parse(req.params.id), identity(req).userId, false),
  ),
);
