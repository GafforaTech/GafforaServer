import { contactAllowed } from '../settings/settings.service.js';
import { Conversation, Message } from './chat.model.js';
import { Property } from '../recommendations/property.model.js';
import { User } from '../users/user.model.js';
import { AppError } from '../../utils/app-error.js';
export async function openConversation(propertyId: string, userId: string) {
  const property = await Property.findOne({
    _id: propertyId,
    status: 'published',
    available: true,
  });
  if (
    !property?.ownerId ||
    String(property.ownerId) === userId ||
    !(await User.exists({ _id: property.ownerId, emailVerified: true }))
  )
    throw new AppError(409, 'CONTACT_UNAVAILABLE', 'Messaging is not available for this listing');
  if (!(await contactAllowed(userId, String(property.ownerId))))
    throw new AppError(403, 'CONTACT_RESTRICTED', 'This account is not accepting messages');
  const row = await Conversation.findOneAndUpdate(
    { propertyId, tenantId: userId },
    { $setOnInsert: { propertyId, tenantId: userId, ownerId: property.ownerId } },
    { upsert: true, returnDocument: 'after' },
  );
  return { id: String(row._id) };
}
async function membership(id: string, userId: string) {
  const row = await Conversation.findOne({
    _id: id,
    $or: [{ tenantId: userId }, { ownerId: userId }],
  });
  if (!row) throw new AppError(404, 'CHAT_NOT_FOUND', 'Conversation not found');
  return row;
}
export async function listConversations(userId: string) {
  const rows = await Conversation.find({ $or: [{ tenantId: userId }, { ownerId: userId }] })
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean();
  return Promise.all(
    rows.map(async (row) => {
      const property = await Property.findById(row.propertyId).select('title');
      return {
        id: String(row._id),
        title: property?.title ?? 'Property enquiry',
        updatedAt: row.updatedAt,
      };
    }),
  );
}
export async function listMessages(id: string, userId: string, before?: Date) {
  const conversation = await membership(id, userId);
  const rows = await Message.find({
    conversationId: id,
    ...(before ? { createdAt: { $lt: before } } : {}),
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(50)
    .lean();
  return {
    participantId:
      String(conversation.tenantId) === userId
        ? String(conversation.ownerId)
        : String(conversation.tenantId),
    items: rows.reverse().map((row) => ({
      id: String(row._id),
      senderId: String(row.senderId),
      text: row.text,
      createdAt: row.createdAt,
    })),
    hasMore: rows.length === 50,
  };
}
export async function sendMessage(id: string, userId: string, text: string) {
  const conversation = await membership(id, userId);
  const recipient =
    String(conversation.tenantId) === userId
      ? String(conversation.ownerId)
      : String(conversation.tenantId);
  if (!(await contactAllowed(userId, recipient)))
    throw new AppError(403, 'CONTACT_RESTRICTED', 'This account is not accepting messages');
  const row = await Message.create({ conversationId: id, senderId: userId, text });
  await Conversation.updateOne({ _id: id }, { $set: { updatedAt: new Date() } });
  return { id: String(row._id), senderId: userId, text: row.text, createdAt: row.createdAt };
}
