import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
export function validate(
  schema: ZodType,
  source: 'body' | 'query' | 'params' = 'body',
): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    if (source === 'body') req.body = parsed.data;
    else res.locals[source] = parsed.data;
    next();
  };
}
