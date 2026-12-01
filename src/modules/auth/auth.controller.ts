import * as codes from './code.service.js';
import type { Request, Response } from 'express';
import * as service from './auth.service.js';
import * as schema from './auth.validator.js';
import { success } from '../../utils/api-response.util.js';
import { AppError } from '../../utils/app-error.js';
import { env } from '../../config/env.config.js';
export function identity(req: Request) {
  if (!req.auth) throw new AppError(401, 'AUTH_REQUIRED', 'Authentication required');
  return req.auth;
}
function refreshCredential(req: Request, body: { refreshToken?: string }) {
  if (body.refreshToken) return body.refreshToken;
  // Cookie refresh requires a same-origin browser request; native clients send JSON.
  const origin = req.headers.origin;
  const sameOrigin = `${req.protocol}://${req.get('host')}`;
  if (!origin || origin !== sameOrigin)
    throw new AppError(
      403,
      'ORIGIN_REQUIRED',
      'A same-origin request is required for cookie authentication',
    );
  const cookie = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('refreshToken='));
  if (!cookie) throw new AppError(401, 'AUTH_REQUIRED', 'Refresh token required');
  return cookie.slice('refreshToken='.length);
}
function tokenResponse(
  res: Response,
  result: { accessToken: string; refreshToken: string; expiresIn: number; user?: unknown },
  useCookie: boolean,
) {
  if (useCookie) {
    res.cookie('refreshToken', result.refreshToken, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: env.JWT_REFRESH_EXPIRES_IN * 1000,
    });
    const { refreshToken: _refreshToken, ...data } = result;
    return success(res, data);
  }
  return success(res, result);
}
export async function register(req: Request, res: Response) {
  return success(
    res,
    await service.register(schema.registerSchema.parse(req.body)),
    'Account created; verification queued',
    201,
  );
}
export async function login(req: Request, res: Response) {
  const input = schema.loginSchema.parse(req.body);
  const result = await service.login(
    input,
    (req.get('x-device-name') ?? req.get('user-agent') ?? 'Unknown device').slice(0, 200),
  );
  if ('requiresTwoFactor' in result) return success(res, result);
  return tokenResponse(res, result, input.useCookie);
}
export async function refresh(req: Request, res: Response) {
  const input = schema.refreshSchema.parse(req.body);
  return tokenResponse(res, await service.refresh(refreshCredential(req, input)), input.useCookie);
}
export async function logout(req: Request, res: Response) {
  const auth = identity(req);
  await service.logout(auth.userId, auth.sessionId);
  res.clearCookie('refreshToken', {
    path: '/',
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
  });
  return success(res, null, 'Signed out');
}
export async function logoutAll(req: Request, res: Response) {
  await service.invalidateSessions(identity(req).userId);
  return success(res, null, 'All sessions invalidated');
}
export async function forgot(req: Request, res: Response) {
  await service.forgotPassword(schema.emailRequestSchema.parse(req.body).email);
  return success(res, null, 'If eligible, recovery instructions have been queued', 202);
}
export async function reset(req: Request, res: Response) {
  const input = schema.resetSchema.parse(req.body);
  await service.resetPassword(input.token, input.password);
  return success(res, null, 'Password reset; sign in again');
}
export async function change(req: Request, res: Response) {
  const input = schema.changeSchema.parse(req.body);
  await service.changePassword(identity(req).userId, input.currentPassword, input.password);
  return success(res, null, 'Password changed; sign in again');
}
export async function verify(req: Request, res: Response) {
  await service.verifyEmail(schema.tokenSchema.parse(req.body).token);
  return success(res, null, 'Email verified');
}
export async function resend(req: Request, res: Response) {
  await service.resendVerification(schema.emailRequestSchema.parse(req.body).email);
  return success(res, null, 'If eligible, verification instructions have been queued', 202);
}

export async function requestCode(req: Request, res: Response) {
  const input = schema.codeRequestSchema.parse(req.body);
  await codes.requestCode(input.email, input.purpose);
  return success(res, null, 'If eligible, a code has been queued', 202);
}
export async function verifyCode(req: Request, res: Response) {
  const input = schema.codeVerifySchema.parse(req.body);
  return success(res, await codes.verifyCode(input.email, input.purpose, input.code));
}

export async function completeSignup(req: Request, res: Response) {
  return tokenResponse(
    res,
    await service.completeSignup(schema.tokenSchema.parse(req.body).token),
    false,
  );
}

export async function completeTwoFactor(req: Request, res: Response) {
  const input = schema.twoFactorLoginSchema.parse(req.body);
  return tokenResponse(
    res,
    await service.completeTwoFactorLogin(input.challengeToken, input.code),
    false,
  );
}
