import { env } from '../../config/env.config.js';
import { CloudinaryProvider } from './providers/cloudinary.provider.js';
import { S3Provider } from './providers/s3.provider.js';
import type { StorageProvider } from './storage.types.js';
let provider: StorageProvider | undefined;
export function initializeStorage(): StorageProvider {
  provider ??= env.STORAGE_PROVIDER === 'cloudinary' ? new CloudinaryProvider() : new S3Provider();
  return provider;
}
export const getStorage = initializeStorage;
