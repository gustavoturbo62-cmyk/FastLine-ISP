import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/3gpp': '3gp',
  'video/x-matroska': 'mkv',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/zip': 'zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'default';
}

export function saveMediaDataUrl(params: {
  dataUrl: string;
  tenantId: string | null;
  mimeHint?: string | null;
  nameHint?: string | null;
}): { url: string; mime: string; size: number } | null {
  const { dataUrl, tenantId, mimeHint } = params;
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    return null;
  }

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;

  const meta = dataUrl.slice(5, commaIdx);
  const rawPayload = dataUrl.slice(commaIdx + 1);
  const isBase64 = meta.includes(';base64');
  const detectedMime = meta.split(';')[0]?.trim().toLowerCase() || mimeHint || 'application/octet-stream';

  const buffer = isBase64
    ? Buffer.from(rawPayload, 'base64')
    : Buffer.from(decodeURIComponent(rawPayload), 'utf-8');

  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) return null;

  const allowedExt = MIME_TO_EXT[detectedMime];
  const ext = sanitizeSegment(allowedExt || 'bin');
  const safeTenant = sanitizeSegment(tenantId || 'global');
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const dir = path.join(UPLOADS_ROOT, safeTenant);

  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, filename);
  fs.writeFileSync(filePath, buffer);

  return {
    url: `/admin/api/v1/public/uploads/${encodeURIComponent(safeTenant)}/${encodeURIComponent(filename)}`,
    mime: allowedExt ? detectedMime : 'application/octet-stream',
    size: buffer.length,
  };
}

export async function saveMediaDataUrlAsync(params: {
  dataUrl: string;
  tenantId: string | null;
  mimeHint?: string | null;
  nameHint?: string | null;
}): Promise<{ url: string; mime: string; size: number } | null> {
  const { dataUrl, tenantId, mimeHint } = params;
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    return null;
  }

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;

  const meta = dataUrl.slice(5, commaIdx);
  const rawPayload = dataUrl.slice(commaIdx + 1);
  const isBase64 = meta.includes(';base64');
  const detectedMime = meta.split(';')[0]?.trim().toLowerCase() || mimeHint || 'application/octet-stream';

  const buffer = isBase64
    ? Buffer.from(rawPayload, 'base64')
    : Buffer.from(decodeURIComponent(rawPayload), 'utf-8');

  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) return null;

  const allowedExt = MIME_TO_EXT[detectedMime];
  const ext = sanitizeSegment(allowedExt || 'bin');
  const safeTenant = sanitizeSegment(tenantId || 'global');
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const dir = path.join(UPLOADS_ROOT, safeTenant);

  await fs.promises.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, filename);
  await fs.promises.writeFile(filePath, buffer);

  return {
    url: `/admin/api/v1/public/uploads/${encodeURIComponent(safeTenant)}/${encodeURIComponent(filename)}`,
    mime: allowedExt ? detectedMime : 'application/octet-stream',
    size: buffer.length,
  };
}

export function resolveUploadPath(tenantSegment: string, filename: string): string | null {
  const safeTenant = path.basename(tenantSegment);
  const safeFile = path.basename(filename);
  const full = path.resolve(UPLOADS_ROOT, safeTenant, safeFile);
  if (!full.startsWith(UPLOADS_ROOT)) return null;
  return full;
}
