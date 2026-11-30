# Architecture decisions

## Runtime and module boundaries

Use Node.js 24 LTS, Express, strict TypeScript and native ESM. Feature modules own their routes, controllers, validation, business services and persistence. Controllers translate HTTP inputs and outputs; repositories isolate database operations. Shared middleware owns authentication, authorization, validation and errors. No product-specific business entities are invented.

`app.ts` constructs Express without listening. `bootstrap.ts` initializes shared infrastructure. `server.ts` owns the traditional HTTP lifecycle. `api/index.ts` reuses initialization in warm Vercel invocations without starting workers or listeners. Configuration is parsed once through Zod; no feature reads environment variables directly.

## Authentication and persistence

MongoDB is the source of truth for users, refresh sessions, one-time tokens, upload ownership and email jobs. Replica-set MongoDB is required for transactions. Access and refresh JWTs have independent keys and explicit issuer, audience and token type checks. Persisted sessions enable rotation, reuse detection and revocation. Passwords use bcrypt; passwords are subject to its byte-length limit. Reset and verification tokens are cryptographically random and stored as hashes.

Production disables automatic index creation. Run the explicit additive index command before admitting traffic. Index removals or changes need a reviewed migration; startup must not destructively synchronize indexes.

## External infrastructure

Storage uses a common interface. Automatic selection prefers complete Cloudinary credentials, then complete S3 credentials. An explicitly selected provider must be configured. Selection does not change during uploads. Ownership records enforce access independently of provider identifiers. Private objects use short-lived signed links.

Nodemailer is the only SMTP transport. Transactional messages enter a MongoDB outbox; sensitive payloads are encrypted at rest. A separate worker leases jobs and retries failures. SMTP acceptance is not mailbox delivery. At-least-once processing can produce a duplicate message after a crash between SMTP acceptance and persistence; providers do not offer a universal exactly-once SMTP contract.

Redis provides shared rate-limit state. In-memory limits are suitable only for development or a single process. The API targets native mobile clients without browser CORS middleware. Protected endpoints validate bearer tokens and server-side permissions. Optional cookie refresh is restricted to the backend’s own origin.

## Deployment and real-time extensions

The REST API supports Vercel previews and production, or a conventional container. Workers run on a persistent container/VM service against the same environment's database. Vercel invocations never launch a detached mail loop. Vercel Git integration deploys production from `main`. GitHub Actions is not required. The Vercel build compiles TypeScript and validates production configuration; runtime initialization is caught by the serverless handler.

No WebSocket server is included: there is no specified real-time domain event or client contract. The durable outbox and service boundaries are the extension points for domain-event publishing. If real-time updates are later required, publish durable events to a managed real-time provider from a worker; alternatively run Socket.IO on a persistent service with a Redis adapter, authenticated rooms, reconnect recovery and a durable event history. Vercel REST functions are not a persistent WebSocket host.

## Operational boundaries

Health liveness reports process responsiveness; readiness reports required connection state. It is not an end-to-end credential verification of SMTP or storage. External requests have bounded timeouts, but an HTTP timeout cannot roll back an external side effect already accepted by a provider. Clients must avoid blind retries of non-idempotent operations. Monitor outbox backlog, failed jobs, MongoDB pool pressure and external provider errors before production traffic.
