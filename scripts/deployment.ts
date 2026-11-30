import { setTimeout } from 'node:timers/promises';
import { z } from 'zod';
import type { DeploymentConfig } from '../src/config/deploy.config.js';
const stateSchema = z.object({
  id: z.string(),
  readyState: z.string(),
  url: z.string().optional(),
});
export async function deploy(
  config: DeploymentConfig,
  request: typeof fetch = fetch,
  pause: (ms: number) => Promise<unknown> = setTimeout,
) {
  const query = `?teamId=${encodeURIComponent(config.VERCEL_ORG_ID)}`;
  async function api(path: string, body?: unknown): Promise<unknown> {
    const response = await request(`https://api.vercel.com${path}${query}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${config.VERCEL_TOKEN}`,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw new Error(`Vercel request failed (${response.status}); inspect deployment dashboard`);
    return response.json();
  }
  const project = z
    .object({ name: z.string() })
    .parse(await api(`/v9/projects/${encodeURIComponent(config.VERCEL_PROJECT_ID)}`));
  let state = stateSchema.parse(
    await api('/v13/deployments', {
      name: project.name,
      project: config.VERCEL_PROJECT_ID,
      target: 'production',
      gitSource: {
        type: 'github',
        repoId: config.GITHUB_REPOSITORY_ID,
        ref: 'main',
        sha: config.GITHUB_SHA,
      },
    }),
  );
  const deadline = Date.now() + 600000;
  for (let attempt = 0; attempt < 120 && Date.now() < deadline; attempt++) {
    if (state.readyState === 'READY') return state;
    if (['ERROR', 'CANCELED'].includes(state.readyState))
      throw new Error(`Deployment ${state.id} ${state.readyState}`);
    await pause(5000);
    state = stateSchema.parse(await api(`/v13/deployments/${encodeURIComponent(state.id)}`));
  }
  throw new Error(`Deployment ${state.id} monitoring timed out; check Vercel before retrying`);
}
