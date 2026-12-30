import type { Application, NextFunction, Request, RequestHandler, Response } from 'express';

const WRAPPED = Symbol('fastlineAsyncWrapped');

interface LayerLike {
  name?: string;
  handle?: unknown;
  route?: { stack?: LayerLike[] };
  stack?: LayerLike[];
}

function wrapHandler(fn: RequestHandler): RequestHandler {
  if ((fn as unknown as Record<symbol, boolean>)[WRAPPED]) return fn;
  if (fn.length === 4) return fn; // keep error-handling middleware untouched

  const wrapped: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = fn(req, res, next) as unknown;
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(next);
      }
    } catch (err) {
      next(err);
    }
  };
  (wrapped as unknown as Record<symbol, boolean>)[WRAPPED] = true;
  return wrapped;
}

function wrapStack(stack: LayerLike[] | undefined): void {
  if (!Array.isArray(stack)) return;
  for (const layer of stack) {
    if (layer.route?.stack) {
      wrapStack(layer.route.stack);
    } else if (layer.name === 'router' && layer.handle && typeof layer.handle === 'function') {
      const subStack = (layer.handle as { stack?: LayerLike[] }).stack;
      wrapStack(subStack);
    } else if (typeof layer.handle === 'function') {
      layer.handle = wrapHandler(layer.handle as RequestHandler);
    }
  }
}

/**
 * Ensures rejected promises from async Express 4 route handlers are forwarded
 * to the global error handler instead of hanging the HTTP request until timeout.
 */
export function wrapAppAsyncHandlers(app: Application): void {
  const router = (app as unknown as { _router?: { stack?: LayerLike[] } })._router;
  wrapStack(router?.stack);
}
