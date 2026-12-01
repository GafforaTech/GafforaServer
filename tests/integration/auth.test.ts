import { SavedProperty } from '../../src/modules/properties/saved.model.js';
import { Conversation, Message } from '../../src/modules/chat/chat.model.js';
import { Property } from '../../src/modules/recommendations/property.model.js';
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
  await Promise.all([
    User.init(),
    Session.init(),
    AuthChallenge.init(),
    SavedProperty.init(),
    Conversation.init(),
    Message.init(),
  ]);
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Session.deleteMany({}),
    AuthChallenge.deleteMany({}),
    Property.deleteMany({}),
    SavedProperty.deleteMany({}),
    Conversation.deleteMany({}),
    Message.deleteMany({}),
  ]);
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
    expect(created.body.data.preferences).toEqual({});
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

describe('verified signup and persisted personalization', () => {
  async function verified(accountType: 'tenant' | 'landlord' | 'agent') {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        ...account,
        phone: '+2348012345678',
        delivery: 'code',
        accountType,
        ...(accountType === 'agent' ? { agencyName: 'Agency', officeAddress: 'Lagos' } : {}),
      })
      .expect(201);
    const proof = await request(app)
      .post('/api/v1/auth/verify-code')
      .send({ email: account.email, purpose: 'signup', code: mailToken('verification') })
      .expect(200);
    expect(await Session.countDocuments()).toBe(0);
    expect(response.body.data).not.toHaveProperty('signupHash');
    return proof.body.data.signupToken as string;
  }
  for (const accountType of ['tenant', 'landlord', 'agent'] as const) {
    it(`auto-signs in and persists ${accountType} preferences without elevating roles`, async () => {
      const token = await verified(accountType);
      const results = await Promise.all([
        request(app).post('/api/v1/auth/complete-signup').send({ token }),
        request(app).post('/api/v1/auth/complete-signup').send({ token }),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
      const response = results.find((result) => result.status === 200)!;
      expect(await Session.countDocuments()).toBe(1);
      const access = response.body.data.accessToken;
      expect(response.body.data.user).toMatchObject({
        accountType,
        role: 'USER',
        onboardingStatus: 'pending',
      });
      await request(app).post('/api/v1/auth/complete-signup').send({ token }).expect(401);
      const preferences =
        accountType === 'tenant'
          ? {
              accountType,
              intent: 'Rent',
              location: 'Lagos',
              budget: 2000000,
              property: 'Apartment',
              bedrooms: '2',
            }
          : accountType === 'landlord'
            ? {
                accountType,
                intent: 'Sell',
                location: 'Abuja',
                property: 'House',
                portfolioSize: '2–5',
                management: 'Myself',
              }
            : {
                accountType,
                intent: 'Both',
                serviceArea: 'Lagos',
                specialty: 'Residential',
                experience: '1–3 years',
              };
      await request(app)
        .put('/api/v1/users/me/onboarding')
        .send({ action: 'complete', preferences })
        .expect(401);
      const saved = await request(app)
        .put('/api/v1/users/me/onboarding')
        .set('Authorization', `Bearer ${access}`)
        .send({ action: 'complete', preferences })
        .expect(200);
      expect(saved.body.data.onboardingStatus).toBe('completed');
      expect(saved.body.data.preferences.intent).toBe(preferences.intent);
      const restored = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: response.body.data.refreshToken })
        .expect(200);
      const me = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${restored.body.data.accessToken}`)
        .expect(200);
      expect(me.body.data.preferences).toEqual(saved.body.data.preferences);
      if (accountType === 'agent') expect(me.body.data.agentVerification).toBe('pending');
      await request(app)
        .put('/api/v1/users/me/onboarding')
        .set('Authorization', `Bearer ${access}`)
        .send({ action: 'complete', preferences: { ...preferences, role: 'ADMIN' } })
        .expect(400);
    });
  }
  it('rejects expired signup credentials and allows normal login recovery', async () => {
    const token = await verified('tenant');
    await User.updateOne({ email: account.email }, { $set: { signupExpires: new Date(0) } });
    await request(app).post('/api/v1/auth/complete-signup').send({ token }).expect(401);
    const logged = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: account.password })
      .expect(200);
    const access = logged.body.data.accessToken;
    await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', `Bearer ${access}`)
      .send({
        action: 'complete',
        preferences: {
          accountType: 'agent',
          intent: 'Both',
          serviceArea: 'Lagos',
          specialty: 'Both',
          experience: 'New',
        },
      })
      .expect(400);
    const skipped = await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', `Bearer ${access}`)
      .send({ action: 'skip' })
      .expect(200);
    expect(skipped.body.data.onboardingStatus).toBe('skipped');
  });
});

describe('live recommendation profiles', () => {
  const preferences = {
    accountType: 'tenant',
    version: 2,
    intent: 'Rent',
    category: 'apartment',
    subtype: 'mini-flat',
    rooms: '1',
    budget: 2000000,
    preferredLocation: { state: 'Lagos', city: 'Lagos', area: 'Yaba', source: 'manual' },
  };
  it('ranks published inventory using the latest saved profile and discards incompatible category fields', async () => {
    const session = await registerLogin();
    const authorization = `Bearer ${session.accessToken}`;
    // Older accounts predate the persisted accountType field; the default tenant can still edit.
    await User.updateOne({ email: account.email }, { $unset: { accountType: 1 } });
    const base = {
      title: 'Test listing',
      status: 'published',
      available: true,
      category: 'apartment',
      subtype: 'mini-flat',
      rooms: '1',
      listingMode: 'rent',
      state: 'Lagos',
      city: 'Lagos',
      area: 'Yaba',
      priceNaira: 1000000,
    } as const;
    const [yaba, ikeja] = await Property.create([
      { ...base, title: 'Yaba home' },
      { ...base, title: 'Ikeja home', area: 'Ikeja' },
      { ...base, title: 'Draft home', status: 'draft' },
      { ...base, available: false },
      { ...base, priceNaira: 3000000 },
      { ...base, state: 'Ogun' },
      { ...base, listingMode: 'buy' },
    ]);
    await request(app).get('/api/v1/recommendations').expect(401);
    const initial = await request(app)
      .get('/api/v1/recommendations')
      .set('Authorization', authorization)
      .expect(200);
    expect(initial.body.data).toMatchObject({ needsPreferences: true, items: [] });
    await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', authorization)
      .send({ action: 'complete', preferences })
      .expect(200);
    const first = await request(app)
      .get('/api/v1/recommendations')
      .set('Authorization', authorization)
      .expect(200);
    expect(first.headers['cache-control']).toBe('private, no-store');
    expect(first.body.data.items.map((item: { id: string }) => item.id)).toEqual([
      yaba!.id,
      ikeja!.id,
    ]);
    expect(first.body.data.needsPreferences).toBe(false);
    const updated = await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', authorization)
      .send({
        action: 'complete',
        preferences: {
          ...preferences,
          preferredLocation: { ...preferences.preferredLocation, area: 'Ikeja' },
        },
      })
      .expect(200);
    expect(updated.body.data.preferenceRevision).toBe(first.body.data.preferenceRevision + 1);
    const second = await request(app)
      .get('/api/v1/recommendations')
      .set('Authorization', authorization)
      .expect(200);
    expect(second.body.data.items[0].id).toBe(ikeja!.id);
    await Property.create(
      [1000, 20000, 30000].map((size) => ({
        ...base,
        category: 'land' as const,
        subtype: 'residential',
        landSquareMetres: size,
        title: `${size} sqm`,
      })),
    );
    const land = {
      accountType: 'tenant',
      version: 2,
      intent: 'Rent',
      category: 'land',
      subtype: 'residential',
      preferredLocation: preferences.preferredLocation,
      landSize: { unit: 'hectares', minSquareMetres: 10000, maxSquareMetres: 25000 },
    };
    const savedLand = await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', authorization)
      .send({ action: 'complete', preferences: land })
      .expect(200);
    expect(savedLand.body.data.preferences).not.toHaveProperty('rooms');
    const lands = await request(app)
      .get('/api/v1/recommendations')
      .set('Authorization', authorization)
      .expect(200);
    expect(lands.body.data.items).toHaveLength(1);
    expect(lands.body.data.items[0].landSquareMetres).toBe(20000);
    await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', authorization)
      .send({ action: 'complete', preferences: { ...land, rooms: '1' } })
      .expect(400);
    await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', authorization)
      .send({
        action: 'complete',
        preferences: {
          ...land,
          landSize: { unit: 'sqm', minSquareMetres: 2000, maxSquareMetres: 1000 },
        },
      })
      .expect(400);
  });
  it('ranks house features without promoting expensive housing or requiring premium amenities', async () => {
    const session = await registerLogin();
    const base = {
      title: 'House',
      category: 'house',
      subtype: 'detached-bungalow',
      rooms: '2',
      listingMode: 'rent',
      state: 'Lagos',
      city: 'Lagos',
      area: 'Yaba',
      priceNaira: 200000,
      status: 'published',
      available: true,
    } as const;
    const [water, pool] = await Property.create([
      { ...base, features: ['water-supply'] },
      { ...base, features: ['pool'] },
    ]);
    const { budget: _budget, ...withoutBudget } = preferences;
    await request(app)
      .put('/api/v1/users/me/onboarding')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({
        action: 'complete',
        preferences: {
          ...withoutBudget,
          category: 'house',
          subtype: 'detached-bungalow',
          rooms: '2',
          features: ['water-supply'],
        },
      })
      .expect(200);
    const response = await request(app)
      .get('/api/v1/recommendations')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(200);
    expect(response.body.data.items.map((item: { id: string }) => item.id)).toEqual([
      water!.id,
      pool!.id,
    ]);
  });
});
it('browses only public inventory, scopes saved properties and validates details', async () => {
  const session = await registerLogin();
  const auth = `Bearer ${session.accessToken}`;
  const [published, draft] = await Property.create([
    {
      title: 'Yaba flat',
      category: 'apartment',
      subtype: 'mini-flat',
      rooms: '2',
      listingMode: 'rent',
      state: 'Lagos',
      city: 'Lagos',
      area: 'Yaba',
      priceNaira: 1000000,
      status: 'published',
      available: true,
    },
    {
      title: 'Private draft',
      category: 'house',
      subtype: 'detached-duplex',
      listingMode: 'buy',
      state: 'Lagos',
      city: 'Lagos',
      area: 'Ikoyi',
      priceNaira: 30000000,
    },
  ]);
  await request(app).get('/api/v1/properties').expect(401);
  const found = await request(app)
    .get('/api/v1/properties?listingMode=rent&bedrooms=2&maxPrice=2000000')
    .set('Authorization', auth)
    .expect(200);
  expect(found.body.data.items.map((p: { id: string }) => p.id)).toEqual([published!.id]);
  await request(app).get(`/api/v1/properties/${draft!.id}`).set('Authorization', auth).expect(404);
  await request(app).get('/api/v1/properties/invalid').set('Authorization', auth).expect(400);
  await request(app)
    .put(`/api/v1/properties/${published!.id}/saved`)
    .set('Authorization', auth)
    .expect(200);
  await request(app)
    .put(`/api/v1/properties/${published!.id}/saved`)
    .set('Authorization', auth)
    .expect(200);
  const saved = await request(app)
    .get('/api/v1/properties/saved')
    .set('Authorization', auth)
    .expect(200);
  expect(saved.body.data.items).toHaveLength(1);
  expect(saved.body.data.items[0].saved).toBe(true);
  await request(app)
    .delete(`/api/v1/properties/${published!.id}/saved`)
    .set('Authorization', auth)
    .expect(200);
  const empty = await request(app)
    .get('/api/v1/properties/saved')
    .set('Authorization', auth)
    .expect(200);
  expect(empty.body.data.items).toEqual([]);
});
it('persists independent Both profiles and ranks each transaction with its own budget', async () => {
  const session = await registerLogin();
  const auth = `Bearer ${session.accessToken}`;
  const rental = {
    accountType: 'tenant',
    version: 2,
    intent: 'Rent',
    category: 'apartment',
    subtype: 'mini-flat',
    rooms: '1',
    budget: 1000000,
    preferredLocation: { state: 'Lagos', city: 'Lagos', area: 'Yaba', source: 'manual' },
  };
  const purchase = {
    ...rental,
    intent: 'Buy',
    budget: 30000000,
    preferredLocation: { state: 'Ogun', city: 'Abeokuta', area: 'Ibara', source: 'manual' },
  };
  const base = {
    title: 'Home',
    category: 'apartment',
    subtype: 'mini-flat',
    rooms: '1',
    status: 'published',
    available: true,
  } as const;
  const [rent, buy] = await Property.create([
    {
      ...base,
      listingMode: 'rent',
      state: 'Lagos',
      city: 'Lagos',
      area: 'Yaba',
      priceNaira: 900000,
    },
    {
      ...base,
      listingMode: 'buy',
      state: 'Ogun',
      city: 'Abeokuta',
      area: 'Ibara',
      priceNaira: 29000000,
    },
    {
      ...base,
      listingMode: 'rent',
      state: 'Lagos',
      city: 'Lagos',
      area: 'Yaba',
      priceNaira: 2000000,
    },
  ]);
  const response = await request(app)
    .put('/api/v1/users/me/onboarding')
    .set('Authorization', auth)
    .send({
      action: 'complete',
      preferences: { accountType: 'tenant', version: 3, intent: 'Both', rental, purchase },
    })
    .expect(200);
  expect(response.body.data.preferences.purchase.budget).toBe(30000000);
  const detail = await request(app)
    .get(`/api/v1/properties/${rent!.id}`)
    .set('Authorization', auth)
    .expect(200);
  expect(detail.body.data.matchPercentage).toBe(100);
  const recommendations = await request(app)
    .get('/api/v1/recommendations')
    .set('Authorization', auth)
    .expect(200);
  expect(recommendations.body.data.needsPreferences).toBe(false);
  expect(recommendations.body.data.items.map((p: { id: string }) => p.id).sort()).toEqual(
    [rent!.id, buy!.id].sort(),
  );
  expect(
    recommendations.body.data.items.every(
      (p: { matchPercentage: number }) => p.matchPercentage === 100,
    ),
  ).toBe(true);
});
it('restricts conversation reads and sends to participants', async () => {
  const session = await registerLogin();
  const auth = `Bearer ${session.accessToken}`;
  const owner = await User.create({
    name: 'Owner',
    email: 'owner@example.com',
    passwordHash: 'unusable',
    emailVerified: true,
    accountType: 'landlord',
  });
  const property = await Property.create({
    title: 'Home',
    category: 'house',
    subtype: 'detached-bungalow',
    listingMode: 'rent',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Yaba',
    priceNaira: 100000,
    status: 'published',
    available: true,
    ownerId: owner.id,
  });
  const conversation = await request(app)
    .post('/api/v1/conversations')
    .set('Authorization', auth)
    .send({ propertyId: property.id })
    .expect(200);
  const id = conversation.body.data.id;
  await request(app)
    .post(`/api/v1/conversations/${id}/messages`)
    .set('Authorization', auth)
    .send({ text: 'Is a viewing available?' })
    .expect(201);
  const messages = await request(app)
    .get(`/api/v1/conversations/${id}/messages`)
    .set('Authorization', auth)
    .expect(200);
  expect(messages.body.data.items[0].text).toBe('Is a viewing available?');
  // A different authenticated account cannot access this conversation.
  await User.updateOne({ _id: session.user.id }, { $set: { email: 'first@example.com' } });
  mail.enqueueMail.mockClear();
  const other = await registerLogin();
  await request(app)
    .get(`/api/v1/conversations/${id}/messages`)
    .set('Authorization', `Bearer ${other.accessToken}`)
    .expect(404);
  await request(app)
    .post(`/api/v1/conversations/${id}/messages`)
    .set('Authorization', `Bearer ${other.accessToken}`)
    .send({ text: 'Intrusion' })
    .expect(404);
  const saved = await request(app)
    .get('/api/v1/properties/saved')
    .set('Authorization', `Bearer ${other.accessToken}`)
    .expect(200);
  expect(saved.body.data.items).toEqual([]);
});

it('saves personal information atomically and only recovers through a verified recovery address', async () => {
  const login = await registerLogin();
  const authorization = `Bearer ${login.accessToken}`;
  const fields = {
    name: 'Updated Person',
    phone: '+2348012345678',
    gender: 'female',
    recoveryEmail: 'backup@example.com',
    currentLocation: {
      state: 'Lagos',
      city: 'Lagos',
      area: 'Bode Thomas Street',
      source: 'device',
      coordinates: { latitude: 6.5, longitude: 3.3, accuracyMetres: 7 },
    },
  };
  await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', authorization)
    .send(fields)
    .expect(400);
  expect((await User.findById(login.user.id))?.name).toBe(account.name);
  const saved = await request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', authorization)
    .send({ ...fields, currentPassword: account.password })
    .expect(200);
  expect(saved.body.data).toMatchObject({ ...fields, recoveryEmailVerified: false });
  expect(saved.body.data.currentPassword).toBeUndefined();
  const delivery = mail.enqueueMail.mock.calls.find(
    ([input]) => input.to === fields.recoveryEmail && input.template === 'verification',
  )!;
  const code = delivery[0].variables.token;
  mail.enqueueMail.mockClear();
  await request(app)
    .post('/api/v1/auth/request-code')
    .send({ email: account.email, purpose: 'recovery' })
    .expect(202);
  expect(mail.enqueueMail).not.toHaveBeenCalled();
  await request(app)
    .post('/api/v1/users/me/recovery-email/verify')
    .set('Authorization', authorization)
    .send({ code })
    .expect(200);
  await request(app)
    .post('/api/v1/users/me/recovery-email/verify')
    .set('Authorization', authorization)
    .send({ code })
    .expect(400);
  await request(app)
    .post('/api/v1/auth/request-code')
    .send({ email: account.email, purpose: 'recovery' })
    .expect(202);
  expect(mail.enqueueMail.mock.calls.at(-1)?.[0].to).toBe(fields.recoveryEmail);
  const resetCode = mailToken('reset');
  const verified = await request(app)
    .post('/api/v1/auth/verify-code')
    .send({ email: account.email, purpose: 'recovery', code: resetCode })
    .expect(200);
  await request(app)
    .post('/api/v1/auth/reset-password')
    .send({ token: verified.body.data.resetToken, password: 'NewStrongPassword456' })
    .expect(200);
  await request(app).get('/api/v1/users/me').set('Authorization', authorization).expect(401);
  const restored = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: account.email, password: 'NewStrongPassword456' })
    .expect(200);
  expect(restored.body.data.user).toMatchObject({
    gender: 'female',
    recoveryEmailVerified: true,
    currentLocation: fields.currentLocation,
  });
});
it('revokes outstanding codes when recovery email changes and enforces attempt limits', async () => {
  const login = await registerLogin();
  const authorization = `Bearer ${login.accessToken}`;
  const change = (recoveryEmail: string) =>
    request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', authorization)
      .send({ recoveryEmail, currentPassword: account.password });
  await change('first@example.com').expect(200);
  const oldCode = mail.enqueueMail.mock.calls.find(
    ([input]) => input.to === 'first@example.com',
  )![0].variables.token;
  await change('second@example.com').expect(200);
  await request(app)
    .post('/api/v1/users/me/recovery-email/verify')
    .set('Authorization', authorization)
    .send({ code: oldCode })
    .expect(400);
  const newCode = mail.enqueueMail.mock.calls.find(
    ([input]) => input.to === 'second@example.com',
  )![0].variables.token;
  const wrong = newCode === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++)
    await request(app)
      .post('/api/v1/users/me/recovery-email/verify')
      .set('Authorization', authorization)
      .send({ code: wrong })
      .expect(400);
  await request(app)
    .post('/api/v1/users/me/recovery-email/verify')
    .set('Authorization', authorization)
    .send({ code: newCode })
    .expect(400);
  expect((await User.findById(login.user.id))?.recoveryEmailVerified).toBe(false);
});
