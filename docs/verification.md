# Verification record

Verified on 29 November 2026 in the local workspace with Node.js 26.0.0 and npm 11.12.1. Deployment and CI target Node.js 24 via `.nvmrc` and Docker.

| Check                  | Result                              |
| ---------------------- | ----------------------------------- |
| `npm ci`               | Passed; clean lockfile installation |
| `npm run format:check` | Passed                              |
| `npm run lint`         | Passed                              |
| `npm run typecheck`    | Passed                              |
| `npm test`             | 41 tests passed across 9 files      |
| `npm run build`        | Passed                              |
| `npm audit`            | Zero reported vulnerabilities       |

The tests include real isolated MongoDB instances and replica-set transactions, registration rollback, login, refresh rotation and replay revocation, password recovery, email verification, authorization, cookie-origin checks, encrypted mail outbox persistence and retry scheduling, storage ownership and deletion, HTTP validation and rate limits, provider mocks, and production deployment guards. Redis script initialization ordering is regression-tested with mocked commands.

SMTP delivery, Cloudinary, S3, a live shared Redis service, and a Vercel deployment were not exercised against external accounts. Storage and mail provider interactions are mocked. Deployment request construction and completion handling are mocked; no deployment was triggered. Docker and the hosted GitHub Actions workflow were configured but not executed here.

Before deployment, configure real credentials, provision a MongoDB replica set and Redis, create indexes, run the mail worker on separate infrastructure, connect Vercel to GitHub, and configure the protected production environment. See the README for setup and platform limitations.

## Vercel Git deployment update

Automatic Git deployments are enabled for `main` only. The active path is Vercel's GitHub integration, using `npm run vercel-build`; no GitHub Actions deployment or token is required. Node is pinned to 24.x. The old deployment utility remains available only as `deploy:legacy`.

The serverless handler now catches application import/configuration errors as well as infrastructure initialization errors. Regression tests exercise import failure, safe 503 responses and retry after infrastructure failure. Unit tests pass (27 tests). TypeScript compilation and a production build/configuration check pass with synthetic, structurally valid configuration; that check intentionally does not contact providers.

Checking the current local environment against production rules rejects HTTP `APP_URL` and `CORS_ORIGINS`. Set actual HTTPS frontend values in Vercel Production settings. Local `.env` is excluded from upload. No remote Vercel project was changed or deployed, and the original function error has not been conclusively diagnosed without its exact runtime log. MongoDB, Redis, SMTP and storage still need reachable, valid deployment configuration.
