import mongoose from 'mongoose';
import { z } from 'zod';
import { AccountSettings, BlockedUser, SupportRequest, LoginActivity } from './settings.model.js';
import { accountSettingsSchema, settingsPatchSchema } from '../../contracts/account-settings.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/auth.repository.js';
import { Conversation } from '../chat/chat.model.js';
import { verifyPassword } from '../../services/password.service.js';
import { AppError } from '../../utils/app-error.js';
export async function getSettings(userId: string) {
  const row = await AccountSettings.findOne({ userId }).lean();
  return accountSettingsSchema.parse(row?.preferences ?? {});
}
export async function updateSettings(userId: string, patch: z.infer<typeof settingsPatchSchema>) {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'notifications' || key === 'privacy')
      for (const [child, item] of Object.entries(value as object))
        fields[`preferences.${key}.${child}`] = item;
    else fields[`preferences.${key}`] = value;
  }
  try {
    await AccountSettings.updateOne({ userId }, { $set: fields }, { upsert: true });
  } catch (error) {
    if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 11000) throw error;
    await AccountSettings.updateOne({ userId }, { $set: fields });
  }
  return getSettings(userId);
}
export async function passwordCheck(userId: string, password: string) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || !(await verifyPassword(password, user.passwordHash)))
    throw new AppError(403, 'INVALID_PASSWORD', 'Your current password is incorrect');
  return user;
}
export async function listSessions(userId: string, current: string) {
  const rows = await Session.find({ userId, revokedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return rows.map((row) => ({
    id: String(row._id),
    device: row.device ?? 'Unknown device',
    current: String(row._id) === current,
    createdAt: row.createdAt,
    lastActiveAt: row.updatedAt,
    expiresAt: row.expiresAt,
  }));
}
export async function revokeSession(userId: string, id: string) {
  const row = await Session.findOneAndUpdate(
    { _id: id, userId },
    { $set: { revokedAt: new Date() } },
  );
  if (!row) throw new AppError(404, 'SESSION_NOT_FOUND', 'Session not found');
}
export async function activity(userId: string, before?: Date) {
  const rows = await LoginActivity.find({
    userId,
    ...(before ? { createdAt: { $lt: before } } : {}),
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return rows.map((row) => ({
    id: String(row._id),
    event: row.event,
    device: row.device ?? 'Unknown device',
    createdAt: row.createdAt,
  }));
}
export async function recordLogin(userId: string, sessionId: string, device: string) {
  await LoginActivity.create({
    userId,
    sessionId,
    device,
    event: 'Signed in',
    expiresAt: new Date(Date.now() + 90 * 86400000),
  });
}
export async function blocked(userId: string) {
  const rows = await BlockedUser.find({ userId }).sort({ createdAt: -1 }).limit(100).lean();
  return Promise.all(
    rows.map(async (row) => ({
      id: String(row.blockedId),
      name: (await User.findById(row.blockedId).select('name'))?.name ?? 'Account unavailable',
    })),
  );
}
export async function block(userId: string, blockedId: string, enabled: boolean) {
  if (userId === blockedId) throw new AppError(400, 'INVALID_BLOCK', 'You cannot block yourself');
  if (enabled) {
    if (!(await User.exists({ _id: blockedId })))
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    await BlockedUser.updateOne(
      { userId, blockedId },
      { $setOnInsert: { userId, blockedId } },
      { upsert: true },
    );
  } else await BlockedUser.deleteOne({ userId, blockedId });
}
export async function contactAllowed(sender: string, receiver: string) {
  const [settings, blocked, user, senderUser] = await Promise.all([
    getSettings(receiver),
    BlockedUser.exists({
      $or: [
        { userId: sender, blockedId: receiver },
        { userId: receiver, blockedId: sender },
      ],
    }),
    User.findById(receiver),
    User.findById(sender),
  ]);
  if (
    blocked ||
    !user ||
    user.accountStatus !== 'active' ||
    !settings.allowMessages ||
    settings.privacy.contact === 'Nobody'
  )
    return false;
  if (settings.privacy.contact === 'Verified accounts' && !senderUser?.emailVerified) return false;
  if (settings.privacy.contact === 'People I contact')
    return Boolean(
      await Conversation.exists({
        $or: [
          { tenantId: sender, ownerId: receiver },
          { tenantId: receiver, ownerId: sender },
        ],
      }),
    );
  return true;
}
export async function phoneVisible(viewer: string, owner: string) {
  if (viewer === owner) return true;
  if (!(await contactAllowed(viewer, owner))) return false;
  const settings = await getSettings(owner);
  if (settings.privacy.phone === 'Only me') return false;
  if (settings.privacy.phone === 'People I contact')
    return Boolean(
      await Conversation.exists({
        $or: [
          { tenantId: viewer, ownerId: owner },
          { tenantId: owner, ownerId: viewer },
        ],
      }),
    );
  return (
    settings.privacy.phone === 'Everyone' ||
    Boolean(await User.exists({ _id: viewer, emailVerified: true }))
  );
}
export const supportSchema = z
  .object({
    requestId: z.string().uuid(),
    kind: z.enum(['contact-support', 'report-problem', 'report-listing', 'feedback']),
    subject: z.string().trim().min(3).max(120),
    message: z.string().trim().min(20).max(4000),
    reference: z.string().trim().max(500).default(''),
  })
  .strict()
  .refine(
    (v) => v.kind !== 'report-listing' || v.reference.length >= 3,
    'Provide the listing reference',
  );
export async function submitRequest(userId: string, input: z.infer<typeof supportSchema>) {
  const row = await SupportRequest.findOneAndUpdate(
    { userId, requestId: input.requestId },
    { $setOnInsert: { ...input, userId } },
    { upsert: true, returnDocument: 'after' },
  );
  return { id: String(row._id), status: row.status, createdAt: row.createdAt };
}
export async function accountAction(
  userId: string,
  password: string,
  action: 'deactivate' | 'delete',
) {
  const user = await passwordCheck(userId, password);
  await mongoose.connection.transaction(async (session) => {
    const updated = await User.updateOne(
      { _id: userId, passwordHash: user.passwordHash },
      {
        $set: {
          accountStatus: action === 'delete' ? 'deletion_requested' : 'deactivated',
          accountActionAt: new Date(),
        },
        $inc: { tokenVersion: 1 },
      },
      { session },
    );
    if (!updated.modifiedCount)
      throw new AppError(409, 'CREDENTIALS_CHANGED', 'Credentials changed; sign in again');
    if (action === 'delete')
      await SupportRequest.updateOne(
        { userId, requestId: `deletion-${userId}` },
        {
          $setOnInsert: {
            userId,
            requestId: `deletion-${userId}`,
            kind: 'account-deletion',
            subject: 'Account deletion request',
            message: 'Account owner requested permanent deletion after password verification.',
            status: 'received',
          },
        },
        { upsert: true, session },
      );
    await Session.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { session },
    );
  });
  return { status: action === 'delete' ? 'deletion_requested' : 'deactivated' };
}
