import { describe, it, expect, vi, beforeEach } from 'vitest';
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  sign: vi.fn(),
  config: vi.fn(),
  destroy: vi.fn(),
  resource: vi.fn(),
  url: vi.fn(),
  privateUrl: vi.fn(),
  upload: vi.fn(),
}));
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = mocks.send;
  },
  PutObjectCommand: class {
    constructor(public input: unknown) {}
  },
  DeleteObjectCommand: class {
    constructor(public input: unknown) {}
  },
  GetObjectCommand: class {
    constructor(public input: unknown) {}
  },
  HeadObjectCommand: class {
    constructor(public input: unknown) {}
  },
}));
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: mocks.sign }));
vi.mock('cloudinary', () => ({
  v2: {
    config: mocks.config,
    uploader: { destroy: mocks.destroy, upload_stream: mocks.upload },
    api: { resource: mocks.resource },
    url: mocks.url,
    utils: { private_download_url: mocks.privateUrl },
  },
}));
import { S3Provider } from '../../src/modules/storage/providers/s3.provider.js';
import { CloudinaryProvider } from '../../src/modules/storage/providers/cloudinary.provider.js';
const object = {
  key: 'gaffora/uuid',
  size: 12,
  mimeType: 'image/png',
  visibility: 'private' as const,
};
beforeEach(() => vi.clearAllMocks());
describe('storage provider contracts', () => {
  it('S3 uploads with encryption and never sets a public ACL', async () => {
    mocks.send.mockResolvedValue({});
    const provider = new S3Provider();
    await expect(provider.upload({ ...object, buffer: Buffer.alloc(12) })).resolves.toEqual(object);
    expect(mocks.send.mock.calls[0]?.[0].input).toMatchObject({
      ServerSideEncryption: 'AES256',
      Key: object.key,
    });
    expect(mocks.send.mock.calls[0]?.[0].input).not.toHaveProperty('ACL');
  });
  it('S3 returns a short-lived signed URL', async () => {
    mocks.sign.mockResolvedValue('https://signed.example');
    expect(await new S3Provider().getPublicUrl(object)).toBe('https://signed.example');
    expect(mocks.sign.mock.calls[0]?.[2]).toEqual({ expiresIn: 300 });
  });
  it('propagates S3 failure without switching providers', async () => {
    mocks.send.mockRejectedValue(new Error('unavailable'));
    await expect(new S3Provider().delete(object)).rejects.toThrow('unavailable');
    expect(mocks.destroy).not.toHaveBeenCalled();
  });
  it('Cloudinary private URLs include correct format and delivery type', async () => {
    mocks.privateUrl.mockReturnValue('https://signed.example');
    await new CloudinaryProvider().getPublicUrl(object);
    expect(mocks.privateUrl).toHaveBeenCalledWith(
      object.key,
      'png',
      expect.objectContaining({ type: 'authenticated', resource_type: 'image' }),
    );
  });
  it('Cloudinary rejects unexpected deletion result', async () => {
    mocks.destroy.mockResolvedValue({ result: 'failed' });
    await expect(new CloudinaryProvider().delete(object)).rejects.toThrow('deletion failed');
  });
});
