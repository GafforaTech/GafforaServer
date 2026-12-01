import mongoose, { Schema } from 'mongoose';
export const roles = ['USER', 'ADMIN', 'SUPER_ADMIN'] as const;
export type Role = (typeof roles)[number];
const profileSchema = new Schema(
  {
    version: Number,
    category: { type: String, enum: ['apartment', 'house', 'land'] },
    subtype: String,
    rooms: String,
    features: { type: [String], default: undefined },
    preferredLocation: {
      state: String,
      city: String,
      area: String,
      source: String,
      coordinates: { latitude: Number, longitude: Number, accuracyMetres: Number },
    },
    landSize: { unit: String, minSquareMetres: Number, maxSquareMetres: Number },
    intent: String,
    budget: Number,
    minBudget: Number,
    accountType: String,
  },
  { _id: false },
);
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
    avatarAssetId: { type: Schema.Types.ObjectId, ref: 'StorageAsset' },
    phone: { type: String, trim: true },
    gender: {
      type: String,
      enum: ['female', 'male', 'non_binary', 'self_described', 'prefer_not_to_say'],
    },
    recoveryEmail: { type: String, lowercase: true, trim: true },
    recoveryEmailVerified: { type: Boolean, default: false },
    currentLocation: {
      type: new Schema(
        {
          state: String,
          city: String,
          area: String,
          source: String,
          coordinates: { latitude: Number, longitude: Number, accuracyMetres: Number },
        },
        { _id: false },
      ),
      default: undefined,
    },
    accountType: { type: String, enum: ['tenant', 'landlord', 'agent'], default: 'tenant' },
    agencyName: { type: String, trim: true, maxlength: 150 },
    officeAddress: { type: String, trim: true, maxlength: 300 },
    agentVerification: {
      type: String,
      enum: ['not_applicable', 'pending', 'verified'],
      default: 'not_applicable',
    },
    signupHash: { type: String, select: false },
    signupExpires: Date,
    onboardingStatus: {
      type: String,
      enum: ['pending', 'completed', 'skipped'],
      default: 'pending',
    },
    preferenceRevision: { type: Number, default: 0 },
    preferences: {
      rental: { type: profileSchema, default: undefined },
      purchase: { type: profileSchema, default: undefined },
      version: Number,
      category: { type: String, enum: ['apartment', 'house', 'land'] },
      subtype: String,
      rooms: String,
      features: { type: [String], default: undefined },
      preferredLocation: {
        state: String,
        city: String,
        area: String,
        source: String,
        coordinates: { latitude: Number, longitude: Number, accuracyMetres: Number },
      },
      landSize: { unit: String, minSquareMetres: Number, maxSquareMetres: Number },
      intent: String,
      location: String,
      budget: Number,
      minBudget: Number,
      property: String,
      bedrooms: String,
      portfolioSize: String,
      management: String,
      serviceArea: String,
      specialty: String,
      experience: String,
    },
    accountStatus: {
      type: String,
      enum: ['active', 'deactivated', 'deletion_requested'],
      default: 'active',
    },
    accountActionAt: Date,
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
userSchema.index({ signupHash: 1 }, { sparse: true });
userSchema.index({ resetHash: 1 }, { sparse: true });
userSchema.index({ verificationHash: 1 }, { sparse: true });
export const User = mongoose.model('User', userSchema);
export type UserDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof userSchema>>;
