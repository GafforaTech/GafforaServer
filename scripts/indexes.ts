import '../src/modules/settings/security.model.js';
import '../src/modules/settings/settings.model.js';
import '../src/modules/properties/saved.model.js';
import '../src/modules/chat/chat.model.js';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/database.config.js';
import '../src/modules/users/user.model.js';
import '../src/modules/auth/auth.repository.js';
import '../src/modules/auth/code.model.js';
import '../src/modules/email/email.model.js';
import '../src/modules/storage/storage.model.js';
import { logger } from '../src/utils/logger.util.js';

try {
  await connectDatabase();
  for (const name of mongoose.modelNames()) {
    await mongoose.model(name).createIndexes();
    logger.info({ model: name }, 'Declared indexes created');
  }
} catch {
  logger.error(
    'Index creation failed; inspect database permissions and existing index definitions',
  );
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}

import '../src/modules/recommendations/property.model.js';
