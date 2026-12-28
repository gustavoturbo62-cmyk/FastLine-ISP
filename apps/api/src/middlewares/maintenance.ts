import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { sendError } from '../lib/response.js';

export const MAINTENANCE_FLAG_PATH = path.resolve(process.cwd(), 'tmp', 'maintenance.flag');

export function maintenanceMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!fs.existsSync(MAINTENANCE_FLAG_PATH)) {
    return next();
  }
  const url = req.originalUrl || req.url;
  if (
    url.startsWith('/admin/api/health') ||
    url.startsWith('/admin/api/v1/system/updates/status') ||
    url.startsWith('/admin/api/v1/updates/status')
  ) {
    return next();
  }
  return sendError(
    res,
    503,
    'MAINTENANCE_MODE',
    'El sistema está aplicando una actualización segura. Intenta nuevamente en unos segundos.',
  );
}
