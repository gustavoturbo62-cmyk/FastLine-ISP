import type { Request, Response } from 'express';

const tenantStreams = new Map<string, Set<Response>>();

function scopeKey(tenantId: string | null | undefined): string {
  return tenantId || '__global__';
}

export function subscribeBackpackStream(
  tenantId: string | null | undefined,
  req: Request,
  res: Response,
): void {
  const key = scopeKey(tenantId);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let clients = tenantStreams.get(key);
  if (!clients) {
    clients = new Set();
    tenantStreams.set(key, clients);
  }
  clients.add(res);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, at: Date.now() })}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  const cleanup = () => {
    clearInterval(keepAlive);
    const set = tenantStreams.get(key);
    if (set) {
      set.delete(res);
      if (set.size === 0) tenantStreams.delete(key);
    }
  };

  req.on('close', cleanup);
  req.on('aborted', cleanup);
}

export function emitBackpackUpdate(
  tenantId: string | null | undefined,
  payload: { action: string; userId?: string; productId?: string; at?: number },
): void {
  const key = scopeKey(tenantId);
  const clients = tenantStreams.get(key);
  if (!clients || clients.size === 0) return;

  const data = JSON.stringify({ ...payload, at: payload.at ?? Date.now() });
  const message = `event: backpack-updated\ndata: ${data}\n\n`;

  for (const res of clients) {
    try {
      res.write(message);
    } catch {
      clients.delete(res);
    }
  }
}
