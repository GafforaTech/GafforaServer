import type { Role } from '../modules/users/user.model.js';
declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; sessionId: string; role: Role };
    }
  }
}
export {};
