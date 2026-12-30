import type { Response } from 'express';
import { env } from '../config/env.js';

export interface RealtimeEvent {
  type:
    | 'message.created'
    | 'message.updated'
    | 'message.deleted'
    | 'conversation.created'
    | 'conversation.updated'
    | 'conversation.deleted';
  tenantId: string | null;
  payload: unknown;
  at: string;
}

interface SseClient {
  id: string;
  tenantId: string | null;
  isSuperadmin: boolean;
  res: Response;
}

const MAX_STREAMS_PER_TENANT = 60;
const MAX_STREAMS_GLOBAL = 300;

const clients = new Map<string, SseClient>();
const tenantCounts = new Map<string, number>();
let clientSeq = 0;

function scopeKey(tenantId: string | null): string {
  return tenantId || '__global__';
}

function removeClient(id: string): void {
  const client = clients.get(id);
  if (!client) return;
  clients.delete(id);
  const key = scopeKey(client.tenantId);
  const next = (tenantCounts.get(key) ?? 1) - 1;
  if (next <= 0) tenantCounts.delete(key);
  else tenantCounts.set(key, next);
}

// Single shared heartbeat timer instead of one setInterval per connected client
const sharedHeartbeat = setInterval(() => {
  if (clients.size === 0) return;
  for (const [id, client] of clients.entries()) {
    if (client.res.writableEnded || client.res.destroyed) {
      removeClient(id);
      continue;
    }
    try {
      client.res.write(`: ping\n\n`);
    } catch {
      removeClient(id);
    }
  }
}, 25_000);
sharedHeartbeat.unref?.();

export function registerSseClient(
  res: Response,
  opts: { tenantId: string | null; isSuperadmin: boolean },
): string | null {
  if (env.HOSTING_MODE === 'cpanel') {
    res.status(204).end();
    return null;
  }
  const key = scopeKey(opts.tenantId);
  if (
    clients.size >= MAX_STREAMS_GLOBAL ||
    (tenantCounts.get(key) ?? 0) >= MAX_STREAMS_PER_TENANT
  ) {
    res.status(429).json({
      ok: false,
      error: {
        code: 'TOO_MANY_STREAMS',
        message: 'Demasiadas conexiones de mensajes abiertas. Cierra pestañas inactivas.',
      },
    });
    return null;
  }

  const id = `sse_${++clientSeq}_${Date.now()}`;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  clients.set(id, { id, tenantId: opts.tenantId, isSuperadmin: opts.isSuperadmin, res });
  tenantCounts.set(key, (tenantCounts.get(key) ?? 0) + 1);
  res.write(`event: connected\ndata: ${JSON.stringify({ id, online: clients.size })}\n\n`);

  res.on('close', () => {
    removeClient(id);
  });

  return id;
}

export function broadcastRealtimeEvent(event: Omit<RealtimeEvent, 'at'>) {
  const full: RealtimeEvent = {
    ...event,
    at: new Date().toISOString(),
  };
  const frame = `event: ${full.type}\ndata: ${JSON.stringify(full)}\n\n`;

  for (const [id, client] of clients.entries()) {
    if (client.res.writableEnded || client.res.destroyed) {
      removeClient(id);
      continue;
    }
    const matchesTenant =
      !full.tenantId ||
      client.isSuperadmin ||
      client.tenantId === null ||
      client.tenantId === full.tenantId;
    if (!matchesTenant) continue;
    try {
      client.res.write(frame);
    } catch {
      removeClient(id);
    }
  }
}

export function getOnlineClientCount(): number {
  return clients.size;
}
