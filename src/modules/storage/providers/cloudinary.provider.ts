import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../../config/env.config.js';
import type { StorageProvider, StorageUpload, StorageObject } from '../storage.types.js';
export class CloudinaryProvider implements StorageProvider {
  readonly name = 'cloudinary';
  constructor() {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  }
  private resource(object: { mimeType: string }) {
    return object.mimeType.startsWith('video/') ? 'video' : 'image';
  }
  async upload(input: StorageUpload): Promise<StorageObject> {
    await new Promise<void>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          public_id: input.key,
          asset_folder: input.key.substring(0, input.key.lastIndexOf('/')),
          resource_type: this.resource(input),
          type: input.visibility === 'private' ? 'authenticated' : 'upload',
          overwrite: false,
          timeout: 15000,
        },
        (error, result) => {
          if (error) reject(error);
          else if (!result) reject(new Error('Empty upload result'));
          else resolve();
        },
      );
      stream.on('error', reject);
      stream.end(input.buffer);
    });
    return {
      key: input.key,
      size: input.buffer.length,
      mimeType: input.mimeType,
      visibility: input.visibility,
    };
  }
  async delete(object: StorageObject) {
    const result: unknown = await cloudinary.uploader.destroy(object.key, {
      resource_type: this.resource(object),
      type: object.visibility === 'private' ? 'authenticated' : 'upload',
      invalidate: true,
    });
    if (
      !result ||
      typeof result !== 'object' ||
      !('result' in result) ||
      !['ok', 'not found'].includes(String(result.result))
    )
      throw new Error('Cloudinary deletion failed');
  }
  async getPublicUrl(object: StorageObject) {
    if (object.visibility === 'private')
      return cloudinary.utils.private_download_url(
        object.key,
        object.mimeType === 'image/jpeg' ? 'jpg' : object.mimeType.split('/')[1]!,
        {
          resource_type: this.resource(object),
          type: 'authenticated',
          expires_at: Math.floor(Date.now() / 1000) + 300,
          attachment: false,
        },
      );
    return cloudinary.url(object.key, {
      resource_type: this.resource(object),
      type: 'upload',
      secure: true,
    });
  }
  async getMetadata(object: StorageObject) {
    const result: unknown = await cloudinary.api.resource(object.key, {
      resource_type: this.resource(object),
      type: object.visibility === 'private' ? 'authenticated' : 'upload',
    });
    if (
      !result ||
      typeof result !== 'object' ||
      !('bytes' in result) ||
      typeof result.bytes !== 'number'
    )
      throw new Error('Invalid Cloudinary metadata');
    return { size: result.bytes, mimeType: object.mimeType };
  }
}
