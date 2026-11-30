import { StorageAsset } from '../storage/storage.model.js';
import { User } from './user.model.js';
import { findUser } from './user.repository.js';
import { userDto } from './user.dto.js';
import { AppError } from '../../utils/app-error.js';
import type { z } from 'zod';
import type { listUsersSchema, onboardingSchema, updateUserSchema } from './user.validator.js';
export async function getUser(id: string) {
  const user = await findUser(id);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return userDto(user);
}
export async function updateUser(id: string, input: z.infer<typeof updateUserSchema>) {
  if (
    input.avatarAssetId &&
    !(await StorageAsset.exists({
      _id: input.avatarAssetId,
      owner: id,
      status: 'ready',
      mimeType: { $in: ['image/jpeg', 'image/png', 'image/webp'] },
    }))
  )
    throw new AppError(400, 'INVALID_AVATAR', 'Choose an uploaded image belonging to your account');
  const user = await User.findByIdAndUpdate(
    id,
    { $set: input },
    { returnDocument: 'after', runValidators: true },
  );
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return userDto(user);
}
export async function listUsers(input: z.infer<typeof listUsersSchema>) {
  const search = input.search?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = {
    ...(input.role ? { role: input.role } : {}),
    ...(search ? { name: { $regex: search, $options: 'i' } } : {}),
  };
  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ [input.sort]: input.order === 'asc' ? 1 : -1, _id: 1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit),
    User.countDocuments(filter),
  ]);
  return {
    users: users.map(userDto),
    meta: { page: input.page, limit: input.limit, total, pages: Math.ceil(total / input.limit) },
  };
}

export async function saveOnboarding(id: string, input: z.infer<typeof onboardingSchema>) {
  const user = await findUser(id);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  if (!user.emailVerified) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first');
  const accountType = user.accountType ?? 'tenant';
  if (input.action === 'complete' && input.preferences.accountType !== accountType)
    throw new AppError(400, 'ACCOUNT_TYPE_MISMATCH', 'Preferences must match your account type');
  const update =
    input.action === 'complete'
      ? (() => {
          const { accountType: _accountType, ...preferences } = input.preferences;
          return {
            $set: { preferences, onboardingStatus: 'completed' },
            $inc: { preferenceRevision: 1 },
          };
        })()
      : {
          $set: {
            onboardingStatus: user.onboardingStatus === 'completed' ? 'completed' : 'skipped',
          },
        };
  const saved = await User.findOneAndUpdate(
    {
      _id: id,
      ...(accountType === 'tenant'
        ? { $or: [{ accountType: 'tenant' }, { accountType: { $exists: false } }] }
        : { accountType }),
    },
    update,
    {
      returnDocument: 'after',
      runValidators: true,
    },
  );
  if (!saved)
    throw new AppError(409, 'PROFILE_CHANGED', 'Your profile changed. Reload and try again.');
  return userDto(saved);
}
