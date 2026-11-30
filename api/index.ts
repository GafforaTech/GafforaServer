import type { Request, Response } from 'express';

// Import inside the request boundary: invalid runtime configuration must not
// crash the module before we can return a controlled response.
let modules:
  | Promise<{
      app: typeof import('../src/app.js').app;
      initializeInfrastructure: typeof import('../src/bootstrap.js').initializeInfrastructure;
    }>
  | undefined;
function loadApplication() {
  modules ??= Promise.all([import('../src/app.js'), import('../src/bootstrap.js')])
    .then(([{ app }, { initializeInfrastructure }]) => ({ app, initializeInfrastructure }))
    .catch((error: unknown) => {
      modules = undefined;
      throw error;
    });
  return modules;
}

/** Reuses warm-instance infrastructure; never starts an HTTP listener or worker. */
export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const { app, initializeInfrastructure } = await loadApplication();
    await initializeInfrastructure();
    app(req, res);
  } catch (error) {
    // Env validation reports field names only; never log provider errors/connection strings.
    const configuration =
      error instanceof Error && error.message.startsWith('Invalid environment:');
    console.error(
      configuration
        ? error.message
        : 'Vercel application initialization failed; check database, Redis and storage configuration.',
    );
    if (res.headersSent) return;
    res.status(503).json({
      success: false,
      message: 'Service temporarily unavailable',
      code: 'SERVICE_UNAVAILABLE',
      errors: [],
    });
  }
}
