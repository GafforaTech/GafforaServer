import { securityStatus, challengeLogin, verifyLogin } from '../settings/security.service.js';
import { LoginActivity } from '../settings/settings.model.js';
import { createCode } from './code.service.js';
import mongoose from 'mongoose';
import { User, type UserDocument } from '../users/user.model.js';
import { userDto } from '../users/user.dto.js';
import { Session } from './auth.repository.js';
import type { RegisterDto, LoginDto } from './auth.dto.js';
import { hashPassword, verifyPassword } from '../../services/password.service.js';
import { issueToken, verifyToken } from '../../services/jwt.service.js';
import { randomToken, hashToken } from '../../services/token.service.js';
import { enqueueMail, deliverQueuedMail } from '../email/email.service.js';
import { env } from '../../config/env.config.js';
import { AppError } from '../../utils/app-error.js';
let fallbackHash: Promise<string> | undefined;
const invalid = () => new AppError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
export async function register(input: RegisterDto) {
  let mailId: string | undefined;
  const passwordHash = await hashPassword(input.password);
  const token = randomToken();
  const user = new User({
    email: input.email,
    name: input.accountType === 'agent' ? input.agencyName : input.name,
    phone: input.phone,
    accountType: input.accountType,
    agencyName: input.accountType === 'agent' ? input.agencyName : undefined,
    officeAddress: input.accountType === 'agent' ? input.officeAddress : undefined,
    agentVerification: input.accountType === 'agent' ? 'pending' : 'not_applicable',
    passwordHash,
    verificationHash: hashToken(token),
    verificationExpires: new Date(Date.now() + 86400000),
  });
  try {
    await mongoose.connection.transaction(async (session) => {
      await user.save({ session });
      if (input.delivery === 'code') {
        user.verificationHash = undefined;
        user.verificationExpires = undefined;
        await user.save({ session });
        mailId = await createCode(user.email, 'signup', user.name, session);
      } else
        await enqueueMail(
          { to: user.email, template: 'verification', variables: { name: user.name, token } },
          session,
        );
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000)
      throw new AppError(409, 'ACCOUNT_EXISTS', 'An account with this email already exists');
    throw error;
  }
  if (mailId) await deliverQueuedMail(mailId);
  return userDto(user);
}
export async function login(input: LoginDto, device = 'Unknown device') {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  // A real bcrypt operation also runs for unknown users to reduce account-timing differences.
  fallbackHash ??= hashPassword(randomToken());
  const fallback = await fallbackHash;
  const valid = await verifyPassword(input.password, user?.passwordHash ?? fallback);
  if (!user || !valid) throw invalid();
  if (!user.emailVerified)
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email before signing in');
  if (user.accountStatus === 'deletion_requested')
    throw new AppError(
      403,
      'DELETION_PENDING',
      'Your account deletion request is pending. Contact support to cancel it.',
    );
  if ((await securityStatus(user.id)).enabled)
    return challengeLogin(user.id, user.tokenVersion, device);
  if (user.accountStatus === 'deactivated') {
    user.accountStatus = 'active';
    await user.save();
  }
  return createSession(user, undefined, device);
}
async function createSession(
  user: UserDocument,
  session?: mongoose.ClientSession,
  device = 'Unknown device',
) {
  const sessionId = new mongoose.Types.ObjectId();
  const refreshToken = issueToken('refresh', user.id, sessionId.toString(), user.tokenVersion);
  await Session.create(
    [
      {
        _id: sessionId,
        device,
        userId: user._id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + env.JWT_REFRESH_EXPIRES_IN * 1000),
      },
    ],
    session ? { session } : {},
  );
  await LoginActivity.create(
    [
      {
        userId: user._id,
        sessionId,
        device,
        event: 'Signed in',
        expiresAt: new Date(Date.now() + 90 * 86400000),
      },
    ],
    session ? { session } : {},
  );
  return {
    user: userDto(user),
    accessToken: issueToken('access', user.id, sessionId.toString(), user.tokenVersion),
    refreshToken,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  };
}
export async function completeSignup(token: string) {
  return mongoose.connection.transaction(async (session) => {
    const user = await User.findOneAndUpdate(
      { signupHash: hashToken(token), signupExpires: { $gt: new Date() }, emailVerified: true },
      { $unset: { signupHash: 1, signupExpires: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!user)
      throw new AppError(
        401,
        'SIGNUP_EXPIRED',
        'Please sign in to continue. Your email is already verified.',
      );
    return createSession(user, session);
  });
}
export async function refresh(token: string) {
  const claims = verifyToken(token, 'refresh');
  const user = await User.findById(claims.sub);
  if (!user || user.accountStatus !== 'active' || user.tokenVersion !== claims.version)
    throw invalid();
  const nextToken = issueToken('refresh', user.id, claims.sid, user.tokenVersion);
  const session = await Session.findOneAndUpdate(
    {
      _id: claims.sid,
      userId: user._id,
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { tokenHash: hashToken(nextToken) } },
  );
  if (!session) {
    // A valid signed stale token proves session reuse: invalidate the entire session.
    await Session.updateOne(
      { _id: claims.sid, userId: user._id },
      { $set: { revokedAt: new Date() } },
    );
    throw new AppError(401, 'SESSION_REVOKED', 'Session expired or refresh token reused');
  }
  return {
    accessToken: issueToken('access', user.id, claims.sid, user.tokenVersion),
    refreshToken: nextToken,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  };
}
export async function logout(userId: string, sessionId: string) {
  await Session.updateOne({ _id: sessionId, userId }, { $set: { revokedAt: new Date() } });
}
export async function invalidateSessions(userId: string) {
  await User.updateOne(
    { _id: userId },
    { $inc: { tokenVersion: 1 }, $unset: { signupHash: 1, signupExpires: 1 } },
  );
  await Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}
export async function forgotPassword(email: string) {
  const token = randomToken();
  await mongoose.connection.transaction(async (session) => {
    const user = await User.findOneAndUpdate(
      { email },
      { $set: { resetHash: hashToken(token), resetExpires: new Date(Date.now() + 1800000) } },
      { returnDocument: 'after', session },
    );
    if (user)
      await enqueueMail(
        { to: user.email, template: 'reset', variables: { name: user.name, token } },
        session,
      );
  });
}
export async function resetPassword(token: string, password: string) {
  const passwordHash = await hashPassword(password);
  await mongoose.connection.transaction(async (session) => {
    const user = await User.findOneAndUpdate(
      { resetHash: hashToken(token), resetExpires: { $gt: new Date() } },
      {
        $set: { passwordHash },
        $unset: { resetHash: 1, resetExpires: 1, signupHash: 1, signupExpires: 1 },
        $inc: { tokenVersion: 1 },
      },
      { returnDocument: 'after', session },
    );
    if (!user) throw new AppError(400, 'INVALID_RESET_TOKEN', 'Invalid or expired reset token');
    await Session.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { session },
    );
    await enqueueMail(
      { to: user.email, template: 'passwordChanged', variables: { name: user.name } },
      session,
    );
  });
}
export async function changePassword(userId: string, currentPassword: string, password: string) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) throw invalid();
  const passwordHash = await hashPassword(password);
  await mongoose.connection.transaction(async (session) => {
    const updated = await User.updateOne(
      { _id: userId, passwordHash: user.passwordHash },
      {
        $set: { passwordHash },
        $unset: { resetHash: 1, resetExpires: 1, signupHash: 1, signupExpires: 1 },
        $inc: { tokenVersion: 1 },
      },
      { session },
    );
    if (!updated.modifiedCount)
      throw new AppError(409, 'CREDENTIALS_CHANGED', 'Credentials changed; sign in again');
    await Session.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { session },
    );
    await enqueueMail(
      { to: user.email, template: 'passwordChanged', variables: { name: user.name } },
      session,
    );
  });
}
export async function resendVerification(email: string) {
  const token = randomToken();
  await mongoose.connection.transaction(async (session) => {
    const user = await User.findOneAndUpdate(
      { email, emailVerified: false },
      {
        $set: {
          verificationHash: hashToken(token),
          verificationExpires: new Date(Date.now() + 86400000),
        },
      },
      { returnDocument: 'after', session },
    );
    if (user)
      await enqueueMail(
        { to: user.email, template: 'verification', variables: { name: user.name, token } },
        session,
      );
  });
}
export async function verifyEmail(token: string) {
  await mongoose.connection.transaction(async (session) => {
    const user = await User.findOneAndUpdate(
      {
        verificationHash: hashToken(token),
        verificationExpires: { $gt: new Date() },
        emailVerified: false,
      },
      { $set: { emailVerified: true }, $unset: { verificationHash: 1, verificationExpires: 1 } },
      { returnDocument: 'after', session },
    );
    if (!user)
      throw new AppError(
        400,
        'INVALID_VERIFICATION_TOKEN',
        'Invalid or expired verification token',
      );
    await enqueueMail(
      { to: user.email, template: 'welcome', variables: { name: user.name } },
      session,
    );
  });
}

export const completeTwoFactorLogin = (token: string, code: string) =>
  verifyLogin(token, code, createSession);
