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
  .object({
    email: emailSchema,
    name: z.string().trim().min(1).max(150).optional(),
    password: passwordSchema,
    phone: z
      .string()
      .regex(/^\+?[\d\s()-]{7,20}$/)
      .transform((v) => v.replace(/[\s()-]/g, ''))
      .optional(),
    accountType: z.enum(['tenant', 'landlord', 'agent']).default('tenant'),
    agencyName: z.string().trim().min(1).max(150).optional(),
    officeAddress: z.string().trim().min(1).max(300).optional(),
    delivery: z.enum(['token', 'code']).default('token'),
  })
  .strict()
  .superRefine((v, ctx) => {
    for (const field of v.accountType === 'agent'
      ? (['agencyName', 'officeAddress'] as const)
      : (['name'] as const)) {
      if (!v[field]) ctx.addIssue({ code: 'custom', path: [field], message: 'Required' });
    }
    if (v.delivery === 'code' && !v.phone)
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Required' });
  });
export const codeRequestSchema = z
  .object({ email: emailSchema, purpose: z.enum(['signup', 'reset', 'recovery']) })
  .strict();
export const codeVerifySchema = codeRequestSchema.extend({ code: z.string().regex(/^\d{6}$/) });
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

export const twoFactorLoginSchema = z
  .object({
    challengeToken: z.string().regex(/^[a-f0-9]{64}$/),
    code: z.string().regex(/^(\d{6}|[a-f0-9]{20})$/),
  })
  .strict();
