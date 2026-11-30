import { createHash, randomBytes } from 'node:crypto';
export const randomToken = (): string => randomBytes(32).toString('hex');
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
