import mongoose, { Schema } from 'mongoose';
const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: Date,
    device: { type: String, maxlength: 200 },
  },
  { timestamps: true },
);
export const Session = mongoose.model('Session', sessionSchema);
