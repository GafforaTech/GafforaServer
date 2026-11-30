import { connectDatabase, disconnectDatabase } from './config/database.config.js';
import { connectRateLimitStore, disconnectRateLimitStore } from './config/rate-limit.config.js';
import { initializeStorage } from './modules/storage/storage.provider.js';
import { closeMailTransport } from './modules/email/email.service.js';
let initialization: Promise<void> | undefined;
export function initializeInfrastructure(): Promise<void> {
  initialization ??= (async () => {
    initializeStorage();
    await connectDatabase();
    await connectRateLimitStore();
  })().catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}
export async function closeInfrastructure() {
  closeMailTransport();
  await Promise.all([disconnectDatabase(), disconnectRateLimitStore()]);
  initialization = undefined;
}
