import { z } from 'zod';
import { accountSettingsSchema, settingsPatchSchema } from '../../contracts/account-settings.js';
import { supportSchema } from './settings.service.js';
const id = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
};
const schema = (value: z.ZodType) => z.toJSONSchema(value, { io: 'input' });
const object = { type: 'object', additionalProperties: true };
function operation(summary: string, body?: object, data: object = object, status = 200) {
  return {
    summary,
    tags: ['Settings'],
    security: [{ bearerAuth: [] }],
    ...(body
      ? { requestBody: { required: true, content: { 'application/json': { schema: body } } } }
      : {}),
    responses: {
      [status]: {
        description: 'Success',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                success: { const: true },
                message: { type: 'string' },
                data,
                meta: { type: 'null' },
              },
            },
          },
        },
      },
      400: { description: 'Invalid input' },
      401: { description: 'Session required' },
      403: { description: 'Invalid password/code or insufficient role' },
      429: { description: 'Rate limited' },
    },
  };
}
const password = schema(z.object({ currentPassword: z.string().min(1).max(200) }));
const code = z.string().regex(/^(\d{6}|[a-f0-9]{20})$/);
export const settingsPaths = {
  '/settings': {
    get: operation('Read account preferences', undefined, schema(accountSettingsSchema)),
    patch: operation(
      'Merge supplied account preferences',
      schema(settingsPatchSchema),
      schema(accountSettingsSchema),
    ),
  },
  '/settings/sessions': {
    get: operation('List up to 100 owned active sessions', undefined, {
      type: 'array',
      items: object,
    }),
  },
  '/settings/sessions/{id}': {
    parameters: [id],
    delete: operation('Revoke an owned session', undefined, { type: 'null' }),
  },
  '/settings/login-activity': {
    get: {
      ...operation('List latest 50 sign-ins, retained for 90 days', undefined, {
        type: 'array',
        items: object,
      }),
      parameters: [
        { name: 'before', in: 'query', schema: { type: 'string', format: 'date-time' } },
      ],
    },
  },
  '/settings/blocked-users': {
    get: operation('List blocked accounts', undefined, { type: 'array', items: object }),
  },
  '/settings/blocked-users/{id}': {
    parameters: [id],
    put: operation('Block an account', undefined, { type: 'null' }),
    delete: operation('Unblock an account', undefined, { type: 'null' }),
  },
  '/settings/support-requests': {
    get: operation('Read your latest 50 support requests'),
    post: operation('Submit an idempotent support request', schema(supportSchema), object, 201),
  },
  '/settings/account/deactivate': {
    post: operation('Deactivate and revoke all sessions; sign in to reactivate', password),
  },
  '/settings/account/delete': {
    post: operation('Request deletion and revoke all sessions; no immediate purge', password),
  },
  '/settings/security': { get: operation('Read authenticator enrollment status') },
  '/settings/security/2fa/setup': {
    post: operation('Start 10-minute authenticator enrollment', password),
  },
  '/settings/security/2fa/confirm': {
    post: operation(
      'Enable authenticator and return single-use recovery codes once',
      schema(z.object({ code })),
    ),
  },
  '/settings/security/2fa/disable': {
    post: operation(
      'Disable authenticator after password and factor verification',
      schema(z.object({ currentPassword: z.string(), code })),
    ),
  },
  '/settings/admin/requests': {
    get: {
      ...operation('ADMIN: list support and deletion requests'),
      parameters: [
        { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
        {
          name: 'status',
          in: 'query',
          schema: { type: 'string', enum: ['received', 'in_review', 'resolved'] },
        },
      ],
    },
  },
  '/settings/admin/requests/{id}': {
    parameters: [id],
    patch: operation(
      'ADMIN: update triage status; does not erase account data',
      schema(z.object({ status: z.enum(['received', 'in_review', 'resolved']) })),
    ),
  },
};
