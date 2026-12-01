import { randomBytes } from 'node:crypto';
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/gaffora-test',
  JWT_ACCESS_SECRET: randomBytes(48).toString('hex'),
  JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
  BCRYPT_SALT_ROUNDS: '10',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_FROM_EMAIL: 'test@example.test',
  MAIL_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  CLOUDINARY_CLOUD_NAME: 'test-cloud',
  CLOUDINARY_API_KEY: '123456',
  CLOUDINARY_API_SECRET: 'test-only-placeholder',
  STORAGE_PROVIDER: 'auto',
  REDIS_URL: '',
  LOG_LEVEL: 'silent',
  AUTH_RATE_LIMIT_MAX: '100',
  RATE_LIMIT_MAX_REQUESTS: '1000',
});

// Integration suites share an IP and intentionally exercise many auth flows.
process.env.AUTH_RATE_LIMIT_MAX = '1000';
