import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.config.js';
import { AppError } from '../utils/app-error.js';
const claimsSchema = z.object({
  sub: z.string().regex(/^[a-f0-9]{24}$/),
  sid: z.string().regex(/^[a-f0-9]{24}$/),
  version: z.number().int().nonnegative(),
  type: z.enum(['access', 'refresh']),
  jti: z.string(),
  exp: z.number(),
});
export type TokenClaims = z.infer<typeof claimsSchema>;
export function issueToken(
  type: 'access' | 'refresh',
  userId: string,
  sessionId: string,
  version: number,
) {
  return jwt.sign(
    { sid: sessionId, version, type },
    type === 'access' ? env.JWT_ACCESS_SECRET : env.JWT_REFRESH_SECRET,
    {
      algorithm: 'HS256',
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      subject: userId,
      jwtid: randomUUID(),
      expiresIn: type === 'access' ? env.JWT_ACCESS_EXPIRES_IN : env.JWT_REFRESH_EXPIRES_IN,
    },
  );
}
export function verifyToken(token: string, type: 'access' | 'refresh'): TokenClaims {
  try {
    const claims = claimsSchema.parse(
      jwt.verify(token, type === 'access' ? env.JWT_ACCESS_SECRET : env.JWT_REFRESH_SECRET, {
        algorithms: ['HS256'],
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      }),
    );
    if (claims.type !== type) throw new Error('Invalid token type');
    return claims;
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired credentials');
  }
}
