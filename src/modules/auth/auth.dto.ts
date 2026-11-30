import type { z } from 'zod';
import type { registerSchema, loginSchema } from './auth.validator.js';
export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
