import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { AppError } from '../../utils/app-error.js';
import { StorageAsset } from './storage.model.js';
import { getStorage } from './storage.provider.js';
import type { StorageProvider } from './storage.types.js';
export const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'];
export class StorageService {
  constructor(private readonly provider: StorageProvider = getStorage()) {}
  async upload(
    owner: string,
    file: Express.Multer.File,
    visibility: 'public' | 'private',
    purpose: 'uploads' | 'profile-photo' = 'uploads',
  ) {
    const actual = await fileTypeFromBuffer(file.buffer);
    if (!actual || !allowedMimeTypes.includes(actual.mime) || actual.mime !== file.mimetype)
      throw new AppError(400, 'INVALID_FILE', 'File content does not match an allowed MIME type');
    if (purpose === 'profile-photo' && !actual.mime.startsWith('image/'))
      throw new AppError(400, 'INVALID_FILE', 'Profile photos must be images');
    const key = `gaffora/users/${owner}/${purpose}/${randomUUID()}`;
    const record = await StorageAsset.create({
      owner,
      key,
      provider: this.provider.name,
      size: file.size,
      mimeType: actual.mime,
      visibility,
    });
    try {
      await this.provider.upload({ key, buffer: file.buffer, mimeType: actual.mime, visibility });
      record.status = 'ready';
      await record.save();
    } catch (error) {
      await StorageAsset.updateOne({ _id: record._id }, { $set: { status: 'failed' } });
      throw error;
    }
    return {
      id: record.id,
      size: record.size,
      mimeType: record.mimeType,
      visibility: record.visibility,
    };
  }
  async list(owner: string) {
    const rows = await StorageAsset.find({ owner })
      .sort({ createdAt: -1 })
      .limit(100)
      .select('size mimeType visibility status createdAt')
      .lean();
    return rows.map((row) => ({
      id: row._id.toString(),
      size: row.size,
      mimeType: row.mimeType,
      visibility: row.visibility,
      status: row.status,
      createdAt: row.createdAt,
    }));
  }
  private async owned(owner: string, id: string) {
    const record = await StorageAsset.findOne({
      _id: id,
      owner,
      $or: [
        { status: { $in: ['ready', 'deleting', 'failed'] } },
        { status: 'uploading', createdAt: { $lte: new Date(Date.now() - 120000) } },
      ],
    });
    if (!record) throw new AppError(404, 'NOT_FOUND', 'File not found');
    if (record.provider !== this.provider.name)
      throw new AppError(
        409,
        'PROVIDER_CHANGED',
        'File belongs to another configured storage provider',
      );
    return record;
  }
  async metadata(owner: string, id: string) {
    const record = await this.owned(owner, id);
    if (record.status !== 'ready')
      throw new AppError(409, 'FILE_DELETING', 'File is being deleted');
    return {
      id: record.id,
      ...(await this.provider.getMetadata(record)),
      visibility: record.visibility,
      url: await this.provider.getPublicUrl(record),
      urlExpiresIn: record.provider === 's3' || record.visibility === 'private' ? 300 : null,
    };
  }
  async delete(owner: string, id: string) {
    const record = await this.owned(owner, id);
    record.status = 'deleting';
    await record.save();
    await this.provider.delete(record);
    await StorageAsset.deleteOne({ _id: record._id, owner });
  }
}
