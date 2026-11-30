import { app } from './app.js';
import { env } from './config/env.config.js';
import { initializeInfrastructure, closeInfrastructure } from './bootstrap.js';
import { logger } from './utils/logger.util.js';
await initializeInfrastructure();
const server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, 'HTTP server listening'));
server.requestTimeout = env.REQUEST_TIMEOUT_MS;
server.headersTimeout = Math.min(env.REQUEST_TIMEOUT_MS, 15000);
let stopping = false;
function shutdown(failed = false) {
  if (stopping) return;
  stopping = true;
  const timer = setTimeout(() => process.exit(1), 10000);
  timer.unref();
  server.close(() => {
    void closeInfrastructure()
      .then(() => {
        clearTimeout(timer);
        process.exitCode = failed ? 1 : 0;
      })
      .catch(() => {
        process.exitCode = 1;
      });
  });
}
process.on('SIGTERM', () => shutdown());
process.on('SIGINT', () => shutdown());
process.on('unhandledRejection', () => {
  logger.fatal('Unhandled rejection');
  shutdown(true);
});
process.on('uncaughtException', () => {
  logger.fatal('Uncaught exception');
  shutdown(true);
});
