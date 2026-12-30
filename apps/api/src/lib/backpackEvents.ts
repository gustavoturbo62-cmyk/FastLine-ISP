import type { Request, Response } from 'express';
import { env } from '../config/env.js';

const MAX_STREAMS_PER_TENANT = 50;
const MAX_STREAMS_GLOBAL = 250;

const tenantStreams = new Map<string, Set<Response>>();
let totalStreams = 0;

function scopeKey(tenantId: string | null | undefined): string {
  return tenantId || '__global__';
}

function removeClient(key: string, res: Response): void {
  const set = tenantStreams.get(key);
  if (!set || !set.delete(res)) return;
  totalStreams = Math.max(0, totalStreams - 1);
  if (set.size === 0) tenantStreams.delete(key);
}

// Single shared heartbeat timer instead of one setInterval per connected client
const sharedHeartbeat = setInterval(() => {
  if (totalStreams === 0) return;
  for (const [key, set] of tenantStreams.entries()) {
    for (const res of set) {
      if (res.writableEnded || res.destroyed) {
        removeClient(key, res);
        continue;
      }
      try {
        res.write(': ping\n\n');
      } catch {
        removeClient(key, res);
      }
    }
  }
}, 25_000);
sharedHeartbeat.unref?.();

export function subscribeBackpackStream(
  tenantId: string | null | undefined,
  req: Request,
  res: Response,
): boolean {
  if (env.HOSTING_MODE === 'cpanel') {
    res.status(204).end();
    return false;
  }
  const key = scopeKey(tenantId);
  const existing = tenantStreams.get(key);
  if (totalStreams >= MAX_STREAMS_GLOBAL || (existing && existing.size >= MAX_STREAMS_PER_TENANT)) {
    res.status(429).json({
      ok: false,
      error: {
        code: 'TOO_MANY_STREAMS',
        message: 'Demasiadas conexiones en tiempo real abiertas. Cierra pestañas inactivas.',
      },
    });
    return false;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let clients = existing;
  if (!clients) {
    clients = new Set();
    tenantStreams.set(key, clients);
  }
  clients.add(res);
  totalStreams += 1;

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, at: Date.now() })}\n\n`);

  const cleanup = () => {
    removeClient(key, res);
  };

  res.on('close', cleanup);
  req.on('aborted', cleanup);
  return true;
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
    if (res.writableEnded || res.destroyed) {
      removeClient(key, res);
      continue;
    }
    try {
      res.write(message);
    } catch {
      removeClient(key, res);
    }
  }
}

export function getBackpackStreamCount(): number {
  return totalStreams;
}
