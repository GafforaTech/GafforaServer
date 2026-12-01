import {
  preferredLocationSchema,
  recommendationPreferencesSchema,
} from '../../contracts/property-preferences.js';
import { z } from 'zod';
export const listUsersSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(100).optional(),
    role: z.enum(['USER', 'ADMIN', 'SUPER_ADMIN']).optional(),
    sort: z.enum(['createdAt', 'name']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();
export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    phone: z
      .string()
      .regex(/^\+?[0-9 ()-]{7,25}$/)
      .optional(),
    gender: z
      .enum(['female', 'male', 'non_binary', 'self_described', 'prefer_not_to_say'])
      .nullable()
      .optional(),
    currentLocation: preferredLocationSchema.nullable().optional(),
    recoveryEmail: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
    currentPassword: z.string().min(1).max(200).optional(),
    avatarAssetId: z
      .string()
      .regex(/^[a-f\d]{24}$/i)
      .nullable()
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Choose a field to update');

const location = z.string().trim().min(1).max(150);
const property = z.enum(['Apartment', 'House', 'Duplex']);
const legacyPreferencesSchema = z.discriminatedUnion('accountType', [
  z
    .object({
      accountType: z.literal('tenant'),
      intent: z.enum(['Rent', 'Buy', 'Both']),
      location,
      budget: z.number().int().positive().max(1000000000000),
      property,
      bedrooms: z.enum(['Any', '1', '2', '3', '4+']),
    })
    .strict(),
  z
    .object({
      accountType: z.literal('landlord'),
      intent: z.enum(['Rent', 'Sell', 'Both']),
      location,
      property,
      portfolioSize: z.enum(['1', '2–5', '6+']),
      management: z.enum(['Myself', 'With help']),
    })
    .strict(),
  z
    .object({
      accountType: z.literal('agent'),
      intent: z.enum(['Rentals', 'Sales', 'Both']),
      serviceArea: location,
      specialty: z.enum(['Residential', 'Commercial', 'Both']),
      experience: z.enum(['New', '1–3 years', '4+ years']),
    })
    .strict(),
]);
export const preferencesSchema = z.union([
  recommendationPreferencesSchema,
  legacyPreferencesSchema,
]);
export const onboardingSchema = z.union([
  z.object({ action: z.literal('skip') }).strict(),
  z.object({ action: z.literal('complete'), preferences: preferencesSchema }).strict(),
]);
