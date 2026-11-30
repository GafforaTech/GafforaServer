import { Schema, model } from 'mongoose';
const schema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, required: true, index: true, ref: 'User' },
    key: { type: String, required: true, unique: true },
    provider: { type: String, enum: ['s3', 'cloudinary'], required: true },
    size: { type: Number, required: true },
    mimeType: { type: String, required: true },
    visibility: { type: String, enum: ['private', 'public'], required: true },
    status: {
      type: String,
      enum: ['uploading', 'ready', 'deleting', 'failed'],
      required: true,
      default: 'uploading',
    },
  },
  { timestamps: true },
);
export const StorageAsset = model('StorageAsset', schema);
