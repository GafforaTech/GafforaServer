import { z } from 'zod';
const schema = z.object({
  VERCEL_TOKEN: z.string().min(1),
  VERCEL_ORG_ID: z.string().min(1),
  VERCEL_PROJECT_ID: z.string().min(1),
  GITHUB_REPOSITORY_ID: z.string().regex(/^\d+$/),
  GITHUB_SHA: z.string().regex(/^[a-f0-9]{40}$/),
  GITHUB_REF: z.literal('refs/heads/main'),
  GITHUB_EVENT_NAME: z.literal('push'),
  GITHUB_ACTIONS: z.literal('true'),
});
export function deploymentConfig(input: Record<string, unknown> = process.env) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new Error(
      `Invalid deployment configuration: ${result.error.issues.map((i) => i.path.join('.')).join(', ')}`,
    );
  return result.data;
}
export type DeploymentConfig = ReturnType<typeof deploymentConfig>;
