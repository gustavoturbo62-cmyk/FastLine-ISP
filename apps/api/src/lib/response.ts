import type { Response } from 'express';
import type { ApiMeta } from '@fastline/shared';

export function sendOk<T>(res: Response, data: T, meta?: ApiMeta, status = 200): Response {
  return res.status(status).json(meta ? { ok: true, data, meta } : { ok: true, data });
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  return res.status(status).json({
    ok: false,
    error: details !== undefined ? { code, message, details } : { code, message },
  });
}
