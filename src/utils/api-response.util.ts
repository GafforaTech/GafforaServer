import type { Response } from 'express';
export function success(
  res: Response,
  data: unknown,
  message = 'Operation completed successfully',
  status = 200,
  meta: unknown = null,
) {
  return res.status(status).json({ success: true, message, data, meta });
}
