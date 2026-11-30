import multer from 'multer';
import { env } from '../config/env.config.js';
import { AppError } from '../utils/app-error.js';
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.UPLOAD_MAX_BYTES, files: 1, fields: 1, parts: 2 },
  fileFilter: (_req, file, callback) => {
    if (['image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(file.mimetype))
      callback(null, true);
    else callback(new AppError(400, 'INVALID_FILE', 'Unsupported MIME type'));
  },
});
