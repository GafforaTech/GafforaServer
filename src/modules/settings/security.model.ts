import mongoose, { Schema } from 'mongoose';
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true },
    enabled: { type: Boolean, default: false },
    secret: { type: String, select: false },
    pendingSecret: { type: String, select: false },
    pendingExpires: Date,
    lastStep: { type: Number, default: -1 },
    recoveryHashes: { type: [String], select: false, default: [] },
  },
  { timestamps: true },
);
export const AccountSecurity = mongoose.model('AccountSecurity', schema);
const challenge = new Schema(
  {
    _id: String,
    userId: { type: Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true },
    device: String,
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);
export const LoginChallenge = mongoose.model('LoginChallenge', challenge);
