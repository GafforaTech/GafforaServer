import type { UserDocument } from './user.model.js';
export function userDto(user: UserDocument) {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    phone: user.phone ?? null,
    accountType: user.accountType ?? 'tenant',
    agencyName: user.agencyName ?? null,
    officeAddress: user.officeAddress ?? null,
    agentVerification: user.agentVerification ?? 'not_applicable',
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
  };
}
