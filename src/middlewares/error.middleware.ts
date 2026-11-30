import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { AppError } from '../utils/app-error.js';
import { logger } from '../utils/logger.util.js';
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  if (res.headersSent) {
    _next(error);
    return;
  }
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let errors: unknown[] = [];
  if (error instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed';
    errors = error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  } else if (error instanceof AppError) {
    status = error.status;
    code = error.code;
    message = error.message;
  } else if (error instanceof MulterError) {
    status = 400;
    code = 'UPLOAD_ERROR';
    message = 'Invalid upload or file too large';
  } else if (error instanceof Error && 'code' in error && error.code === 11000) {
    status = 409;
    code = 'CONFLICT';
    message = 'Record already exists';
  } else if (error instanceof SyntaxError && 'body' in error) {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Invalid JSON body';
  } else if (error instanceof Error && 'type' in error && error.type === 'entity.too.large') {
    status = 413;
    code = 'BODY_TOO_LARGE';
    message = 'Request body too large';
  }
  if (status >= 500)
    logger.error(
      {
        requestId: res.getHeader('x-request-id'),
        errorType: error instanceof Error ? error.name : 'UnknownError',
      },
      'Request failed',
    );
  res.status(status).json({ success: false, message, errors, code });
};
