import { describe, it, expect, vi } from 'vitest';
import { deploymentConfig } from '../../src/config/deploy.config.js';
import { deploy } from '../../scripts/deployment.js';
const input = {
  VERCEL_TOKEN: 'test-token',
  VERCEL_ORG_ID: 'team-test',
  VERCEL_PROJECT_ID: 'prj-test',
  GITHUB_REPOSITORY_ID: '123',
  GITHUB_SHA: 'a'.repeat(40),
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'push',
  GITHUB_ACTIONS: 'true',
};
describe('production deployment boundary', () => {
  it('rejects feature branches, pull requests and local invocations', () => {
    for (const override of [
      { GITHUB_REF: 'refs/heads/feature' },
      { GITHUB_EVENT_NAME: 'pull_request' },
      { GITHUB_ACTIONS: 'false' },
    ])
      expect(() => deploymentConfig({ ...input, ...override })).toThrow('Invalid deployment');
  });
  it('deploys the verified SHA to production and waits for readiness', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ name: 'gaffora' }))
      .mockResolvedValueOnce(Response.json({ id: 'dpl-test', readyState: 'BUILDING' }))
      .mockResolvedValueOnce(
        Response.json({ id: 'dpl-test', readyState: 'READY', url: 'gaffora.example' }),
      );
    const pause = vi.fn().mockResolvedValue(undefined);
    expect((await deploy(deploymentConfig(input), request, pause)).readyState).toBe('READY');
    const body = JSON.parse(String(request.mock.calls[1]?.[1]?.body));
    expect(body.target).toBe('production');
    expect(body.gitSource.sha).toBe(input.GITHUB_SHA);
    expect(pause).toHaveBeenCalledOnce();
  });
  it('fails on remote build errors', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ name: 'gaffora' }))
      .mockResolvedValueOnce(Response.json({ id: 'dpl-test', readyState: 'ERROR' }));
    await expect(deploy(deploymentConfig(input), request)).rejects.toThrow('ERROR');
  });
});
