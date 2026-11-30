import mongoose, { Schema } from 'mongoose';
export const roles = ['USER', 'ADMIN', 'SUPER_ADMIN'] as const;
export type Role = (typeof roles)[number];
const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    phone: { type: String, trim: true },
    accountType: { type: String, enum: ['tenant', 'landlord', 'agent'], default: 'tenant' },
    agencyName: { type: String, trim: true, maxlength: 150 },
    officeAddress: { type: String, trim: true, maxlength: 300 },
    agentVerification: {
      type: String,
      enum: ['not_applicable', 'pending', 'verified'],
      default: 'not_applicable',
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: roles, default: 'USER', required: true },
    emailVerified: { type: Boolean, default: false, required: true },
    tokenVersion: { type: Number, default: 0, required: true },
    resetHash: { type: String, select: false },
    resetExpires: Date,
    verificationHash: { type: String, select: false },
    verificationExpires: Date,
  },
  { timestamps: true },
);
userSchema.index({ resetHash: 1 }, { sparse: true });
userSchema.index({ verificationHash: 1 }, { sparse: true });
export const User = mongoose.model('User', userSchema);
export type UserDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof userSchema>>;
