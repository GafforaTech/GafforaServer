# GafforaServer

Backend foundation for the Gaffora mobile application. This repository contains a TypeScript Express API, MongoDB persistence, JWT sessions, role/permission authorization, transactional email and interchangeable Cloudinary/S3 storage. It does not add application-specific business entities.

## Architecture and stack

Node.js 24 LTS, Express, TypeScript, Mongoose, Zod, bcrypt, JSON Web Tokens, Nodemailer, Pino, Redis-backed express-rate-limit, Cloudinary and AWS SDK v3. Vitest and Supertest cover unit and integration behavior. ESLint and Prettier enforce code quality. Exact resolved versions are committed in `package-lock.json`; use `npm ci`.

Feature routes invoke controllers; controllers delegate operations to services; repositories/models own persistence. Configuration and infrastructure are centralized. `src/app.ts` does not listen, `src/server.ts` starts the conventional server, and `api/index.ts` provides the Vercel handler. See [architecture decisions](docs/architecture.md).

```text
api/index.ts                 Vercel entry point
src/
  app.ts, bootstrap.ts, server.ts
  config/                    Validated environment and connections
  modules/
    auth/                    Authentication and persisted sessions
    users/                   Profiles and privileged listing
    email/                   Encrypted durable outbox and templates
    storage/                 Ownership records and provider adapters
    health/                  Liveness and readiness
  middlewares/               Security, authorization and validation
  services/                  Password, JWT and token primitives
  utils/                     Responses, errors, logging and pagination
  docs/openapi.ts            API contract
scripts/                     Index creation and bounded mail worker
tests/unit/, tests/integration/
docs/architecture.md
.github/workflows/production.yml
```

## Local setup

Prerequisites: Node.js 24, npm, a MongoDB replica set (MongoDB Atlas or Docker), and complete credentials for either Cloudinary or S3. Docker Compose also provides local Redis and Mailpit. The API runs on the host; the Compose services bind only to loopback and have development-only authentication settings.

```sh
npm ci
cp .env.example .env
docker compose up -d
# Fill .env with generated secrets and one storage provider's credentials.
npm run db:indexes
npm run dev
```

Use `MONGODB_URI=mongodb://127.0.0.1:27017/gaffora?replicaSet=rs0&directConnection=true` for the supplied local replica set. MongoDB transactions require a replica set; a standalone MongoDB server is insufficient. For Atlas, create a dedicated database user with only the required database permissions and configure network access.

The default port is 4000. Swagger UI is at `http://localhost:4000/api/v1/docs`; the machine-readable specification is at `/api/v1/openapi.json`. API routes use `API_PREFIX`, default `/api/v1`.

## Environment configuration

All environment values go through Zod in `src/config/env.config.ts`. Invalid configuration aborts initialization with field names and validation explanations. `.env.example` lists every supported variable; it intentionally contains no usable secrets.

| Variables                                                                        | Configuration                                                               |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `NODE_ENV`, `PORT`, `API_PREFIX`                                                 | Runtime mode, listener port and versioned prefix                            |
| `MONGODB_URI`                                                                    | Environment-specific replica-set database URI                               |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                                        | Independently generated keys; production requires at least 48 characters    |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`                                | Lifetimes in **seconds**, default 900 and 2592000                           |
| `JWT_ISSUER`, `JWT_AUDIENCE`                                                     | Must remain consistent across API instances                                 |
| `BCRYPT_SALT_ROUNDS`                                                             | 10–15, default 12                                                           |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`                                          | SMTP endpoint; true means implicit TLS, normally port 465                   |
| `SMTP_USER`, `SMTP_PASSWORD`                                                     | Both configured together; required in production                            |
| `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`                                              | Verified sender identity                                                    |
| `MAIL_ENCRYPTION_KEY`                                                            | 32 random bytes encoded as 64 hex characters; protects queued mail payloads |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`           | Complete Cloudinary account credentials                                     |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME` | Complete S3 configuration                                                   |
| `STORAGE_PROVIDER`                                                               | `auto`, `cloudinary`, or `s3`                                               |
| `REDIS_URL`                                                                      | Shared Redis URL, required in production; prefer TLS (`rediss://`) remotely |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `AUTH_RATE_LIMIT_MAX`         | Global and sensitive-endpoint request budgets                               |
| `TRUST_PROXY_HOPS`                                                               | Default 0; set only for your verified proxy topology                        |
| `REQUEST_TIMEOUT_MS`                                                             | HTTP timeout, shorter than deployment function duration                     |
| `UPLOAD_MAX_BYTES`                                                               | Maximum 3,000,000 bytes                                                     |
| `LOG_LEVEL`, `VERCEL_URL`                                                        | Logging and deployment context                                              |

Generate each JWT secret separately with `openssl rand -hex 48`; generate the mail encryption key with `openssl rand -hex 32`. Store them in the deployment secret manager. Changing JWT secrets invalidates existing tokens. Retain the mail encryption key until all jobs encrypted with it have drained; this foundation does not implement multi-key mail decryption.

Production requires authenticated SMTP and shared Redis. Expo Go and Android emulator clients use the deployed HTTPS backend URL and JSON tokens; the backend does not configure browser cross-origin access. Never ship server credentials in an Expo public environment variable.

### Email

For local Mailpit use host `127.0.0.1`, port `1025`, `SMTP_SECURE=false`, and blank SMTP credentials. Inspect messages at `http://localhost:8025`. For production use an authenticated SMTP provider, verify the sender domain and configure SPF/DKIM/DMARC with that provider.

Email templates include verification, reset, welcome, password-change and security notifications, with HTML and plain text. Authentication operations enqueue encrypted messages in MongoDB. Run `npm run mail:worker` repeatedly from a scheduler on a worker host (for example once per minute); each run processes a bounded batch. The worker needs the same database, encryption key and SMTP configuration as the API. Install with full `npm ci` because this operational script uses `tsx`.

For Gmail implicit TLS, use `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465` and `SMTP_SECURE=true`, with the account credentials in `.env`. Run `npm run mail:verify` to check TLS connectivity and authentication without sending mail. Restart the API and worker after changing environment values. Run `npm run mail:worker` to process queued messages; SMTP verification alone does not process the outbox.

A queued message has not been sent. SMTP **accepted** means the SMTP server accepted responsibility for it; this is not proof of mailbox **delivery**. Delivery tracking requires provider webhooks and is not implemented. Leases and retries support at-least-once processing, so a crash after acceptance can cause duplicate emails. Monitor failed jobs and backlog. Do not run a detached worker inside a Vercel request.

### Storage

With `STORAGE_PROVIDER=auto`, complete Cloudinary configuration wins, then complete S3 configuration. If neither is complete, startup fails. Explicit `cloudinary` or `s3` selection requires that provider's credentials and never falls back. Only the selected adapter initializes; uploads never switch providers silently.

Configure Cloudinary with the account cloud name/API key/API secret. Configure S3 with a regional bucket and credentials scoped to object put/get/delete operations on the application's prefix. Keep S3 Block Public Access enabled for private data. Private objects use expiring signed URLs. S3 returns expiring signed URLs even for public visibility; the adapter keeps the bucket private. Cloudinary public assets have permanent public URLs.

Uploads accept the `file` multipart field plus optional `visibility` (`private` by default). JPEG, PNG, WebP and MP4 are accepted; size and file content/MIME are checked. Persisted ownership controls metadata and deletion; users cannot submit arbitrary provider keys to delete others' objects. Provider secrets never enter API responses. A shared provider and storage configuration is required across instances; migrating existing objects between providers is an explicit operational task.

## Commands

| Command                                          | Purpose                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------- |
| `npm run dev`                                    | Watch TypeScript server                                             |
| `npm run build` / `npm start`                    | Compile and run production HTTP server                              |
| `npm run typecheck`                              | Check source, scripts and tests                                     |
| `npm run lint`                                   | ESLint                                                              |
| `npm run format` / `npm run format:check`        | Format / verify formatting                                          |
| `npm test`                                       | All tests                                                           |
| `npm run test:unit` / `npm run test:integration` | Test suites separately                                              |
| `npm run test:watch` / `npm run test:coverage`   | Watch / coverage                                                    |
| `npm run db:indexes`                             | Add declared indexes explicitly                                     |
| `npm run vercel-build`                           | Build and validate production environment for Vercel Git deployment |
| `npm run mail:worker`                            | Process a bounded outbox batch                                      |

Run `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before deployment. Integration tests use isolated MongoDB test infrastructure and mock external delivery/storage; they do not prove real SMTP or cloud credentials. First use of mongodb-memory-server may download a MongoDB binary, requiring network access and a compatible OS.

## Deployment

### Automatic Vercel Git deployments

Connect this repository directly to Vercel's GitHub integration. Pushes/merges to `main` trigger deployment; other branches are disabled by `git.deploymentEnabled` in `vercel.json`. No GitHub Actions workflow, GitHub deployment secrets, or REST deployment script is required.

Set these project settings in Vercel:

| Setting           | Value                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| Root Directory    | Repository root if this is the backend-only repo; `GafforaServer` if importing the parent monorepo |
| Framework Preset  | Other (`framework: null` is intentional)                                                           |
| Production Branch | `main`                                                                                             |
| Node.js           | `24.x` (also pinned in package.json)                                                               |
| Install Command   | `npm ci --include=dev`                                                                             |
| Build Command     | `npm run vercel-build`                                                                             |
| Output Directory  | `public`                                                                                           |

Remove any old dashboard build/ignore overrides that skip builds or invoke GitHub-only scripts. `public` is only static output: the actual backend runs as `api/index.ts`, with all requests rewritten to `/api`. Do not set Output Directory to `dist`, which would expose compiled source as static files. Do not start `src/server.ts` in Vercel.

The build compiles TypeScript and validates **Production** configuration without connecting to external services. Missing/invalid settings fail the build with field names rather than deploying a function that immediately crashes. Runtime imports and infrastructure initialization are inside the handler's error boundary. MongoDB/Redis/storage startup failures return generic JSON 503 and write a safe server log. This does not make unavailable infrastructure healthy.

Add application environment values in **Vercel → Project Settings → Environment Variables → Production**. Your local `.env` is not uploaded. Required configuration:

- `NODE_ENV=production`, `API_PREFIX=/api/v1`.
- `MONGODB_URI`: reachable MongoDB replica set/Atlas URL. Configure database-user permissions and network access for the deployed function.
- `REDIS_URL`: reachable Redis TCP/TLS URL (`redis://` or `rediss://`), not an HTTP REST URL. Production rate limiting requires Redis.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`: distinct random secrets of at least 48 characters.
- `MAIL_ENCRYPTION_KEY`: 64 hexadecimal characters (32 random bytes); use the same key on the mail worker.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`. Gmail port 465 requires `SMTP_SECURE=true`.
- `STORAGE_PROVIDER=cloudinary` plus `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`; or `STORAGE_PROVIDER=s3` plus `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME`.
- `TRUST_PROXY_HOPS=1` for the normal direct Vercel ingress; verify this if another proxy is added. `REQUEST_TIMEOUT_MS=25000` must remain below the 30-second function limit.

Use separate production credentials, create database indexes with `npm run db:indexes` against the intended database before traffic, and run `npm run mail:worker` from a separate scheduler/worker host. Deploying the API does not itself deliver queued email. Uploads remain capped at 3 MB.

After connecting and pushing to `main`, check Vercel Build Logs, then request `/api/v1/health/live` and `/api/v1/health/ready` on the deployed URL. The bare `/` route currently returns an API 404; that alone is not a failed deployment. For `FUNCTION_INVOCATION_FAILED`, inspect the function Runtime Logs for that request. A 503 indicates caught startup/configuration/infrastructure failure. Share the exact log if it persists; the original reported error cannot be conclusively diagnosed from its approximate wording.

For optional branch previews later, enable the desired branches under `git.deploymentEnabled` and configure isolated Preview environment values first. The old deployment script is retained only as `npm run deploy:legacy`; the temporarily moved `github/workflows` directory is not used by GitHub or Vercel. It is not part of the active deployment path.

Official references: [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration), [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

### Traditional deployment

Build the Docker image and provide production environment variables at runtime. The image runs as an unprivileged user and serves port 4000 unless configured otherwise. Place it behind TLS ingress and configure proxy trust explicitly. The Compose file is only local infrastructure, not a production deployment. Deploy the mail scheduler separately; it needs the repository and full dependencies for the TypeScript operational script.

The REST API does not implement persistent WebSockets. Use a managed real-time provider or a separate Socket.IO service on persistent infrastructure for future event subscriptions; see the architecture decision record. Vercel's function runtime, payload and execution limits still apply: [official Express deployment documentation](https://vercel.com/docs/frameworks/backend/express).

## API endpoints

All paths below are relative to `/api/v1`. Successful JSON responses use `{success:true,message,data,meta}`; errors use `{success:false,message,code,errors}`. Use `code` for application decisions and validation details to highlight inputs. Do not assume every non-2xx response from the internet is JSON; a proxy can return a different format.

| Method       | Path                                       | Access / operation                                 |
| ------------ | ------------------------------------------ | -------------------------------------------------- |
| POST         | `/auth/register`                           | Public; email, name, password; queues verification |
| POST         | `/auth/login`                              | Public; email, password, optional useCookie        |
| POST         | `/auth/refresh`                            | Refresh token in JSON, or trusted-origin cookie    |
| POST         | `/auth/logout`                             | Bearer; revoke current session                     |
| POST         | `/auth/logout-all`                         | Bearer; invalidate every session                   |
| POST         | `/auth/forgot-password`                    | Public; generic accepted recovery response         |
| POST         | `/auth/reset-password`                     | Public; one-time token and new password            |
| POST         | `/auth/change-password`                    | Bearer; currentPassword and password               |
| POST         | `/auth/verify-email`                       | Public; one-time verification token                |
| POST         | `/auth/resend-verification`                | Public; generic accepted response                  |
| GET / PATCH  | `/users/me`                                | Bearer; read profile / update name                 |
| GET          | `/users`                                   | ADMIN/SUPER_ADMIN; paginated user listing          |
| POST / GET   | `/storage`                                 | Bearer; upload / list last 100 owned assets        |
| GET          | `/email/:id`                               | SUPER_ADMIN; outbox status only                    |
| GET / DELETE | `/storage/:id`                             | Bearer; owned file metadata / deletion             |
| GET          | `/health`, `/health/live`, `/health/ready` | Service, process and readiness checks              |
| GET          | `/docs`, `/openapi.json`                   | Swagger UI / OpenAPI                               |

User listing accepts `page`, `limit` (maximum 100), literal name `search`, `role`, `sort=createdAt|name` and `order=asc|desc`. Registration assigns `USER`; there is no public role-escalation API. Provision initial administrator roles through a controlled database operation by an authorized operator. Access middleware rechecks persisted identity/session state, so invalidation applies to existing access JWTs too.

Passwords require at least 12 characters with lowercase, uppercase and a digit; they may not exceed 72 UTF-8 bytes. Email/reset tokens are single-use and expiring. Reset and password change invalidate existing sessions. Login returns access and refresh tokens plus the user. Refresh rotates the refresh credential; replay revokes the affected session. Rotation never extends the absolute session lifetime established at login (default 30 days); sign in again when it expires. Cookie mode uses HTTP-only, same-site cookies and omits the refresh token from JSON. Optional browser cookie refresh requires the backend’s own origin; native clients should use the independent JSON bearer flow.

## Expo / React Native integration

Set `EXPO_PUBLIC_API_URL` to the environment's HTTPS URL including `/api/v1`. On a physical device, `localhost` refers to that device, not your development computer; use a reachable development host or Vercel preview. The base URL is public configuration, not a server credential.

Persist refresh tokens with `expo-secure-store`, never AsyncStorage. Keep access tokens in memory where practical. Serialize refresh requests with one shared in-flight promise: multiple concurrent uses of the same refresh token trigger reuse detection. Save the newly rotated token before releasing waiting requests. If secure persistence fails or refresh is denied, clear credentials and ask the user to sign in again. A mobile network can lose the response after rotation, so a retry of the old token is intentionally not guaranteed to recover the session.

```ts
import * as SecureStore from 'expo-secure-store';

const baseUrl = process.env.EXPO_PUBLIC_API_URL;

async function signIn(email: string, password: string) {
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(20_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.code ?? 'REQUEST_FAILED');
  await SecureStore.setItemAsync('refreshToken', result.data.refreshToken);
  return result.data.accessToken;
}

async function refreshOnce() {
  const refreshToken = await SecureStore.getItemAsync('refreshToken');
  const response = await fetch(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  const result = await response.json();
  if (!response.ok) {
    await SecureStore.deleteItemAsync('refreshToken');
    throw new Error(result.code ?? 'SESSION_EXPIRED');
  }
  await SecureStore.setItemAsync('refreshToken', result.data.refreshToken);
  return result.data.accessToken;
}
```

Send `Authorization: Bearer <accessToken>` for protected endpoints. After a 401, perform one serialized refresh and retry the original request once; avoid infinite refresh loops. Respect `Retry-After` for 429 responses and show recoverable network errors separately from validation failures. Do not automatically retry registration, upload or other non-idempotent writes after an ambiguous timeout.

For logout, call `POST /auth/logout` using the current access token, then remove local tokens even if the device is offline. If the server could not be reached, local removal does not revoke the remote session; use `/auth/logout-all` later when possible. Password reset/change requires a fresh login.

For multipart uploads, build React Native `FormData` with a `file` value containing the selected file's `uri`, `name` and MIME `type`, then add `visibility`. Send it to `/storage` with the bearer header. Let fetch generate the multipart Content-Type boundary; do not set that header manually. Keep files under the configured limit and handle 413/validation responses. Private signed URLs expire; fetch fresh metadata when needed. Upload failures can leave a failed ownership record or provider object; list `/storage` and delete the returned asset ID to clean it up. The API does not scan uploads for malware or transcode files; add those controls before accepting broader untrusted document types.

## External setup and operational limits

Real provider credentials, DNS email authentication, production database/Redis provisioning, initial administrator provisioning and GitHub environment protection are operator tasks. No deployment or real provider delivery is implied by passing local tests. Monitor readiness, Pino request IDs, database errors and the durable mail backlog. Readiness does not guarantee external provider delivery or validate every credential on every request. Keep secrets out of logs and rotate credentials using an operational rollout plan.

Deployment API contract: [Vercel create deployment](https://vercel.com/docs/rest-api/deployments/create-a-new-deployment). Deployment credentials and real provider integrations require external verification.

Verification and reset emails contain the existing expiring, single-use token without a frontend link. This is the current 64-character token contract, not the planned six-digit OTP flow. Mobile token consumption/OTP integration remains a separate task. Configure Expo `EXPO_PUBLIC_API_URL=https://your-backend.vercel.app/api/v1` and restart Metro after changes. The backend requires no frontend URL or browser origin list.

### Mobile authentication

Registration accepts `accountType` (`tenant`, `landlord`, `agent`), `phone`, and `delivery: "code"`. Tenant/landlord require `name`; agents require `agencyName` and `officeAddress`. Agents start pending verification with ordinary USER permissions. Responses contain only the public profile fields.

`POST /api/v1/auth/request-code` accepts `{email, purpose: "signup" | "reset"}`. `POST /api/v1/auth/verify-code` additionally accepts a six-digit `code`; signup verifies email, while reset returns a short-lived `resetToken` for the existing reset-password endpoint. Codes expire after ten minutes, allow five attempts and have a 30-second resend cooldown. Login now requires verified email. Legacy token verification/recovery endpoints remain compatible.

Code emails receive an awaited, targeted SMTP attempt after the transaction commits. Failed delivery stays queued; schedule the existing `npm run mail:worker` outside the request lifecycle for retries. SMTP acceptance is not delivery confirmation. MongoDB must support transactions (Atlas or a replica set). Run `npm run db:indexes` to add the `auth_challenges` expiry index; no destructive database reset or user deletion is required. Existing users retain their records; absent profile categories are presented as tenant and do not affect RBAC permissions.

### Verified signup and personalization

Code verification returns `{resetToken, signupToken}` with only the relevant field non-null. Signup proof expires in ten minutes; `POST /api/v1/auth/complete-signup` takes `{token}` and consumes it transactionally while creating the session. Password changes/reset and logout-all invalidate outstanding signup proofs. User responses never include these hashes. Run `npm run db:indexes` to add the sparse signup-proof index.

`PUT /api/v1/users/me/onboarding` accepts `{action:"skip"}` or `{action:"complete",preferences:{accountType,...}}` and returns the updated User. The validated preference schema differs for tenant, landlord and agent and must match the stored account type. User records store `onboardingStatus` and `preferences`; missing status defaults to pending without deleting or rewriting existing accounts. Saving preferences does not grant agency verification or elevated permissions. See generated OpenAPI for field enums and limits.

### Tenant recommendation profiles

`PUT /api/v1/users/me/onboarding` accepts tenant v2 profiles from `src/contracts/property-preferences.ts`: structured Nigerian state/city/area, property category and subtype, apartment room count, house features, or land area bounds in canonical square metres. Optional device coordinates include reported accuracy. Existing legacy payloads are preserved for compatibility, but users need v2 location detail before recommendation matching.

Saving atomically replaces preferences and increments `preferenceRevision`. Authenticated `GET /api/v1/recommendations?limit=20` reads the latest profile and ranks published, available inventory with explicit matching reasons; it never serves another user's cached ranking. City, area, subtype, rooms and requested house features add ranking weight. Category, state, transaction type, optional budget and land size constrain eligibility. This is transparent content-based ranking, not a trained behavioural model.

The `properties` collection/model defines the future inventory contract. No production listings or listing-write APIs are fabricated by this change. Run `npm run db:indexes` for its compound matching index. Until listing creation/moderation is built and real inventory is published, recommendations correctly return an empty array. Normalized location strings are matched exactly; location aliases and wider geographic search require an address catalogue in a later iteration.

### Tenant browsing and split recommendation profiles

The mobile tenant interface uses authenticated `/api/v1/properties`, `/properties/saved`, `/properties/:id`, `/properties/:id/saved` and `/conversations` routes. See `/api/v1/openapi.json` for methods and schemas. Listing creation/publication remains a separate future workflow; no production inventory is seeded. Records require `status: published` and `available: true` to be visible. `contactPhone` is an explicitly public listing contact; owner account phone/email are never automatically exposed.

Personalization supports v3 `intent: Both` with independently validated `rental` and `purchase` v2 profiles. v2 single profiles remain supported. Match percentages normalize content preference weights; they are not probabilities. Saving new preferences immediately changes ranking and increments preferenceRevision. Saved-property records and conversations are account-scoped. Chat uses polling, not push delivery.

Run `npm run db:indexes` in the deployment environment for declared SavedProperty and Conversation uniqueness/indexes (non-destructive); do not run it against an unintended database. Profile photo associations validate ownership of the uploaded image. Existing collections and user records are preserved.
