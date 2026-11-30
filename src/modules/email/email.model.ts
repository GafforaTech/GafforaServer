import { Schema, model } from 'mongoose';
const schema = new Schema(
  {
    payload: { type: String, required: true, select: false },
    status: {
      type: String,
      enum: ['queued', 'processing', 'accepted', 'failed'],
      default: 'queued',
      required: true,
    },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    leaseUntil: Date,
    leaseId: String,
    acceptedAt: Date,
  },
  { timestamps: true },
);
schema.index({ status: 1, nextAttemptAt: 1, leaseUntil: 1 });
schema.index({ acceptedAt: 1 }, { expireAfterSeconds: 604800 });
export const MailOutbox = model('MailOutbox', schema);
