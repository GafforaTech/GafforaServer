import mongoose, { Schema } from 'mongoose';
const schema = new Schema(
  {
    _id: { type: String, required: true },
    digest: { type: String, required: true, select: false },
    attempts: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
    requestedAt: { type: Date, required: true },
  },
  { collection: 'auth_challenges', timestamps: true },
);
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AuthChallenge = mongoose.model('AuthChallenge', schema);
