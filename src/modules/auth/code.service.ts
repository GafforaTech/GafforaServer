import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { env } from '../../config/env.config.js';
import { AppError } from '../../utils/app-error.js';
import { AuthChallenge } from './code.model.js';
import { User } from '../users/user.model.js';
import { enqueueMail, deliverQueuedMail } from '../email/email.service.js';
import { hashToken, randomToken } from '../../services/token.service.js';
type Purpose = 'signup' | 'reset' | 'recovery';
const digest = (id: string, code: string) =>
  createHmac('sha256', env.JWT_REFRESH_SECRET).update(`otp:${id}:${code}`).digest('hex');
const invalid = () =>
  new AppError(400, 'INVALID_CODE', 'Invalid or expired code. Request a new code if needed.');
export async function createCode(
  email: string,
  purpose: Purpose | 'recovery-email',
  name: string,
  session: ClientSession,
  challengeId = `${purpose}:${email}`,
) {
  const id = challengeId;
  const previous = await AuthChallenge.findById(id).session(session);
  if (previous && previous.requestedAt.getTime() > Date.now() - 30000)
    throw new AppError(429, 'CODE_COOLDOWN', 'Wait 30 seconds before requesting another code');
  const code = randomInt(0, 1000000).toString().padStart(6, '0');
  await AuthChallenge.findOneAndUpdate(
    { _id: id },
    {
      $set: {
        digest: digest(id, code),
        attempts: 0,
        requestedAt: new Date(),
        expiresAt: new Date(Date.now() + 600000),
      },
    },
    { upsert: true, session },
  );
  return enqueueMail(
    {
      to: email,
      template: purpose === 'signup' || purpose === 'recovery-email' ? 'verification' : 'reset',
      variables: { name, token: code },
    },
    session,
  );
}
export async function requestCode(email: string, purpose: Purpose) {
  let mailId: string | undefined;
  await mongoose.connection.transaction(async (session) => {
    const user = await User.findOne({
      email,
      ...(purpose === 'signup'
        ? { emailVerified: false }
        : purpose === 'recovery'
          ? { recoveryEmailVerified: true, recoveryEmail: { $type: 'string' } }
          : {}),
    }).session(session);
    if (user)
      mailId = await createCode(
        purpose === 'recovery' ? user.recoveryEmail! : email,
        purpose,
        user.name,
        session,
        `${purpose}:${email}`,
      );
  });
  if (mailId) await deliverQueuedMail(mailId);
}
export async function verifyCode(email: string, purpose: Purpose, code: string) {
  const id = `${purpose}:${email}`;
  const challenge = await checkCode(id, code);
  const resetToken = purpose !== 'signup' ? randomToken() : null;
  const signupToken = purpose === 'signup' ? randomToken() : null;
  await mongoose.connection.transaction(async (session) => {
    const consumed = await AuthChallenge.deleteOne(
      { _id: id, digest: challenge.digest, expiresAt: { $gt: new Date() } },
      { session },
    );
    if (!consumed.deletedCount) throw invalid();
    const user = await User.findOneAndUpdate(
      {
        email,
        ...(purpose === 'signup'
          ? { emailVerified: false }
          : purpose === 'recovery'
            ? { recoveryEmailVerified: true }
            : {}),
      },
      purpose === 'signup'
        ? {
            $set: {
              emailVerified: true,
              signupHash: hashToken(signupToken!),
              signupExpires: new Date(Date.now() + 600000),
            },
            $unset: { verificationHash: 1, verificationExpires: 1 },
          }
        : {
            $set: {
              resetHash: hashToken(resetToken!),
              resetExpires: new Date(Date.now() + 600000),
            },
          },
      { session, returnDocument: 'after' },
    );
    if (!user) throw invalid();
    if (purpose === 'signup')
      await enqueueMail(
        { to: email, template: 'welcome', variables: { name: user.name } },
        session,
      );
  });
  return { resetToken, signupToken };
}

export async function checkCode(id: string, code: string) {
  // Count attempts atomically, including failures; never roll them back with the transaction.
  const challenge = await AuthChallenge.findOneAndUpdate(
    { _id: id, attempts: { $lt: 5 }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).select('+digest');
  if (
    !challenge ||
    !timingSafeEqual(Buffer.from(challenge.digest, 'hex'), Buffer.from(digest(id, code), 'hex'))
  )
    throw invalid();
  return challenge;
}
