import type { RequestHandler } from 'express';
import { verifyToken } from '../services/jwt.service.js';
import { User } from '../modules/users/user.model.js';
import { Session } from '../modules/auth/auth.repository.js';
import { AppError } from '../utils/app-error.js';
export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const match = /^Bearer ([^\s]+)$/.exec(req.headers.authorization ?? '');
    if (!match?.[1]) throw new AppError(401, 'AUTH_REQUIRED', 'Bearer authentication required');
    const claims = verifyToken(match[1], 'access');
    const [user, session] = await Promise.all([
      User.findById(claims.sub),
      Session.exists({
        _id: claims.sid,
        userId: claims.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }),
    ]);
    if (
      !user ||
      user.accountStatus !== 'active' ||
      !session ||
      user.tokenVersion !== claims.version
    )
      throw new AppError(401, 'SESSION_REVOKED', 'Session is no longer valid');
    req.auth = { userId: user.id, sessionId: claims.sid, role: user.role };
    next();
  } catch (error) {
    next(error);
  }
};
