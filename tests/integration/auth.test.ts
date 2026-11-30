import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
const mail = vi.hoisted(() => ({
  enqueueMail: vi.fn().mockResolvedValue('mail-id'),
  deliverQueuedMail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../src/modules/email/email.service.js', () => mail);
import { app } from '../../src/app.js';
import { User } from '../../src/modules/users/user.model.js';
import { AuthChallenge } from '../../src/modules/auth/code.model.js';
import { Session } from '../../src/modules/auth/auth.repository.js';
let mongo: MongoMemoryReplSet;
const account = { email: 'person@example.com', name: 'Person', password: 'StrongPassword123' };
async function registerLogin() {
  await request(app).post('/api/v1/auth/register').send(account).expect(201);
  await request(app)
    .post('/api/v1/auth/verify-email')
    .send({ token: mailToken('verification') })
    .expect(200);
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: account.email, password: account.password })
    .expect(200);
  return response.body.data as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; role: string };
  };
}
function mailToken(template: string): string {
  const call = mail.enqueueMail.mock.calls.find(([input]) => input.template === template);
  if (!call) throw new Error('Expected mail not queued');
  return String(call[0].variables.token);
}
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Session.init(), AuthChallenge.init()]);
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), AuthChallenge.deleteMany({})]);
  mail.enqueueMail.mockClear();
});
describe('authentication with MongoDB transactions', () => {
  it('registers, logs in, protects profiles and rejects role escalation', async () => {
    const credentials = await registerLogin();
    expect(credentials.user.role).toBe('USER');
    const me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${credentials.accessToken}`)
      .expect(200);
    expect(me.body.data).not.toHaveProperty('passwordHash');
    await request(app).get('/api/v1/users/me').expect(401);
    await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${credentials.accessToken}`)
      .expect(403);
    await request(app)
      .post('/api/v1/auth/register')
      .send({ ...account, email: 'another@example.com', role: 'ADMIN' })
      .expect(400);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: 'incorrect' })
      .expect(401);
  });
  it('rotates refresh tokens and invalidates the session on replay', async () => {
    const first = await registerLogin();
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(200);
    expect(rotated.body.data.refreshToken).not.toBe(first.refreshToken);
    await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(401);
    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${rotated.body.data.accessToken}`)
      .expect(401);
    await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotated.body.data.refreshToken })
      .expect(401);
  });
  it('consumes reset tokens once and invalidates existing access tokens', async () => {
    const first = await registerLogin();
    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: account.email })
      .expect(202);
    const token = mailToken('reset');
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'NewStrongPassword456' })
      .expect(200);
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'OtherPassword789' })
      .expect(400);
    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(401);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: 'NewStrongPassword456' })
      .expect(200);
  });
  it('verifies email once and revokes all sessions on password change', async () => {
    const first = await registerLogin();
    const token = mailToken('verification');
    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(400);
    await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({ currentPassword: account.password, password: 'NewStrongPassword456' })
      .expect(200);
    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(401);
  });
  it('supports cookie refresh with origin enforcement and bearer-independent logout', async () => {
    await registerLogin();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: account.password, useCookie: true })
      .expect(200);
    expect(login.body.data.refreshToken).toBeUndefined();
    const cookies = login.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const cookie = Array.isArray(cookies) ? cookies.join(';') : String(cookies);
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .send({ useCookie: true })
      .expect(403);
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .set('Host', 'api.example.test')
      .set('Origin', 'https://untrusted.example')
      .send({ useCookie: true })
      .expect(403);
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie)
      .set('Host', 'api.example.test')
      .set('Origin', 'http://api.example.test')
      .send({ useCookie: true })
      .expect(200);
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .send({})
      .expect(200);
    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .expect(401);
  });
  it('allows administrators to list users with bounded pagination', async () => {
    const first = await registerLogin();
    await User.updateOne({ email: account.email }, { $set: { role: 'ADMIN' } });
    const response = await request(app)
      .get('/api/v1/users?limit=1&search=Person')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(200);
    expect(response.body.meta.total).toBe(1);
    await request(app)
      .get('/api/v1/users?limit=10000')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(400);
  });
  it('rolls back registration when durable email enqueue fails', async () => {
    mail.enqueueMail.mockRejectedValueOnce(new Error('mail persistence failed'));
    await request(app).post('/api/v1/auth/register').send(account).expect(500);
    expect(await User.countDocuments()).toBe(0);
  });
});

describe('mobile six-digit authentication', () => {
  const mobile = {
    ...account,
    phone: '+234 801 234 5678',
    accountType: 'tenant',
    delivery: 'code',
  };
  it('normalizes profiles, requires verification, consumes codes once and supports session restoration', async () => {
    const created = await request(app).post('/api/v1/auth/register').send(mobile).expect(201);
    expect(created.body.data).toMatchObject({
      phone: '+2348012345678',
      accountType: 'tenant',
      role: 'USER',
      emailVerified: false,
    });
    expect(created.body.data).not.toHaveProperty('passwordHash');
    const code = mailToken('verification');
    expect(code).toMatch(/^\d{6}$/);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: account.password })
      .expect(403);
    const input = { email: account.email, purpose: 'signup', code };
    await request(app).post('/api/v1/auth/verify-code').send(input).expect(200);
    await request(app).post('/api/v1/auth/verify-code').send(input).expect(400);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: account.password })
      .expect(200);
    await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.data.refreshToken })
      .expect(200);
    await request(app)
      .post('/api/v1/auth/request-code')
      .send({ email: account.email, purpose: 'reset' })
      .expect(202);
    const reset = await request(app)
      .post('/api/v1/auth/verify-code')
      .send({ email: account.email, purpose: 'reset', code: mailToken('reset') })
      .expect(200);
    expect(reset.body.data.resetToken).toMatch(/^[a-f0-9]{64}$/);
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: reset.body.data.resetToken, password: 'ChangedPassword123!' })
      .expect(200);
    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .expect(401);
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: reset.body.data.resetToken, password: 'ChangedPassword456!' })
      .expect(400);
  });
  it('limits attempts, enforces expiry and cooldown, and does not grant agent privileges', async () => {
    const { name: _name, ...agent } = mobile;
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        ...agent,
        accountType: 'agent',
        agencyName: 'Example Agency',
        officeAddress: '1 Example Road',
      })
      .expect(201);
    expect(response.body.data).toMatchObject({
      name: 'Example Agency',
      role: 'USER',
      agentVerification: 'pending',
    });
    const code = mailToken('verification');
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++)
      await request(app)
        .post('/api/v1/auth/verify-code')
        .send({ email: account.email, purpose: 'signup', code: wrong })
        .expect(400);
    await request(app)
      .post('/api/v1/auth/verify-code')
      .send({ email: account.email, purpose: 'signup', code })
      .expect(400);
    await request(app)
      .post('/api/v1/auth/request-code')
      .send({ email: account.email, purpose: 'signup' })
      .expect(429);
    await AuthChallenge.updateMany(
      {},
      { $set: { requestedAt: new Date(0), expiresAt: new Date(0) } },
    );
    await request(app)
      .post('/api/v1/auth/verify-code')
      .send({ email: account.email, purpose: 'signup', code })
      .expect(400);
    await request(app)
      .post('/api/v1/auth/request-code')
      .send({ email: account.email, purpose: 'signup' })
      .expect(202);
    await request(app)
      .post('/api/v1/auth/request-code')
      .send({ email: 'unknown@example.com', purpose: 'reset' })
      .expect(202);
  });
});
