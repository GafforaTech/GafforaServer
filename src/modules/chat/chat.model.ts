import mongoose, { Schema } from 'mongoose';
const conversationSchema = new Schema(
  {
    propertyId: { type: Schema.Types.ObjectId, required: true, ref: 'Property' },
    tenantId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    ownerId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  },
  { timestamps: true },
);
conversationSchema.index({ propertyId: 1, tenantId: 1 }, { unique: true });
conversationSchema.index({ ownerId: 1, updatedAt: -1 });
const messageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, required: true },
    senderId: { type: Schema.Types.ObjectId, required: true },
    text: { type: String, required: true, maxlength: 2000 },
  },
  { timestamps: true },
);
messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });
export const Conversation = mongoose.model('Conversation', conversationSchema);
export const Message = mongoose.model('Message', messageSchema);
