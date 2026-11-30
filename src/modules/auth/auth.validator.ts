import { z } from 'zod';
export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z
  .string()
  .min(12)
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Password must be at most 72 UTF-8 bytes',
  )
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number');
export const registerSchema = z
  .object({ email: emailSchema, name: z.string().trim().min(1).max(100), password: passwordSchema })
  .strict();
export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(200),
    useCookie: z.boolean().default(false),
  })
  .strict();
export const refreshSchema = z
  .object({ refreshToken: z.string().max(4096).optional(), useCookie: z.boolean().default(false) })
  .strict();
export const emailRequestSchema = z.object({ email: emailSchema }).strict();
export const tokenSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const resetSchema = tokenSchema.extend({ password: passwordSchema });
export const changeSchema = z
  .object({ currentPassword: z.string().min(1).max(200), password: passwordSchema })
  .strict();
