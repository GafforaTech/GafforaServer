import type { Request, Response } from 'express';
import { app } from '../src/app.js';
import { initializeInfrastructure } from '../src/bootstrap.js';

/** Reuses warm-instance infrastructure; never starts an HTTP listener or worker. */
export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    await initializeInfrastructure();
  } catch {
    res.status(503).json({
      success: false,
      message: 'Service temporarily unavailable',
      code: 'SERVICE_UNAVAILABLE',
      errors: [],
    });
    return;
  }
  app(req, res);
}
