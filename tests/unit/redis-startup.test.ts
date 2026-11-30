import { describe, it, expect, vi } from 'vitest';
import { rateLimit } from 'express-rate-limit';
import { DeferredRedisStore } from '../../src/config/rate-limit.config.js';
describe('Redis startup ordering', () => {
  it('defers script loading until infrastructure initialization', async () => {
    const command = vi.fn().mockResolvedValue('script-sha');
    const store = new DeferredRedisStore({ sendCommand: command });
    rateLimit({ store, windowMs: 60000, limit: 10 });
    expect(command).not.toHaveBeenCalled();
    await store.initialize();
    expect(command).toHaveBeenCalledTimes(2);
    expect(command.mock.calls[0]?.slice(0, 2)).toEqual(['SCRIPT', 'LOAD']);
  });
});
