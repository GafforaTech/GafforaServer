import { z } from 'zod';
import { env } from '../config/env.config.js';
import * as auth from '../modules/auth/auth.validator.js';
import { updateUserSchema } from '../modules/users/user.validator.js';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object) => ({ 'application/json': { schema } });
const envelope = (data: object) => ({
  type: 'object',
  required: ['success', 'message', 'data', 'meta'],
  properties: {
    success: { type: 'boolean', const: true },
    message: { type: 'string' },
    data,
    meta: { type: ['object', 'null'], additionalProperties: true },
  },
});
const errors = {
  '400': { description: 'Invalid request', content: json(ref('Error')) },
  '401': { description: 'Missing, expired or revoked credentials', content: json(ref('Error')) },
  '403': {
    description: 'Insufficient permissions or invalid cookie origin',
    content: json(ref('Error')),
  },
  '409': { description: 'Conflicting resource', content: json(ref('Error')) },
  '429': { description: 'Rate limit exceeded', content: json(ref('Error')) },
  '500': { description: 'Internal error', content: json(ref('Error')) },
  '503': { description: 'Infrastructure unavailable', content: json(ref('Error')) },
};
function operation(
  summary: string,
  tag: string,
  body?: string,
  result = 'EmptyResponse',
  status = 200,
  secured = false,
) {
  return {
    summary,
    tags: [tag],
    security: secured ? [{ bearerAuth: [] }] : [],
    ...(body ? { requestBody: { required: true, content: json(ref(body)) } } : {}),
    responses: {
      [status]: { description: 'Operation completed', content: json(ref(result)) },
      ...errors,
    },
  };
}
const idParameter = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
};
const query = (name: string, schema: object) => ({ name, in: 'query', schema });

/** Request schemas are generated from the validators used by the controllers. */
export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'Gaffora API',
    version: '1.0.0',
    description:
      'Bearer authentication for mobile clients. Serialize refresh requests; each refresh token is single-use. Cookie refresh requires a trusted Origin. Passwords require 12 characters, lowercase, uppercase and a digit, and must not exceed 72 UTF-8 bytes.',
  },
  servers: [{ url: env.API_PREFIX }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      CodeRequest: z.toJSONSchema(auth.codeRequestSchema, { io: 'input' }),
      CodeVerify: z.toJSONSchema(auth.codeVerifySchema, { io: 'input' }),
      CodeResponse: envelope({
        type: 'object',
        properties: { resetToken: { type: ['string', 'null'] } },
        required: ['resetToken'],
      }),
      Register: z.toJSONSchema(auth.registerSchema, { io: 'input' }),
      Login: z.toJSONSchema(auth.loginSchema, { io: 'input' }),
      Refresh: z.toJSONSchema(auth.refreshSchema, { io: 'input' }),
      EmailRequest: z.toJSONSchema(auth.emailRequestSchema, { io: 'input' }),
      Token: z.toJSONSchema(auth.tokenSchema, { io: 'input' }),
      Reset: z.toJSONSchema(auth.resetSchema, { io: 'input' }),
      ChangePassword: z.toJSONSchema(auth.changeSchema, { io: 'input' }),
      UpdateUser: z.toJSONSchema(updateUserSchema, { io: 'input' }),
      Error: {
        type: 'object',
        required: ['success', 'message', 'code', 'errors'],
        properties: {
          success: { const: false },
          message: { type: 'string' },
          code: { type: 'string' },
          errors: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
      },
      User: {
        type: 'object',
        required: ['id', 'email', 'name', 'role', 'emailVerified', 'createdAt'],
        properties: {
          id: { type: 'string' },
          email: { type: 'string', format: 'email' },
          name: { type: 'string' },
          role: { enum: ['USER', 'ADMIN', 'SUPER_ADMIN'] },
          phone: { type: ['string', 'null'] },
          accountType: { enum: ['tenant', 'landlord', 'agent'] },
          agencyName: { type: ['string', 'null'] },
          officeAddress: { type: ['string', 'null'] },
          agentVerification: { enum: ['not_applicable', 'pending', 'verified'] },
          emailVerified: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      EmptyResponse: envelope({ type: 'null' }),
      UserResponse: envelope(ref('User')),
      UsersResponse: envelope({ type: 'array', items: ref('User') }),
      TokensResponse: envelope({
        type: 'object',
        required: ['accessToken', 'expiresIn'],
        properties: {
          accessToken: { type: 'string' },
          refreshToken: { type: 'string', description: 'Omitted in cookie mode' },
          expiresIn: { type: 'integer', description: 'Access lifetime in seconds' },
          user: ref('User'),
        },
      }),
      HealthResponse: envelope({ type: 'object', additionalProperties: true }),
      StorageResponse: envelope({
        type: 'object',
        properties: {
          id: { type: 'string' },
          size: { type: 'integer' },
          mimeType: { type: 'string' },
          visibility: { enum: ['public', 'private'] },
          url: { type: 'string', format: 'uri' },
          urlExpiresIn: { type: ['integer', 'null'] },
        },
      }),
      StorageListResponse: envelope({
        type: 'array',
        items: { type: 'object', additionalProperties: true },
      }),
      EmailStatusResponse: envelope({
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string' },
          attempts: { type: 'integer' },
          acceptedAt: { type: ['string', 'null'], format: 'date-time' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      }),
    },
  },
  paths: {
    '/auth/request-code': {
      post: operation(
        'Request a six-digit email code (30-second cooldown, ten-minute expiry)',
        'Auth',
        'CodeRequest',
        'EmptyResponse',
        202,
      ),
    },
    '/auth/verify-code': {
      post: operation(
        'Consume a code (five attempts); reset purpose returns a single-use reset token',
        'Auth',
        'CodeVerify',
        'CodeResponse',
      ),
    },
    '/auth/register': {
      post: operation(
        'Register and queue email verification',
        'Auth',
        'Register',
        'UserResponse',
        201,
      ),
    },
    '/auth/login': { post: operation('Create a session', 'Auth', 'Login', 'TokensResponse') },
    '/auth/refresh': {
      post: operation('Rotate a refresh token', 'Auth', 'Refresh', 'TokensResponse'),
    },
    '/auth/logout': {
      post: operation('Revoke current session', 'Auth', undefined, 'EmptyResponse', 200, true),
    },
    '/auth/logout-all': {
      post: operation('Invalidate all sessions', 'Auth', undefined, 'EmptyResponse', 200, true),
    },
    '/auth/forgot-password': {
      post: operation(
        'Queue recovery instructions if eligible',
        'Auth',
        'EmailRequest',
        'EmptyResponse',
        202,
      ),
    },
    '/auth/reset-password': {
      post: operation('Consume reset token and invalidate sessions', 'Auth', 'Reset'),
    },
    '/auth/change-password': {
      post: operation(
        'Change password and invalidate sessions',
        'Auth',
        'ChangePassword',
        'EmptyResponse',
        200,
        true,
      ),
    },
    '/auth/verify-email': { post: operation('Consume email verification token', 'Auth', 'Token') },
    '/auth/resend-verification': {
      post: operation(
        'Queue verification if eligible',
        'Auth',
        'EmailRequest',
        'EmptyResponse',
        202,
      ),
    },
    '/users/me': {
      get: operation('Read current user', 'Users', undefined, 'UserResponse', 200, true),
      patch: operation(
        'Update current user name',
        'Users',
        'UpdateUser',
        'UserResponse',
        200,
        true,
      ),
    },
    '/users': {
      get: {
        ...operation(
          'List users; requires users:read permission',
          'Users',
          undefined,
          'UsersResponse',
          200,
          true,
        ),
        parameters: [
          query('page', { type: 'integer', minimum: 1, default: 1 }),
          query('limit', { type: 'integer', minimum: 1, maximum: 100, default: 20 }),
          query('search', { type: 'string', maxLength: 100, description: 'Literal name search' }),
          query('role', { enum: ['USER', 'ADMIN', 'SUPER_ADMIN'] }),
          query('sort', { enum: ['createdAt', 'name'], default: 'createdAt' }),
          query('order', { enum: ['asc', 'desc'], default: 'desc' }),
        ],
      },
    },
    '/storage': {
      get: operation(
        'List up to 100 owned assets including failed uploads',
        'Storage',
        undefined,
        'StorageListResponse',
        200,
        true,
      ),
      post: {
        ...operation('Upload an owned file', 'Storage', undefined, 'StorageResponse', 201, true),
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: {
                    type: 'string',
                    format: 'binary',
                    description: `Maximum ${env.UPLOAD_MAX_BYTES} bytes; supported file signatures are validated`,
                  },
                  visibility: { enum: ['private', 'public'], default: 'private' },
                },
              },
            },
          },
        },
      },
    },
    '/email/{id}': {
      parameters: [idParameter],
      get: operation(
        'Read outbox status; requires email:dispatch permission',
        'Email',
        undefined,
        'EmailStatusResponse',
        200,
        true,
      ),
    },
    '/storage/{id}': {
      parameters: [idParameter],
      get: operation(
        'Read owned file metadata and URL',
        'Storage',
        undefined,
        'StorageResponse',
        200,
        true,
      ),
      delete: operation('Delete owned file', 'Storage', undefined, 'EmptyResponse', 200, true),
    },
    '/health': { get: operation('Read service health', 'Health', undefined, 'HealthResponse') },
    '/health/live': {
      get: operation('Read process liveness', 'Health', undefined, 'HealthResponse'),
    },
    '/health/ready': {
      get: operation('Read infrastructure readiness', 'Health', undefined, 'HealthResponse'),
    },
  },
};
