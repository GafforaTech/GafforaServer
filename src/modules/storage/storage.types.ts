export interface StorageUpload {
  key: string;
  buffer: Buffer;
  mimeType: string;
  visibility: 'public' | 'private';
}
export interface StorageObject {
  key: string;
  size: number;
  mimeType: string;
  visibility: 'public' | 'private';
}
export interface StorageProvider {
  readonly name: 'cloudinary' | 's3';
  upload(input: StorageUpload): Promise<StorageObject>;
  delete(object: StorageObject): Promise<void>;
  getPublicUrl(object: StorageObject): Promise<string>;
  getMetadata(object: StorageObject): Promise<{ size: number; mimeType: string }>;
}
