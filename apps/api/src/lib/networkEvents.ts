import type { Request, Response } from 'express';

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

const tenantStreams = new Map<string, Set<Response>>();
const tenantEvents = new Map<string, NetworkLiveEvent[]>();
const MAX_EVENTS = 50;

function scopeKey(tenantId: string | null | undefined): string {
  return tenantId || '__global__';
}

export function getRecentNetworkEvents(tenantId: string | null | undefined): NetworkLiveEvent[] {
  return tenantEvents.get(scopeKey(tenantId)) || [];
}

export function subscribeNetworkStream(
  tenantId: string | null | undefined,
  req: Request,
  res: Response,
): void {
  const key = scopeKey(tenantId);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let set = tenantStreams.get(key);
  if (!set) {
    set = new Set();
    tenantStreams.set(key, set);
  }
  set.add(res);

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
    const cur = tenantStreams.get(key);
    if (cur) {
      cur.delete(res);
      if (cur.size === 0) tenantStreams.delete(key);
    }
  };
  req.on('close', cleanup);
  req.on('aborted', cleanup);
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
      try {
        res.write(chunk);
      } catch {
        clients.delete(res);
      }
    }
  }
  return full;
}
