import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app.js';
describe('application boundary', () => {
  it('provides liveness separately from readiness without opening a listener', async () => {
    expect((await request(app).get('/api/v1/health/live')).status).toBe(200);
    expect((await request(app).get('/api/v1/health/ready')).status).toBe(503);
  });
  it('protects user and upload APIs', async () => {
    expect((await request(app).get('/api/v1/users/me')).status).toBe(401);
    expect((await request(app).post('/api/v1/storage')).status).toBe(401);
  });
  it('accepts native requests without requiring browser CORS headers', async () => {
    const response = await request(app).get('/api/v1/health/live');
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    const withOrigin = await request(app)
      .get('/api/v1/health/live')
      .set('Origin', 'https://untrusted.example');
    expect(withOrigin.status).toBe(200);
    expect(withOrigin.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('returns JSON errors and correlation IDs', async () => {
    const r = await request(app).get('/missing');
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('NOT_FOUND');
    expect(r.headers['x-request-id']).toBeTruthy();
    expect(r.headers['x-content-type-options']).toBe('nosniff');
  });
  it('serves OpenAPI contracts', async () => {
    const r = await request(app).get('/api/v1/openapi.json');
    expect(r.status).toBe(200);
    expect(r.body.openapi).toMatch(/^3\./);
  });
  it('rejects malformed JSON', async () => {
    const r = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{');
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('INVALID_JSON');
  });
});
