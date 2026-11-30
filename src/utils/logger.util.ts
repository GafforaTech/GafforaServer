import pino from 'pino';
import { env } from '../config/env.config.js';
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'token',
      'refreshToken',
      'email',
      'credentials',
    ],
    censor: '[REDACTED]',
  },
});
