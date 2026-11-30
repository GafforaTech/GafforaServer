import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
const mocks = vi.hoisted(() => ({ app: vi.fn(), initialize: vi.fn(), failImport: false }));
vi.mock('../../src/app.js', () => {
  if (mocks.failImport) throw new Error('Invalid environment: REDIS_URL: Required');
  return { app: mocks.app };
});
vi.mock('../../src/bootstrap.js', () => ({ initializeInfrastructure: mocks.initialize }));
function response() {
  const res = { headersSent: false, status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}
beforeEach(() => {
  vi.resetModules();
  mocks.failImport = false;
  mocks.app.mockReset();
  mocks.initialize.mockReset().mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
describe('Vercel request boundary', () => {
  it('catches configuration failures during app import', async () => {
    mocks.failImport = true;
    const { default: handler } = await import('../../api/index.js');
    const res = response();
    await handler({} as Request, res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }));
    expect(mocks.app).not.toHaveBeenCalled();
  });
  it('can retry infrastructure initialization without exposing provider errors', async () => {
    const { default: handler } = await import('../../api/index.js');
    mocks.initialize.mockRejectedValueOnce(new Error('mongodb://user:password@private-host'));
    const failed = response();
    await handler({} as Request, failed as unknown as Response);
    expect(failed.status).toHaveBeenCalledWith(503);
    expect(JSON.stringify(failed.json.mock.calls)).not.toContain('password');
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('private-host');
    const success = response();
    const req = {} as Request;
    await handler(req, success as unknown as Response);
    expect(mocks.app).toHaveBeenCalledWith(req, success);
  });
});
