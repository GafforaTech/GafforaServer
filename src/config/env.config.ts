import 'dotenv/config';
import { z } from 'zod';

const optionalString = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.string().trim().min(1).optional(),
);
const integer = (fallback: number, min = 1, max = Number.MAX_SAFE_INTEGER) =>
  z.coerce.number().int().min(min).max(max).default(fallback);
const boolean = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: integer(4000, 1, 65535),
    API_PREFIX: z
      .string()
      .regex(/^\/api\/v\d+$/)
      .default('/api/v1'),
    MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\//),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_EXPIRES_IN: integer(900, 60, 3600),
    JWT_REFRESH_EXPIRES_IN: integer(2592000, 3600, 7776000),
    JWT_ISSUER: z.string().min(1).default('gaffora-server'),
    JWT_AUDIENCE: z.string().min(1).default('gaffora-mobile'),
    BCRYPT_SALT_ROUNDS: integer(12, 10, 15),
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: integer(587, 1, 65535),
    SMTP_SECURE: boolean,
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,
    SMTP_FROM_EMAIL: z.email(),
    SMTP_FROM_NAME: z.string().min(1).default('Gaffora'),
    MAIL_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/),
    APP_URL: z.url().refine((v) => /^https?:\/\//.test(v), 'Expected HTTP(S) URL'),
    CLOUDINARY_CLOUD_NAME: optionalString,
    CLOUDINARY_API_KEY: optionalString,
    CLOUDINARY_API_SECRET: optionalString,
    AWS_ACCESS_KEY_ID: optionalString,
    AWS_SECRET_ACCESS_KEY: optionalString,
    AWS_REGION: optionalString,
    AWS_S3_BUCKET_NAME: optionalString,
    STORAGE_PROVIDER: z.enum(['auto', 'cloudinary', 's3']).default('auto'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:8081')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    RATE_LIMIT_WINDOW_MS: integer(900000),
    RATE_LIMIT_MAX_REQUESTS: integer(100),
    AUTH_RATE_LIMIT_MAX: integer(10),
    REDIS_URL: optionalString,
    TRUST_PROXY_HOPS: integer(0, 0, 5),
    REQUEST_TIMEOUT_MS: integer(25000, 1000, 55000),
    UPLOAD_MAX_BYTES: integer(3000000, 1, 3000000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    VERCEL_URL: optionalString,
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.JWT_ACCESS_SECRET === v.JWT_REFRESH_SECRET)
      issue('JWT_REFRESH_SECRET', 'Access and refresh secrets must differ');
    if (Boolean(v.SMTP_USER) !== Boolean(v.SMTP_PASSWORD))
      issue('SMTP_USER', 'SMTP credentials must be configured together');
    if (v.SMTP_PORT === 465 && !v.SMTP_SECURE)
      issue('SMTP_SECURE', 'Port 465 requires SMTP_SECURE=true for implicit TLS');
    for (const origin of v.CORS_ORIGINS) {
      try {
        const url = new URL(origin);
        if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) throw new Error();
      } catch {
        issue('CORS_ORIGINS', 'Provide comma-separated HTTP(S) origins without paths or wildcards');
      }
    }
    if (v.REDIS_URL && !/^rediss?:\/\//.test(v.REDIS_URL))
      issue('REDIS_URL', 'Expected redis:// or rediss:// URL');
    if (v.NODE_ENV === 'production') {
      if (!v.REDIS_URL) issue('REDIS_URL', 'Production requires a shared Redis limiter');
      if (!v.CORS_ORIGINS.length || v.CORS_ORIGINS.some((o) => !o.startsWith('https://')))
        issue('CORS_ORIGINS', 'Production requires explicit HTTPS origins');
      if (!v.APP_URL.startsWith('https://')) issue('APP_URL', 'Production requires HTTPS');
      for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const)
        if (
          v[key].length < 48 ||
          /^(.)\1+$/.test(v[key]) ||
          /change.?me|example|secret|placeholder/i.test(v[key])
        )
          issue(
            key,
            'Use an independently generated high-entropy secret of at least 48 characters',
          );
      if (!v.SMTP_USER) issue('SMTP_USER', 'Production requires authenticated SMTP');
    }
    if (v.CLOUDINARY_CLOUD_NAME && !/^[a-zA-Z0-9_-]+$/.test(v.CLOUDINARY_CLOUD_NAME))
      issue('CLOUDINARY_CLOUD_NAME', 'Invalid cloud name');
    if (v.AWS_REGION && !/^[a-z]{2}(?:-[a-z]+)+-\d$/.test(v.AWS_REGION))
      issue('AWS_REGION', 'Invalid AWS region');
    if (
      v.AWS_S3_BUCKET_NAME &&
      (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(v.AWS_S3_BUCKET_NAME) ||
        v.AWS_S3_BUCKET_NAME.includes('..'))
    )
      issue('AWS_S3_BUCKET_NAME', 'Invalid S3 bucket name');
    const cloud = Boolean(
      v.CLOUDINARY_CLOUD_NAME && v.CLOUDINARY_API_KEY && v.CLOUDINARY_API_SECRET,
    );
    const s3 = Boolean(
      v.AWS_ACCESS_KEY_ID && v.AWS_SECRET_ACCESS_KEY && v.AWS_REGION && v.AWS_S3_BUCKET_NAME,
    );
    if (
      (v.STORAGE_PROVIDER === 'cloudinary' && !cloud) ||
      (v.STORAGE_PROVIDER === 's3' && !s3) ||
      (v.STORAGE_PROVIDER === 'auto' && !cloud && !s3)
    )
      issue(
        'STORAGE_PROVIDER',
        'Fully configure Cloudinary or S3; explicit selection cannot fall back',
      );
  });
export function parseEnv(input: Record<string, unknown>) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new Error(
      `Invalid environment: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  const config = result.data;
  const selected =
    config.STORAGE_PROVIDER === 'auto'
      ? config.CLOUDINARY_CLOUD_NAME && config.CLOUDINARY_API_KEY && config.CLOUDINARY_API_SECRET
        ? 'cloudinary'
        : 's3'
      : config.STORAGE_PROVIDER;
  return { ...config, STORAGE_PROVIDER: selected as 'cloudinary' | 's3' };
}
export const env = parseEnv(process.env);
export type Environment = ReturnType<typeof parseEnv>;
