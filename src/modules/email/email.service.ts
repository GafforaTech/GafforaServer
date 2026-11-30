import { AppError } from '../../utils/app-error.js';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import type { ClientSession } from 'mongoose';
import { env } from '../../config/env.config.js';
import { logger } from '../../utils/logger.util.js';
import { MailOutbox } from './email.model.js';
import { renderMail } from './email.templates.js';
import type { MailProvider, MailRequest } from './email.types.js';
const requestSchema = z.object({
  to: z.email(),
  template: z.enum(['verification', 'reset', 'welcome', 'passwordChanged', 'security']),
  variables: z.record(z.string(), z.string()),
});
export function encryptMail(value: MailRequest) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(env.MAIL_ENCRYPTION_KEY, 'hex'), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}
export function decryptMail(value: string): MailRequest {
  const data = Buffer.from(value, 'base64');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(env.MAIL_ENCRYPTION_KEY, 'hex'),
    data.subarray(0, 12),
  );
  decipher.setAuthTag(data.subarray(12, 28));
  return requestSchema.parse(
    JSON.parse(
      Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8'),
    ),
  );
}
export async function enqueueMail(input: MailRequest, session?: ClientSession) {
  const mail = requestSchema.parse(input);
  const [job] = await MailOutbox.create(
    [{ payload: encryptMail(mail) }],
    session ? { session } : {},
  );
  if (!job) throw new Error('Failed to enqueue mail');
  return job.id;
}
const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  // Port 465 starts with TLS; STARTTLS is required only on non-implicit connections.
  requireTLS: !env.SMTP_SECURE && (Boolean(env.SMTP_USER) || env.NODE_ENV === 'production'),
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
});
export const smtpProvider: MailProvider = {
  async send(to, message, id) {
    const result = await transport.sendMail({
      from: { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL },
      to,
      ...message,
      messageId: `<${id}@${env.SMTP_FROM_EMAIL.split('@')[1]}>`,
    });
    if (!result.accepted.length || result.rejected.length)
      throw new Error('SMTP did not accept recipient');
  },
};
export async function drainMailOutbox(
  provider: MailProvider = smtpProvider,
  limit = 20,
  jobId?: string,
) {
  let count = 0;
  for (; count < limit; count++) {
    const now = new Date();
    const leaseId = randomUUID();
    const job = await MailOutbox.findOneAndUpdate(
      {
        ...(jobId ? { _id: jobId } : {}),
        attempts: { $lt: 5 },
        $or: [
          { status: 'queued', nextAttemptAt: { $lte: now } },
          { status: 'processing', leaseUntil: { $lte: now } },
        ],
      },
      {
        $set: { status: 'processing', leaseUntil: new Date(Date.now() + 120000), leaseId },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' },
    ).select('+payload');
    if (!job) break;
    try {
      const input = decryptMail(job.payload);
      await provider.send(input.to, renderMail(input), job.id);
      await MailOutbox.updateOne(
        { _id: job._id, leaseId },
        {
          $set: { status: 'accepted', acceptedAt: new Date(), payload: '' },
          $unset: { leaseId: 1, leaseUntil: 1 },
        },
      );
      logger.info({ mailId: job.id }, 'SMTP accepted mail; delivery unconfirmed');
    } catch {
      await MailOutbox.updateOne(
        { _id: job._id, leaseId },
        {
          $set: {
            status: job.attempts >= 5 ? 'failed' : 'queued',
            nextAttemptAt: new Date(Date.now() + 2 ** job.attempts * 30000),
          },
          $unset: { leaseId: 1, leaseUntil: 1 },
        },
      );
      logger.warn({ mailId: job.id, attempt: job.attempts }, 'Mail attempt failed');
    }
  }
  // A worker can terminate after claiming the final attempt; make those expired leases visible as failed.
  await MailOutbox.updateMany(
    { status: 'processing', attempts: { $gte: 5 }, leaseUntil: { $lte: new Date() } },
    { $set: { status: 'failed' }, $unset: { leaseId: 1, leaseUntil: 1 } },
  );
  return count;
}
export async function verifyMailTransport() {
  await transport.verify();
}

export function closeMailTransport() {
  transport.close();
}

export async function mailStatus(id: string) {
  const job = await MailOutbox.findById(id).select('status attempts acceptedAt createdAt').lean();
  if (!job) throw new AppError(404, 'NOT_FOUND', 'Mail job not found');
  return {
    id: job._id.toString(),
    status: job.status,
    attempts: job.attempts,
    acceptedAt: job.acceptedAt ?? null,
    createdAt: job.createdAt,
  };
}

// Await the first attempt before returning from a serverless invocation.
// Failed deliveries remain durable for mail:worker retries.
export async function deliverQueuedMail(jobId: string) {
  await drainMailOutbox(smtpProvider, 1, jobId);
}
