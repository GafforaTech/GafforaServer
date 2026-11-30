import mongoose from 'mongoose';
import { env } from './env.config.js';
import { logger } from '../utils/logger.util.js';
let pending: Promise<typeof mongoose> | undefined;
// Repositories build explicit filters from validated scalar inputs.
mongoose.set('bufferCommands', false);
mongoose.connection.on('connected', () => logger.info('MongoDB connected'));
mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
mongoose.connection.on('error', () => logger.error('MongoDB connection error'));
export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  pending ??= mongoose.connect(env.MONGODB_URI, {
    autoIndex: env.NODE_ENV !== 'production',
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 10,
  });
  try {
    await pending;
  } finally {
    pending = undefined;
  }
}
export async function disconnectDatabase() {
  await mongoose.disconnect();
  pending = undefined;
}
