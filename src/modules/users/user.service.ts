import { User } from './user.model.js';
import { findUser } from './user.repository.js';
import { userDto } from './user.dto.js';
import { AppError } from '../../utils/app-error.js';
import type { z } from 'zod';
import type { listUsersSchema } from './user.validator.js';
export async function getUser(id: string) {
  const user = await findUser(id);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return userDto(user);
}
export async function updateUser(id: string, name: string) {
  const user = await User.findByIdAndUpdate(
    id,
    { $set: { name } },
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
