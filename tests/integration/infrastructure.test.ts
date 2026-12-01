import { User } from '../../src/modules/users/user.model.js';
import { getUser, updateUser } from '../../src/modules/users/user.service.js';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { MailOutbox } from '../../src/modules/email/email.model.js';
import {
  enqueueMail,
  drainMailOutbox,
  closeMailTransport,
} from '../../src/modules/email/email.service.js';
import { StorageAsset } from '../../src/modules/storage/storage.model.js';
import { StorageService } from '../../src/modules/storage/storage.service.js';
import type { StorageProvider } from '../../src/modules/storage/storage.types.js';
let mongo: MongoMemoryReplSet;
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([MailOutbox.init(), StorageAsset.init()]);
});
afterAll(async () => {
  closeMailTransport();
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all([MailOutbox.deleteMany({}), StorageAsset.deleteMany({})]);
});
describe('durable encrypted outbox', () => {
  it('persists encrypted content, sends once and records acceptance without claiming delivery', async () => {
    const id = await enqueueMail({
      to: 'recipient@example.com',
      template: 'reset',
      variables: { token: 'sensitive-reset-token' },
    });
    const before = await MailOutbox.findById(id).select('+payload');
    expect(before?.payload).not.toContain('sensitive-reset-token');
    const send = vi.fn().mockResolvedValue(undefined);
    expect(await drainMailOutbox({ send })).toBe(1);
    expect(send).toHaveBeenCalledOnce();
    const after = await MailOutbox.findById(id).select('+payload');
    expect(after?.status).toBe('accepted');
    expect(after?.payload).toBe('');
    expect(await drainMailOutbox({ send })).toBe(0);
  });
  it('schedules retries after provider failure and does not expose recipient in persisted status', async () => {
    const id = await enqueueMail({
      to: 'recipient@example.com',
      template: 'welcome',
      variables: {},
    });
    await drainMailOutbox({ send: vi.fn().mockRejectedValue(new Error('SMTP unavailable')) });
    const record = await MailOutbox.findById(id);
    expect(record?.status).toBe('queued');
    expect(record?.attempts).toBe(1);
    expect(record?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect(record?.payload).toBeUndefined();
  });
});
describe('storage persistence with mocked external provider', () => {
  it('uploads, enforces ownership and deletes persisted metadata', async () => {
    const owner = new mongoose.Types.ObjectId().toString();
    const stranger = new mongoose.Types.ObjectId().toString();
    const provider: StorageProvider = {
      name: 's3',
      upload: vi.fn(async (input) => ({
        key: input.key,
        size: input.buffer.length,
        mimeType: input.mimeType,
        visibility: input.visibility,
      })),
      delete: vi.fn().mockResolvedValue(undefined),
      getPublicUrl: vi.fn().mockResolvedValue('https://signed.example'),
      getMetadata: vi.fn().mockResolvedValue({ size: 68, mimeType: 'image/png' }),
    };
    const service = new StorageService(provider);
    const buffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=',
      'base64',
    );
    const file: Express.Multer.File = {
      fieldname: 'file',
      originalname: 'avatar.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: buffer.length,
      buffer,
      stream: Readable.from(buffer),
      destination: '',
      filename: '',
      path: '',
    };
    const result = await service.upload(owner, file, 'private', 'profile-photo');
    expect(provider.upload).toHaveBeenCalledOnce();
    expect(provider.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringContaining(`gaffora/users/${owner}/profile-photo/`),
      }),
    );
    await expect(service.metadata(stranger, result.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await service.metadata(owner, result.id)).toMatchObject({
      url: 'https://signed.example',
      visibility: 'private',
    });
    await User.create({
      _id: owner,
      email: `${owner}@example.com`,
      name: 'Photo test',
      passwordHash: 'test-only',
    });
    await updateUser(owner, { avatarAssetId: result.id });
    expect((await getUser(owner)).avatarAssetId).toBe(result.id);
    await expect(updateUser(stranger, { avatarAssetId: result.id })).rejects.toMatchObject({
      code: 'INVALID_AVATAR',
    });
    const replacement = await service.upload(owner, file, 'private', 'profile-photo');
    expect(replacement.id).not.toBe(result.id);
    await updateUser(owner, { avatarAssetId: replacement.id });
    expect((await getUser(owner)).avatarAssetId).toBe(replacement.id);
    await service.delete(owner, replacement.id);
    await User.deleteOne({ _id: owner });
    await service.delete(owner, result.id);
    expect(provider.delete).toHaveBeenCalledTimes(2);
    expect(await StorageAsset.countDocuments()).toBe(0);
  });
  it('keeps failed upload records discoverable for cleanup', async () => {
    const owner = new mongoose.Types.ObjectId().toString();
    await StorageAsset.create({
      owner,
      key: 'gaffora/failed',
      provider: 's3',
      size: 10,
      mimeType: 'image/png',
      visibility: 'private',
      status: 'failed',
    });
    const provider: StorageProvider = {
      name: 's3',
      upload: vi.fn(),
      delete: vi.fn().mockResolvedValue(undefined),
      getPublicUrl: vi.fn(),
      getMetadata: vi.fn(),
    };
    const service = new StorageService(provider);
    const list = await service.list(owner);
    expect(list[0]?.status).toBe('failed');
    await service.delete(owner, list[0]!.id);
    expect(await StorageAsset.countDocuments()).toBe(0);
  });
});
