import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/app-error.js';
import { success } from '../../utils/api-response.util.js';
import { StorageService } from './storage.service.js';
const service = new StorageService();
const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
export const uploadFile: RequestHandler = async (req, res) => {
  if (!req.auth || !req.file) throw new AppError(400, 'FILE_REQUIRED', 'A file is required');
  const { visibility, purpose } = z
    .object({
      visibility: z.enum(['public', 'private']).default('private'),
      purpose: z.enum(['uploads', 'profile-photo']).default('uploads'),
    })
    .strict()
    .parse(req.body);
  success(
    res,
    await service.upload(req.auth.userId, req.file, visibility, purpose),
    'File uploaded',
    201,
  );
};
export const fileMetadata: RequestHandler = async (req, res) => {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  success(res, await service.metadata(req.auth.userId, idSchema.parse(req.params.id)));
};
export const deleteFile: RequestHandler = async (req, res) => {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  await service.delete(req.auth.userId, idSchema.parse(req.params.id));
  success(res, null, 'File deleted');
};

export const listFiles: RequestHandler = async (req, res) => {
  if (!req.auth) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  success(res, await service.list(req.auth.userId));
};
