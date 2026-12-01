import { z } from 'zod';
export const notificationSettingsSchema = z
  .object({
    push: z.boolean().default(true),
    email: z.boolean().default(true),
    sms: z.boolean().default(false),
    listings: z.boolean().default(true),
    saved: z.boolean().default(true),
    messages: z.boolean().default(true),
    viewings: z.boolean().default(true),
    security: z.literal(true).default(true),
    marketing: z.boolean().default(false),
  })
  .strict();
export const privacySettingsSchema = z
  .object({
    profile: z
      .enum(['Everyone', 'Verified accounts', 'People I contact', 'Only me'])
      .default('People I contact'),
    phone: z
      .enum(['Everyone', 'Verified accounts', 'People I contact', 'Only me'])
      .default('Only me'),
    email: z
      .enum(['Everyone', 'Verified accounts', 'People I contact', 'Only me'])
      .default('Only me'),
    location: z.enum(['Off', 'Approximate area', 'City only']).default('Off'),
    contact: z
      .enum(['Everyone', 'Verified accounts', 'People I contact', 'Nobody'])
      .default('Verified accounts'),
  })
  .strict();
export const accountSettingsSchema = z
  .object({
    notifications: notificationSettingsSchema.default(() => notificationSettingsSchema.parse({})),
    privacy: privacySettingsSchema.default(() => privacySettingsSchema.parse({})),
    language: z.enum(['English', 'Yoruba', 'Hausa', 'Igbo']).default('English'),
    currency: z.enum(['NGN', 'USD', 'GBP', 'EUR']).default('NGN'),
    dateFormat: z.enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']).default('DD/MM/YYYY'),
    timeFormat: z.enum(['12-hour', '24-hour']).default('12-hour'),
    contactMethod: z
      .enum(['In-app chat', 'Phone call', 'Email', 'WhatsApp'])
      .default('In-app chat'),
    allowMessages: z.boolean().default(true),
    contactStart: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .default('09:00'),
    contactEnd: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .default('18:00'),
    contactDays: z.enum(['Every day', 'Weekdays', 'Weekends']).default('Every day'),
  })
  .strict();
// PATCH must not inject defaults: omitted keys must keep their stored values.
const patchFields = Object.fromEntries(
  Object.entries(accountSettingsSchema.shape).map(([key, field]) => [
    key,
    field.removeDefault().optional(),
  ]),
);
const notificationPatch = z
  .object(
    Object.fromEntries(
      Object.entries(notificationSettingsSchema.shape).map(([key, field]) => [
        key,
        field.removeDefault().optional(),
      ]),
    ),
  )
  .strict();
const privacyPatch = z
  .object(
    Object.fromEntries(
      Object.entries(privacySettingsSchema.shape).map(([key, field]) => [
        key,
        field.removeDefault().optional(),
      ]),
    ),
  )
  .strict();
export const settingsPatchSchema = z
  .object({
    ...patchFields,
    notifications: notificationPatch.optional(),
    privacy: privacyPatch.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one preference');
export type AccountSettings = z.infer<typeof accountSettingsSchema>;
