import type { Response } from 'express';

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

const clients = new Map<string, SseClient>();
let clientSeq = 0;

// Single shared heartbeat timer instead of one setInterval per connected client
const sharedHeartbeat = setInterval(() => {
  if (clients.size === 0) return;
  for (const [id, client] of clients.entries()) {
    try {
      client.res.write(`: ping\n\n`);
    } catch {
      clients.delete(id);
    }
  }
}, 25_000);
sharedHeartbeat.unref?.();

export function registerSseClient(
  res: Response,
  opts: { tenantId: string | null; isSuperadmin: boolean },
): string {
  const id = `sse_${++clientSeq}_${Date.now()}`;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  clients.set(id, { id, tenantId: opts.tenantId, isSuperadmin: opts.isSuperadmin, res });
  res.write(`event: connected\ndata: ${JSON.stringify({ id, online: clients.size })}\n\n`);

  res.on('close', () => {
    clients.delete(id);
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
    const matchesTenant =
      !full.tenantId ||
      client.isSuperadmin ||
      client.tenantId === null ||
      client.tenantId === full.tenantId;
    if (!matchesTenant) continue;
    try {
      client.res.write(frame);
    } catch {
      clients.delete(id);
    }
  }
}

export function getOnlineClientCount(): number {
  return clients.size;
}
