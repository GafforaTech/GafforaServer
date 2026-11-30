import { connectDatabase, disconnectDatabase } from '../src/config/database.config.js';
import { closeMailTransport, drainMailOutbox } from '../src/modules/email/email.service.js';
import { logger } from '../src/utils/logger.util.js';
try {
  await connectDatabase();
  const processed = await drainMailOutbox();
  logger.info({ processed }, 'Mail worker batch completed');
} catch {
  logger.error('Mail worker failed');
  process.exitCode = 1;
} finally {
  closeMailTransport();
  await disconnectDatabase();
}
