import type { UserDocument } from './user.model.js';
export function userDto(user: UserDocument) {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    avatarAssetId: user.avatarAssetId?.toString() ?? null,
    phone: user.phone ?? null,
    gender: user.gender ?? null,
    recoveryEmail: user.recoveryEmail ?? null,
    recoveryEmailVerified: user.recoveryEmailVerified ?? false,
    currentLocation: user.toObject().currentLocation ?? null,
    accountType: user.accountType ?? 'tenant',
    agencyName: user.agencyName ?? null,
    officeAddress: user.officeAddress ?? null,
    agentVerification: user.agentVerification ?? 'not_applicable',
    onboardingStatus: user.onboardingStatus ?? 'pending',
    preferenceRevision: user.preferenceRevision ?? 0,
    preferences: user.toObject().preferences ?? {},
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
  };
}
