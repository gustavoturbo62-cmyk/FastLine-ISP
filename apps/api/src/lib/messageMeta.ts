import { prisma } from './prisma.js';

let ensuredColumn = false;

/**
 * Ensures Message.metadata JSONB column exists in PostgreSQL without requiring
 * a manual prisma db push or prisma generate on cPanel/Passenger deployments.
 */
export async function ensureMessageMetadataColumn(): Promise<void> {
  if (ensuredColumn) return;
  try {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "metadata" JSONB;',
    );
    ensuredColumn = true;
  } catch {
    // Non-fatal: DB user may already have column or lack DDL privilege
  }
}

/**
 * Persists Message.metadata via raw parameterized SQL so it works even if
 * production's generated Prisma Client hasn't been regenerated yet.
 */
export async function saveMessageMetadata(
  messageId: string,
  metadata: unknown,
): Promise<void> {
  if (!messageId || !metadata) return;
  await ensureMessageMetadataColumn();
  try {
    await prisma.$executeRawUnsafe(
      'UPDATE "Message" SET "metadata" = $1::jsonb WHERE "id" = $2',
      JSON.stringify(metadata),
      messageId,
    );
  } catch (err) {
    console.error('[messageMeta] Failed to save metadata for message', messageId, err);
  }
}

/**
 * Hydrates `metadata` onto a list of messages via raw SQL so GET endpoints
 * always return interactive buttons, lists, CTAs, replies and locations
 * even when cPanel's Prisma Client doesn't select the new column yet.
 */
export async function attachMessageMetadata<T extends { id: string }>(
  messages: T[],
): Promise<Array<T & { metadata: Record<string, unknown> | null }>> {
  if (messages.length === 0) return [];
  await ensureMessageMetadataColumn();
  const ids = messages.map((m) => m.id);
  const metaMap = new Map<string, Record<string, unknown> | null>();
  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ id: string; metadata: Record<string, unknown> | null }>
    >(
      'SELECT "id", "metadata" FROM "Message" WHERE "id" = ANY($1::text[])',
      ids,
    );
    for (const row of rows) {
      metaMap.set(row.id, row.metadata ?? null);
    }
  } catch {
    // Fallback gracefully to null metadata
  }
  return messages.map((m) => ({
    ...m,
    metadata: metaMap.get(m.id) ?? (m as unknown as { metadata?: Record<string, unknown> | null }).metadata ?? null,
  }));
}
