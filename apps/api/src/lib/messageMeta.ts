import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

let ensuredColumn = false;
let hasMetadataColumn: boolean | null = null;

/**
 * Ensures Message.metadata JSONB column exists in PostgreSQL when permitted.
 * If the DB user lacks DDL privileges (common on cPanel), gracefully marks
 * `hasMetadataColumn = false` so metadata is stored inside the existing
 * `Message.reactions.__meta` JSONB key without any schema changes.
 */
export async function ensureMessageMetadataColumn(): Promise<boolean> {
  if (hasMetadataColumn !== null) return hasMetadataColumn;
  if (!ensuredColumn) {
    ensuredColumn = true;
    try {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "metadata" JSONB;',
      );
      hasMetadataColumn = true;
      return true;
    } catch {
      // Check if column already exists even though ALTER failed
      try {
        await prisma.$queryRawUnsafe('SELECT "metadata" FROM "Message" LIMIT 1');
        hasMetadataColumn = true;
        return true;
      } catch {
        hasMetadataColumn = false;
        return false;
      }
    }
  }
  return false;
}

export function extractMetaFromReactions(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = (raw as Record<string, unknown>).__meta;
  if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
    return candidate as Record<string, unknown>;
  }
  return null;
}

/**
 * Persists Message metadata via `"Message"."metadata"` if available, OR
 * transparently inside `"Message"."reactions"."__meta"` (which already exists
 * in every PostgreSQL database and is ignored by emoji reaction normalizers).
 */
export async function saveMessageMetadata(
  messageId: string,
  metadata: unknown,
): Promise<void> {
  if (!messageId || !metadata || typeof metadata !== 'object') return;
  const canUseColumn = await ensureMessageMetadataColumn();

  if (canUseColumn) {
    try {
      await prisma.$executeRawUnsafe(
        'UPDATE "Message" SET "metadata" = $1::jsonb WHERE "id" = $2',
        JSON.stringify(metadata),
        messageId,
      );
      return;
    } catch (err) {
      console.warn('[messageMeta] metadata column write failed, falling back to reactions.__meta:', err);
      hasMetadataColumn = false;
    }
  }

  // Universal fallback: store under reserved "__meta" key inside existing reactions JSONB
  try {
    const existing = await prisma.message.findUnique({
      where: { id: messageId },
      select: { reactions: true },
    });
    const base =
      existing?.reactions && typeof existing.reactions === 'object' && !Array.isArray(existing.reactions)
        ? { ...(existing.reactions as Record<string, unknown>) }
        : {};
    base.__meta = metadata;
    await prisma.message.update({
      where: { id: messageId },
      data: { reactions: base as unknown as Prisma.InputJsonValue },
    });
  } catch (err) {
    console.error('[messageMeta] Failed to save metadata fallback for message', messageId, err);
  }
}

/**
 * Hydrates `metadata` onto a list of messages from `"Message"."metadata"`
 * and/or `"Message"."reactions"."__meta"` so GET endpoints ALWAYS return
 * interactive buttons, lists, CTAs, replies and locations on any host.
 */
export async function attachMessageMetadata<
  T extends { id: string; reactions?: unknown; metadata?: unknown },
>(messages: T[]): Promise<Array<T & { metadata: Record<string, unknown> | null }>> {
  if (messages.length === 0) return [];
  const canUseColumn = await ensureMessageMetadataColumn();
  const metaMap = new Map<string, Record<string, unknown> | null>();

  if (canUseColumn) {
    try {
      const ids = messages.map((m) => m.id);
      const rows = await prisma.$queryRawUnsafe<
        Array<{ id: string; metadata: Record<string, unknown> | null }>
      >(
        'SELECT "id", "metadata" FROM "Message" WHERE "id" = ANY($1::text[])',
        ids,
      );
      for (const row of rows) {
        if (row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)) {
          metaMap.set(row.id, row.metadata);
        }
      }
    } catch {
      hasMetadataColumn = false;
    }
  }

  return messages.map((m) => {
    const colMeta = metaMap.get(m.id);
    const directMeta =
      m.metadata && typeof m.metadata === 'object' && !Array.isArray(m.metadata)
        ? (m.metadata as Record<string, unknown>)
        : null;
    const reactionMeta = extractMetaFromReactions(m.reactions);
    return {
      ...m,
      metadata: colMeta ?? directMeta ?? reactionMeta ?? null,
    };
  });
}
