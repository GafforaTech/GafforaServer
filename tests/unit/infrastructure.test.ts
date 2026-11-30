import { Readable } from 'node:stream';
import { describe, it, expect, vi } from 'vitest';
import { env, parseEnv } from '../../src/config/env.config.js';
import { encryptMail, decryptMail } from '../../src/modules/email/email.service.js';
import { renderMail } from '../../src/modules/email/email.templates.js';
import { StorageService } from '../../src/modules/storage/storage.service.js';
import type { StorageProvider } from '../../src/modules/storage/storage.types.js';

describe('infrastructure configuration', () => {
  const valid = () => ({
    ...env,
    SMTP_SECURE: 'false',
    STORAGE_PROVIDER: 'auto',
    CLOUDINARY_CLOUD_NAME: 'test',
    CLOUDINARY_API_KEY: 'test-key',
    CLOUDINARY_API_SECRET: 'test-secret',
  });
  it('requires implicit TLS on SMTP port 465', () => {
    expect(parseEnv({ ...valid(), SMTP_PORT: 465, SMTP_SECURE: 'true' }).SMTP_SECURE).toBe(true);
    expect(() => parseEnv({ ...valid(), SMTP_PORT: 465, SMTP_SECURE: 'false' })).toThrow(
      'Port 465 requires',
    );
  });
  it('prefers Cloudinary when both providers are complete', () => {
    expect(
      parseEnv({
        ...valid(),
        AWS_ACCESS_KEY_ID: 'key',
        AWS_SECRET_ACCESS_KEY: 'secret',
        AWS_REGION: 'us-east-1',
        AWS_S3_BUCKET_NAME: 'test-bucket',
      }).STORAGE_PROVIDER,
    ).toBe('cloudinary');
  });
  it('falls back only under auto and rejects incomplete explicit selection', () => {
    const base = {
      ...valid(),
      CLOUDINARY_CLOUD_NAME: undefined,
      CLOUDINARY_API_KEY: undefined,
      CLOUDINARY_API_SECRET: undefined,
      AWS_ACCESS_KEY_ID: 'key',
      AWS_SECRET_ACCESS_KEY: 'secret',
      AWS_REGION: 'us-east-1',
      AWS_S3_BUCKET_NAME: 'test-bucket',
    };
    expect(parseEnv(base).STORAGE_PROVIDER).toBe('s3');
    expect(() => parseEnv({ ...base, STORAGE_PROVIDER: 'cloudinary' })).toThrow(
      'explicit selection',
    );
  });
  it('rejects absent storage configuration and matching JWT secrets', () => {
    expect(() =>
      parseEnv({ ...valid(), CLOUDINARY_API_SECRET: undefined, AWS_ACCESS_KEY_ID: undefined }),
    ).toThrow('STORAGE_PROVIDER');
    expect(() => parseEnv({ ...valid(), JWT_REFRESH_SECRET: env.JWT_ACCESS_SECRET })).toThrow(
      'must differ',
    );
  });
  it('rejects production without shared rate limiting', () => {
    expect(() => parseEnv({ ...valid(), NODE_ENV: 'production', REDIS_URL: undefined })).toThrow(
      'REDIS_URL',
    );
  });
});
describe('transactional email', () => {
  it('encrypts payloads and authenticates ciphertext', () => {
    const input = {
      to: 'test@example.com',
      template: 'reset' as const,
      variables: { name: '<script>', token: 'sensitive-token' },
    };
    const encrypted = encryptMail(input);
    expect(encrypted).not.toContain('sensitive-token');
    expect(decryptMail(encrypted)).toEqual(input);
    const bytes = Buffer.from(encrypted, 'base64');
    bytes[30] = (bytes[30] ?? 0) ^ 1;
    expect(() => decryptMail(bytes.toString('base64'))).toThrow();
  });
  it('renders escaped HTML and a plain text alternative', () => {
    const rendered = renderMail({
      to: 'test@example.com',
      template: 'verification',
      variables: { name: '<script>', token: 'abc' },
    });
    expect(rendered.html).toContain('&lt;script&gt;');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.text).toContain('single-use token');
    expect(rendered.text).toContain('abc');
    expect(rendered.text).not.toContain('https://');
  });
});
describe('upload validation', () => {
  it('rejects mismatched file signatures before provider calls', async () => {
    const provider: StorageProvider = {
      name: 's3',
      upload: vi.fn(),
      delete: vi.fn(),
      getPublicUrl: vi.fn(),
      getMetadata: vi.fn(),
    };
    const service = new StorageService(provider);
    const file: Express.Multer.File = {
      buffer: Buffer.from('not an image'),
      mimetype: 'image/png',
      size: 12,
      fieldname: 'file',
      originalname: 'file.png',
      encoding: '7bit',
      stream: Readable.from([]),
      destination: '',
      filename: '',
      path: '',
    };
    await expect(service.upload('owner', file, 'private')).rejects.toMatchObject({
      code: 'INVALID_FILE',
    });
    expect(provider.upload).not.toHaveBeenCalled();
  });
});
