import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { validate } from '../../src/middlewares/validation.middleware.js';
import { errorHandler } from '../../src/middlewares/error.middleware.js';
import { limiter } from '../../src/config/rate-limit.config.js';
import { pagination, paginationSchema } from '../../src/utils/pagination.util.js';
describe('HTTP protections', () => {
  it('returns field errors without reflecting secrets', async () => {
    const app = express();
    app.use(express.json());
    app.post('/', validate(z.object({ password: z.string().min(12) })), (_req, res) =>
      res.sendStatus(204),
    );
    app.use(errorHandler);
    const r = await request(app).post('/').send({ password: 'secret' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(r.body)).not.toContain('secret');
  });
  it('limits repeated requests with a consistent error', async () => {
    const app = express();
    app.use(limiter('test', 2, 60000));
    app.get('/', (_req, res) => res.sendStatus(200));
    await request(app).get('/');
    await request(app).get('/');
    const r = await request(app).get('/');
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('RATE_LIMITED');
  });
  it('caps pagination', () => {
    expect(paginationSchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(pagination(2, 20, 21).pages).toBe(2);
  });
});
