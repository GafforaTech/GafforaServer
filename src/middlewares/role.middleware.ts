import type { RequestHandler } from 'express';
import type { Role } from '../modules/users/user.model.js';
import { AppError } from '../utils/app-error.js';
export const permissions = ['users:read', 'email:dispatch'] as const;
export type Permission = (typeof permissions)[number];
const grants: Record<Role, readonly Permission[]> = {
  USER: [],
  ADMIN: ['users:read'],
  SUPER_ADMIN: permissions,
};
export function requireRoles(...allowed: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth || !allowed.includes(req.auth.role))
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient role'));
    next();
  };
}
export function requirePermissions(...required: Permission[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth || !required.every((permission) => grants[req.auth!.role].includes(permission)))
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient permission'));
    next();
  };
}
