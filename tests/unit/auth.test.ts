import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/config/env.config.js', () => ({
  env: {
    BCRYPT_SALT_ROUNDS: 10,
    JWT_ACCESS_SECRET: 'a'.repeat(48),
    JWT_REFRESH_SECRET: 'b'.repeat(48),
    JWT_ACCESS_EXPIRES_IN: 900,
    JWT_REFRESH_EXPIRES_IN: 86400,
    JWT_ISSUER: 'test',
    JWT_AUDIENCE: 'test',
  },
}));
import { hashPassword, verifyPassword } from '../../src/services/password.service.js';
import { issueToken, verifyToken } from '../../src/services/jwt.service.js';
import { randomToken, hashToken } from '../../src/services/token.service.js';
import { registerSchema, passwordSchema } from '../../src/modules/auth/auth.validator.js';
import jwt from 'jsonwebtoken';
describe('authentication primitives', () => {
  it('hashes passwords with unique salts and verifies securely', async () => {
    const first = await hashPassword('StrongPassword123');
    const second = await hashPassword('StrongPassword123');
    expect(first).not.toBe(second);
    expect(await verifyPassword('StrongPassword123', first)).toBe(true);
    expect(await verifyPassword('WrongPassword123', first)).toBe(false);
  });
  it('issues purpose-bound access and refresh tokens', () => {
    const user = '123456789012345678901234',
      session = '123456789012345678901235';
    const access = issueToken('access', user, session, 2);
    expect(verifyToken(access, 'access')).toMatchObject({
      sub: user,
      sid: session,
      version: 2,
      type: 'access',
    });
    expect(() => verifyToken(access, 'refresh')).toThrow();
    expect(() => verifyToken(issueToken('refresh', user, session, 2), 'access')).toThrow();
  });
  it('rejects expired, wrong audience, and wrong type tokens', () => {
    for (const claims of [
      { type: 'access', aud: 'wrong', exp: Math.floor(Date.now() / 1000) + 60 },
      { type: 'access', aud: 'test', exp: 1 },
      { type: 'refresh', aud: 'test', exp: Math.floor(Date.now() / 1000) + 60 },
    ]) {
      const token = jwt.sign(
        {
          ...claims,
          sub: '123456789012345678901234',
          sid: '123456789012345678901235',
          version: 0,
          jti: 'id',
          iss: 'test',
        },
        'a'.repeat(48),
      );
      expect(() => verifyToken(token, 'access')).toThrow();
    }
  });
  it('creates unpredictable opaque tokens and stable hashes', () => {
    const token = randomToken();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(randomToken()).not.toBe(token);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(token);
  });
  it('rejects mass assignment and bcrypt truncation', () => {
    expect(
      registerSchema.safeParse({
        email: 'u@example.com',
        name: 'User',
        password: 'StrongPassword123',
        role: 'ADMIN',
      }).success,
    ).toBe(false);
    expect(passwordSchema.safeParse('Aa1' + '🙂'.repeat(20)).success).toBe(false);
    expect(passwordSchema.safeParse('weak').success).toBe(false);
  });
});
