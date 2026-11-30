import mongoose, { Schema } from 'mongoose';
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    propertyId: { type: Schema.Types.ObjectId, required: true, ref: 'Property' },
  },
  { timestamps: true },
);
schema.index({ userId: 1, propertyId: 1 }, { unique: true });
export const SavedProperty = mongoose.model('SavedProperty', schema);
