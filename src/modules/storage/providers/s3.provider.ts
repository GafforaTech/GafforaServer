import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../../config/env.config.js';
import type { StorageProvider, StorageUpload, StorageObject } from '../storage.types.js';
export class S3Provider implements StorageProvider {
  readonly name = 's3';
  private readonly bucket = env.AWS_S3_BUCKET_NAME!;
  private readonly client = new S3Client({
    region: env.AWS_REGION,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY!,
    },
    maxAttempts: 3,
    requestHandler: { connectionTimeout: 3000, requestTimeout: 15000 },
  });
  async upload(input: StorageUpload): Promise<StorageObject> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.buffer,
        ContentType: input.mimeType,
        ServerSideEncryption: 'AES256',
        Metadata: { visibility: input.visibility },
      }),
    );
    return {
      key: input.key,
      size: input.buffer.length,
      mimeType: input.mimeType,
      visibility: input.visibility,
    };
  }
  async delete(object: StorageObject) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: object.key }));
  }
  async getPublicUrl(object: StorageObject) {
    // Objects remain private at the bucket level; public visibility means shareable short-lived URL.
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: object.key }),
      { expiresIn: 300 },
    );
  }
  async getMetadata(object: StorageObject) {
    const result = await this.client.send(
      new HeadObjectCommand({ Bucket: this.bucket, Key: object.key }),
    );
    return {
      size: result.ContentLength ?? object.size,
      mimeType: result.ContentType ?? object.mimeType,
    };
  }
}
