import mongoose, { Schema } from 'mongoose';
const settingsSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true, ref: 'User' },
    preferences: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);
export const AccountSettings = mongoose.model('AccountSettings', settingsSchema);
const blockSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    blockedId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true },
);
blockSchema.index({ userId: 1, blockedId: 1 }, { unique: true });
export const BlockedUser = mongoose.model('BlockedUser', blockSchema);
const requestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true, ref: 'User' },
    kind: { type: String, required: true },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    reference: String,
    status: { type: String, enum: ['received', 'in_review', 'resolved'], default: 'received' },
    requestId: { type: String, required: true },
  },
  { timestamps: true },
);
requestSchema.index({ userId: 1, requestId: 1 }, { unique: true });
export const SupportRequest = mongoose.model('SupportRequest', requestSchema);
const activitySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    sessionId: Schema.Types.ObjectId,
    device: String,
    event: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);
export const LoginActivity = mongoose.model('LoginActivity', activitySchema);
