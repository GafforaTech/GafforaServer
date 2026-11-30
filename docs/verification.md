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

## Tenant interface and preference stepper

- Backend: 55 tests pass, including two independent recommendation profiles, published inventory filters, account-scoped saves, participant-only chat and property-detail match scores. Build/typecheck/lint/format checks pass.
- Mobile: 48 tests pass, including Android/iOS sheet interaction tests, preference draft restoration, skip pending state and guarded auth history. Typecheck/lint/format/contracts checks pass. iOS/Android/web bundles export.
- Real HTTP: mobile ApiClient against the existing compiled backend, isolated Mongo replica set and SMTP capture passes signup/OTP/session exchange, preference persistence and edits, v3 Both profiles, browse/detail/save, chat send/read, refresh restoration and logout. Synthetic listings are created only in the isolated fixture, not production.
- Android Expo Go: observed signup, code verification, Continue into personalization; state and apartment dropdowns open and select; Terms renders over signup and closes; saving preferences opens tenant Home with five tabs; Search loads the fixture listing; saving from Search adds it to the Saved tab with the selected heart. Restarting Expo Go retains an authenticated screen even when launched with a signup deep link. Logging out returns to Sign in and clears the test session. Temporary services and emulator port forwarding were stopped afterward.
- iOS runtime cannot be checked on this machine (simctl unavailable). Its native tab animation and sheet gestures require device confirmation. External storage upload success is not verified by the isolated fixture. No deployment or production database mutation was performed.
