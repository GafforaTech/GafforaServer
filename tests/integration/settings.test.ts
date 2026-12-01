import { beforeAll, afterAll, beforeEach, it, expect, vi } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import * as OTPAuth from 'otpauth';
import { randomUUID } from 'node:crypto';
vi.mock('../../src/modules/email/email.service.js', () => ({
  enqueueMail: vi.fn().mockResolvedValue('mail'),
  deliverQueuedMail: vi.fn(),
}));
import { app } from '../../src/app.js';
import { User } from '../../src/modules/users/user.model.js';
import { hashPassword } from '../../src/services/password.service.js';
import {
  AccountSettings,
  BlockedUser,
  SupportRequest,
  LoginActivity,
} from '../../src/modules/settings/settings.model.js';
import { AccountSecurity, LoginChallenge } from '../../src/modules/settings/security.model.js';
import { Session } from '../../src/modules/auth/auth.repository.js';
import { Conversation } from '../../src/modules/chat/chat.model.js';
let mongo: MongoMemoryReplSet;
const password = 'StrongPassword123';
async function account(email = 'settings@example.test') {
  const user = await User.create({
    email,
    name: 'Settings tester',
    passwordHash: await hashPassword(password),
    emailVerified: true,
  });
  const login = await request(app)
    .post('/api/v1/auth/login')
    .set('x-device-name', 'Test phone')
    .send({ email, password })
    .expect(200);
  return { user, ...login.body.data, auth: `Bearer ${login.body.data.accessToken}` };
}
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all(
    [
      User,
      AccountSettings,
      BlockedUser,
      SupportRequest,
      LoginActivity,
      AccountSecurity,
      LoginChallenge,
      Session,
    ].map((m) => m.init()),
  );
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
});
it('validates, merges and isolates persisted settings', async () => {
  const a = await account();
  const b = await account('other@example.test');
  await request(app).get('/api/v1/settings').expect(401);
  await request(app)
    .patch('/api/v1/settings')
    .set('Authorization', a.auth)
    .send({ notifications: { marketing: true }, currency: 'USD' })
    .expect(200);
  await request(app)
    .patch('/api/v1/settings')
    .set('Authorization', a.auth)
    .send({ notifications: { sms: true } })
    .expect(200);
  const read = await request(app).get('/api/v1/settings').set('Authorization', a.auth).expect(200);
  expect(read.body.data.notifications).toMatchObject({
    sms: true,
    marketing: true,
    security: true,
    email: true,
  });
  const other = await request(app).get('/api/v1/settings').set('Authorization', b.auth).expect(200);
  expect(other.body.data.currency).toBe('NGN');
  await request(app)
    .patch('/api/v1/settings')
    .set('Authorization', a.auth)
    .send({ notifications: { security: false } })
    .expect(400);
  await request(app)
    .patch('/api/v1/settings')
    .set('Authorization', a.auth)
    .send({ privacy: { phone: 'Invalid' } })
    .expect(400);
  await request(app)
    .patch('/api/v1/settings')
    .set('Authorization', a.auth)
    .send({ userId: b.user.id })
    .expect(400);
});
it('lists genuine sessions and denies revocation of another account', async () => {
  const a = await account();
  const b = await account('other@example.test');
  const list = await request(app)
    .get('/api/v1/settings/sessions')
    .set('Authorization', a.auth)
    .expect(200);
  expect(list.body.data[0]).toMatchObject({ current: true, device: 'Test phone' });
  const id = list.body.data[0].id;
  await request(app)
    .delete(`/api/v1/settings/sessions/${id}`)
    .set('Authorization', b.auth)
    .expect(404);
  const activity = await request(app)
    .get('/api/v1/settings/login-activity')
    .set('Authorization', a.auth)
    .expect(200);
  expect(activity.body.data[0].event).toBe('Signed in');
  await request(app)
    .delete(`/api/v1/settings/sessions/${id}`)
    .set('Authorization', a.auth)
    .expect(200);
  await request(app).get('/api/v1/users/me').set('Authorization', a.auth).expect(401);
});
it('accepts support requests idempotently without exposing another account', async () => {
  const a = await account();
  const input = {
    requestId: randomUUID(),
    kind: 'report-listing',
    subject: 'Suspicious listing',
    message: 'This listing is impersonating a property owner.',
    reference: 'listing123',
  };
  const first = await request(app)
    .post('/api/v1/settings/support-requests')
    .set('Authorization', a.auth)
    .send(input)
    .expect(201);
  const retry = await request(app)
    .post('/api/v1/settings/support-requests')
    .set('Authorization', a.auth)
    .send(input)
    .expect(201);
  expect(retry.body.data.id).toBe(first.body.data.id);
  expect(await SupportRequest.countDocuments()).toBe(1);
});
it('deactivates and revokes refresh credentials, then reactivates with password', async () => {
  const a = await account();
  await request(app)
    .post('/api/v1/settings/account/deactivate')
    .set('Authorization', a.auth)
    .send({ currentPassword: 'wrong' })
    .expect(403);
  await request(app)
    .post('/api/v1/settings/account/deactivate')
    .set('Authorization', a.auth)
    .send({ currentPassword: password })
    .expect(200);
  await request(app)
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: a.refreshToken })
    .expect(401);
  await request(app).post('/api/v1/auth/login').send({ email: a.user.email, password }).expect(200);
  expect((await User.findById(a.user.id))?.accountStatus).toBe('active');
});
it('records deletion requests without silently deleting data', async () => {
  const a = await account();
  await request(app)
    .post('/api/v1/settings/account/delete')
    .set('Authorization', a.auth)
    .send({ currentPassword: password })
    .expect(200);
  expect((await User.findById(a.user.id))?.accountStatus).toBe('deletion_requested');
  await request(app).post('/api/v1/auth/login').send({ email: a.user.email, password }).expect(403);
});
it('enrolls 2FA and requires a one-use second factor before issuing any tokens', async () => {
  const a = await account();
  const setup = await request(app)
    .post('/api/v1/settings/security/2fa/setup')
    .set('Authorization', a.auth)
    .send({ currentPassword: password })
    .expect(200);
  const otp = new OTPAuth.TOTP({
    secret: OTPAuth.Secret.fromBase32(setup.body.data.secret),
    period: 30,
    digits: 6,
  });
  const confirmed = await request(app)
    .post('/api/v1/settings/security/2fa/confirm')
    .set('Authorization', a.auth)
    .send({ code: otp.generate() })
    .expect(200);
  expect(confirmed.body.data.recoveryCodes).toHaveLength(8);
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: a.user.email, password })
    .expect(200);
  expect(login.body.data.requiresTwoFactor).toBe(true);
  expect(login.body.data.accessToken).toBeUndefined();
  const input = {
    challengeToken: login.body.data.challengeToken,
    code: confirmed.body.data.recoveryCodes[0],
  };
  const verified = await request(app).post('/api/v1/auth/login/2fa').send(input).expect(200);
  expect(verified.body.data.accessToken).toBeTruthy();
  await request(app).post('/api/v1/auth/login/2fa').send(input).expect(403);
  const again = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: a.user.email, password })
    .expect(200);
  await request(app)
    .post('/api/v1/auth/login/2fa')
    .send({ ...input, challengeToken: again.body.data.challengeToken })
    .expect(403);
  const stored = await AccountSecurity.findOne({ userId: a.user.id }).select('+secret').lean();
  expect(stored?.secret).not.toContain(setup.body.data.secret);
});
it('enforces blocking and message preferences on existing conversations', async () => {
  const a = await account();
  const b = await account('owner@example.test');
  const row = await Conversation.create({
    tenantId: a.user.id,
    ownerId: b.user.id,
    propertyId: new mongoose.Types.ObjectId(),
  });
  await request(app)
    .put(`/api/v1/settings/blocked-users/${a.user.id}`)
    .set('Authorization', b.auth)
    .send({})
    .expect(200);
  await request(app)
    .post(`/api/v1/conversations/${row.id}/messages`)
    .set('Authorization', a.auth)
    .send({ text: 'hello' })
    .expect(403);
  await request(app)
    .delete(`/api/v1/settings/blocked-users/${a.user.id}`)
    .set('Authorization', b.auth)
    .expect(200);
  await request(app)
    .post(`/api/v1/conversations/${row.id}/messages`)
    .set('Authorization', a.auth)
    .send({ text: 'hello' })
    .expect(201);
  await request(app)
    .patch('/api/v1/settings')
    .set('Authorization', b.auth)
    .send({ allowMessages: false })
    .expect(200);
  await request(app)
    .post(`/api/v1/conversations/${row.id}/messages`)
    .set('Authorization', a.auth)
    .send({ text: 'again' })
    .expect(403);
});
