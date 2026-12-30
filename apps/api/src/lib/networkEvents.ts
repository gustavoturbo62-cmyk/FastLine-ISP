import type { Request, Response } from 'express';
import { env } from '../config/env.js';

export interface NetworkLiveEvent {
  id: string;
  tenantId: string | null;
  source: 'smartolt' | 'mikrotik';
  type: string;
  title: string;
  details: string;
  severity: 'info' | 'warning' | 'danger' | 'success';
  payload?: Record<string, any>;
  at: string;
}

const MAX_STREAMS_PER_TENANT = 50;
const MAX_STREAMS_GLOBAL = 250;
const MAX_EVENTS = 50;

const tenantStreams = new Map<string, Set<Response>>();
const tenantEvents = new Map<string, NetworkLiveEvent[]>();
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

export function getRecentNetworkEvents(tenantId: string | null | undefined): NetworkLiveEvent[] {
  return tenantEvents.get(scopeKey(tenantId)) || [];
}

export function subscribeNetworkStream(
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
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let set = existing;
  if (!set) {
    set = new Set();
    tenantStreams.set(key, set);
  }
  set.add(res);
  totalStreams += 1;

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, at: Date.now() })}\n\n`);

  const cleanup = () => {
    removeClient(key, res);
  };
  res.on('close', cleanup);
  req.on('aborted', cleanup);
  return true;
}

export function emitNetworkEvent(event: Omit<NetworkLiveEvent, 'id' | 'at'>): NetworkLiveEvent {
  const key = scopeKey(event.tenantId);
  const full: NetworkLiveEvent = {
    ...event,
    id: `ne_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
  };

  const list = tenantEvents.get(key) || [];
  list.unshift(full);
  if (list.length > MAX_EVENTS) list.length = MAX_EVENTS;
  tenantEvents.set(key, list);

  const clients = tenantStreams.get(key);
  if (clients && clients.size > 0) {
    const chunk = `event: network-event\ndata: ${JSON.stringify(full)}\n\n`;
    for (const res of clients) {
      if (res.writableEnded || res.destroyed) {
        removeClient(key, res);
        continue;
      }
      try {
        res.write(chunk);
      } catch {
        removeClient(key, res);
      }
    }
  }
  return full;
}

export function getNetworkStreamCount(): number {
  return totalStreams;
}
