import { prisma } from '../lib/prisma.js';

export async function recordAudit(input: {
  userId?: string | null;
  tenantId?: string | null;
  action: string;
  entity: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        tenantId: input.tenantId ?? null,
        action: input.action,
        entity: input.entity,
        metadata: input.metadata ? (input.metadata as object) : undefined,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch {
    // Non-blocking audit logging
  }
}
