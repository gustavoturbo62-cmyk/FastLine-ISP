import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type AccessTokenPayload } from '../lib/jwt.js';
import { sendError } from '../lib/response.js';

declare global {
  namespace Express {
    interface Request {
      auth?: AccessTokenPayload;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Sesión requerida.');
  }
  const token = header.slice(7);
  try {
    req.auth = verifyAccessToken(token);
    return next();
  } catch {
    return sendError(res, 401, 'TOKEN_EXPIRED', 'El token expiró o es inválido.');
  }
}

export function requireStaffAuth(req: Request, res: Response, next: NextFunction) {
  return requireAuth(req, res, () => {
    if (req.auth?.accountType === 'customer') {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        'Acceso restringido a personal autorizado.',
      );
    }
    return next();
  });
}

export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Sesión requerida.');
    }
    if (
      req.auth.roleSlug === 'superadmin' ||
      req.auth.permissions.includes(permission)
    ) {
      return next();
    }
    return sendError(
      res,
      403,
      'FORBIDDEN',
      `No tienes permiso (${permission}) para realizar esta acción.`,
    );
  };
}

export function requireAnyPermission(...permissions: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Sesión requerida.');
    }
    if (
      req.auth.roleSlug === 'superadmin' ||
      permissions.some((p) => req.auth!.permissions.includes(p))
    ) {
      return next();
    }
    return sendError(
      res,
      403,
      'FORBIDDEN',
      `No tienes permisos suficientes (${permissions.join(' | ')}) para realizar esta acción.`,
    );
  };
}
