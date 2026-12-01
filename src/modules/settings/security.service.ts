import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import mongoose from 'mongoose';
import { env } from '../../config/env.config.js';
import { AccountSecurity, LoginChallenge } from './security.model.js';
import { User, type UserDocument } from '../users/user.model.js';
import { hashToken, randomToken } from '../../services/token.service.js';
import { AppError } from '../../utils/app-error.js';
import { passwordCheck } from './settings.service.js';
import { Session } from '../auth/auth.repository.js';
const invalid = () =>
  new AppError(403, 'INVALID_SECOND_FACTOR', 'Invalid or expired authentication code');
function encrypt(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(env.MAIL_ENCRYPTION_KEY, 'hex'), iv);
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((v) => v.toString('base64')).join('.');
}
function decrypt(value: string) {
  const [iv, tag, data] = value.split('.').map((v) => Buffer.from(v, 'base64'));
  if (!iv || !tag || !data) throw invalid();
  const cipher = createDecipheriv('aes-256-gcm', Buffer.from(env.MAIL_ENCRYPTION_KEY, 'hex'), iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data), cipher.final()]).toString('utf8');
}
const totp = (secret: string, label = 'Gaffora') =>
  new OTPAuth.TOTP({
    issuer: 'Gaffora',
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });
function step(secret: string, code: string) {
  const delta = totp(secret).validate({ token: code, window: 1 });
  if (delta === null) throw invalid();
  return Math.floor(Date.now() / 30000) + delta;
}
export async function securityStatus(userId: string) {
  return {
    enabled: Boolean((await AccountSecurity.findOne({ userId }))?.enabled),
    method: 'authenticator' as const,
  };
}
export async function setup(userId: string, password: string) {
  const user = await passwordCheck(userId, password);
  if ((await securityStatus(userId)).enabled)
    throw new AppError(409, 'ALREADY_ENABLED', 'Disable your existing authenticator first');
  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  await AccountSecurity.updateOne(
    { userId },
    { $set: { pendingSecret: encrypt(secret), pendingExpires: new Date(Date.now() + 600000) } },
    { upsert: true },
  );
  return { secret, uri: totp(secret, user.email).toString(), expiresIn: 600 };
}
export async function confirmSetup(userId: string, code: string, currentSession: string) {
  const security = await AccountSecurity.findOne({
    userId,
    enabled: false,
    pendingExpires: { $gt: new Date() },
  }).select('+pendingSecret');
  if (!security?.pendingSecret) throw invalid();
  const currentStep = step(decrypt(security.pendingSecret), code);
  const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(10).toString('hex'));
  await mongoose.connection.transaction(async (session) => {
    const updated = await AccountSecurity.updateOne(
      { _id: security._id, enabled: false, pendingSecret: security.pendingSecret },
      {
        $set: {
          enabled: true,
          secret: security.pendingSecret,
          lastStep: currentStep,
          recoveryHashes: recoveryCodes.map(hashToken),
        },
        $unset: { pendingSecret: 1, pendingExpires: 1 },
      },
      { session },
    );
    if (!updated.modifiedCount) throw invalid();
    await User.updateOne(
      { _id: userId },
      { $unset: { signupHash: 1, signupExpires: 1 } },
      { session },
    );
    await Session.updateMany(
      { userId, _id: { $ne: currentSession }, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { session },
    );
  });
  return { recoveryCodes };
}
async function consumeFactor(userId: string, code: string, session: mongoose.ClientSession) {
  const security = await AccountSecurity.findOne({ userId, enabled: true })
    .select('+secret +recoveryHashes')
    .session(session);
  if (!security?.secret) throw invalid();
  if (/^[a-f0-9]{20}$/.test(code)) {
    const updated = await AccountSecurity.updateOne(
      { _id: security._id, recoveryHashes: hashToken(code) },
      { $pull: { recoveryHashes: hashToken(code) } },
      { session },
    );
    if (!updated.modifiedCount) throw invalid();
  } else {
    const currentStep = step(decrypt(security.secret), code);
    const updated = await AccountSecurity.updateOne(
      { _id: security._id, lastStep: { $lt: currentStep } },
      { $set: { lastStep: currentStep } },
      { session },
    );
    if (!updated.modifiedCount) throw invalid();
  }
}
export async function disable(userId: string, password: string, code: string) {
  await passwordCheck(userId, password);
  await mongoose.connection.transaction(async (session) => {
    await consumeFactor(userId, code, session);
    await AccountSecurity.updateOne(
      { userId },
      {
        $set: { enabled: false, recoveryHashes: [] },
        $unset: { secret: 1, pendingSecret: 1, pendingExpires: 1 },
      },
      { session },
    );
    await LoginChallenge.deleteMany({ userId }, { session });
  });
}
export async function challengeLogin(userId: string, version: number, device: string) {
  const token = randomToken();
  await LoginChallenge.create({
    _id: hashToken(token),
    userId,
    version,
    device,
    expiresAt: new Date(Date.now() + 300000),
  });
  return { requiresTwoFactor: true as const, challengeToken: token };
}
export async function verifyLogin<T>(
  token: string,
  code: string,
  create: (user: UserDocument, session: mongoose.ClientSession, device: string) => Promise<T>,
) {
  const challenge = await LoginChallenge.findOneAndUpdate(
    { _id: hashToken(token), attempts: { $lt: 5 }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  );
  if (!challenge) throw invalid();
  return mongoose.connection.transaction(async (session) => {
    const user = await User.findById(challenge.userId).session(session);
    if (
      !user ||
      user.tokenVersion !== challenge.version ||
      user.accountStatus === 'deletion_requested'
    )
      throw invalid();
    await consumeFactor(user.id, code, session);
    const consumed = await LoginChallenge.deleteOne(
      { _id: challenge._id, expiresAt: { $gt: new Date() } },
      { session },
    );
    if (!consumed.deletedCount) throw invalid();
    if (user.accountStatus === 'deactivated') {
      user.accountStatus = 'active';
      await user.save({ session });
    }
    return create(user, session, challenge.device ?? 'Unknown device');
  });
}
