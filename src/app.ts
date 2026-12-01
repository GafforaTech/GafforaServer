import { settingsRouter } from './modules/settings/settings.routes.js';
import { chatRouter } from './modules/chat/chat.routes.js';
import { propertyRouter } from './modules/properties/property.routes.js';
import { recommendationsRouter } from './modules/recommendations/recommendations.routes.js';
import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.config.js';
import { logger } from './utils/logger.util.js';
import { AppError } from './utils/app-error.js';
import { errorHandler } from './middlewares/error.middleware.js';
import { limiter } from './config/rate-limit.config.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { userRouter } from './modules/users/user.routes.js';
import { storageRouter } from './modules/storage/storage.routes.js';
import { emailRouter } from './modules/email/email.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { openapi } from './docs/openapi.js';
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY_HOPS);
app.use((_req, res, next) => {
  res.setHeader('x-request-id', randomUUID());
  next();
});
app.use(
  pinoHttp({
    logger,
    genReqId: (_req, res) => String(res.getHeader('x-request-id')),
    serializers: {
      req: (req) => ({ id: req.id, method: req.method }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  }),
);
app.use(helmet());
app.use(express.json({ limit: '32kb' }));
app.use((req, res, next) => {
  res.setTimeout(env.REQUEST_TIMEOUT_MS, () => {
    if (!res.headersSent)
      res.status(504).json({
        success: false,
        message: 'Request timed out',
        code: 'REQUEST_TIMEOUT',
        errors: [],
      });
    req.destroy();
  });
  next();
});
app.use(env.API_PREFIX, limiter('api', env.RATE_LIMIT_MAX_REQUESTS, env.RATE_LIMIT_WINDOW_MS));
app.use(`${env.API_PREFIX}/health`, healthRouter);
app.get(`${env.API_PREFIX}/openapi.json`, (_req, res) => res.json(openapi));
app.use(`${env.API_PREFIX}/docs`, swaggerUi.serve, swaggerUi.setup(openapi));
app.use(
  `${env.API_PREFIX}/auth`,
  limiter('auth', env.AUTH_RATE_LIMIT_MAX, 15 * 60 * 1000),
  authRouter,
);
app.use(`${env.API_PREFIX}/users`, userRouter);
app.use(`${env.API_PREFIX}/settings`, settingsRouter);
app.use(`${env.API_PREFIX}/recommendations`, recommendationsRouter);
app.use(`${env.API_PREFIX}/properties`, propertyRouter);
app.use(`${env.API_PREFIX}/conversations`, chatRouter);
app.use(`${env.API_PREFIX}/storage`, storageRouter);
app.use(`${env.API_PREFIX}/email`, emailRouter);
app.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Route not found')));
app.use(errorHandler);
export default app;
