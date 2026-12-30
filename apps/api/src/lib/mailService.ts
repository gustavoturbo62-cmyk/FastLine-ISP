import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import type { MailAccount, Prisma } from '@prisma/client';
import type { MailRecipient } from '@fastline/shared';
import { decryptSecret } from './crypto.js';
import { prisma } from './prisma.js';
import { logger } from './logger.js';

export function generateThreadKey(): string {
  return `thr_${crypto.randomBytes(10).toString('hex')}`;
}

export function generateMessageIdHeader(fromEmail: string): string {
  const domain = fromEmail.split('@')[1] || 'fastline.local';
  return `<${crypto.randomUUID()}@${domain}>`;
}

export function buildSnippet(text: string, maxLen = 180): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br />');
}

export function normalizeRecipients(raw: Prisma.JsonValue | unknown): MailRecipient[] {
  if (!Array.isArray(raw)) return [];
  const list: MailRecipient[] = [];
  for (const item of raw) {
    if (item && typeof item === 'object' && 'email' in item) {
      const rec = item as Record<string, unknown>;
      if (typeof rec.email === 'string' && rec.email.trim()) {
        list.push({
          email: rec.email.trim(),
          name: typeof rec.name === 'string' ? rec.name : null,
          userId: typeof rec.userId === 'string' ? rec.userId : null,
        });
      }
    }
  }
  return list;
}

export async function testSmtpConfig(cfg: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
}): Promise<{ ok: boolean; error?: string }> {
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.password,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar al servidor SMTP.',
    };
  } finally {
    transporter.close();
  }
}

export async function testImapConfig(cfg: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
}): Promise<{ ok: boolean; error?: string }> {
  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.password,
    },
    logger: false,
  });
  try {
    await client.connect();
    await client.logout();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar al servidor IMAP.',
    };
  }
}

export async function sendViaExternalSmtp(
  account: MailAccount,
  payload: {
    fromName?: string | null;
    to: MailRecipient[];
    cc: MailRecipient[];
    bcc: MailRecipient[];
    subject: string;
    bodyText: string;
    bodyHtml?: string | null;
    inReplyTo?: string | null;
    messageIdHeader: string;
    attachments: Array<{
      fileName: string;
      mimeType: string;
      dataUrl: string;
    }>;
  },
): Promise<{ messageId: string }> {
  const smtpPassword = decryptSecret(account.smtpPasswordEnc);
  const transporter = nodemailer.createTransport({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpSecure,
    auth: {
      user: account.smtpUser,
      pass: smtpPassword,
    },
    connectionTimeout: 15_000,
    socketTimeout: 25_000,
  });

  const formatAddress = (r: MailRecipient) =>
    r.name ? `"${r.name.replace(/"/g, '\\"')}" <${r.email}>` : r.email;

  const fromHeader = payload.fromName
    ? `"${payload.fromName.replace(/"/g, '\\"')}" <${account.emailAddress}>`
    : account.emailAddress;

  const mailAttachments = payload.attachments.map((att) => {
    const base64Match = att.dataUrl.match(/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!base64Match) {
      throw new Error(`Formato de adjunto inválido para "${att.fileName}". Solo se permiten adjuntos base64.`);
    }
    const buf = Buffer.from(base64Match[1], 'base64');
    if (buf.length > 10 * 1024 * 1024) {
      throw new Error(`El adjunto "${att.fileName}" excede el límite permitido de 10 MB.`);
    }
    return {
      filename: att.fileName,
      contentType: att.mimeType,
      content: buf,
    };
  });

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: payload.to.map(formatAddress),
      cc: payload.cc.length > 0 ? payload.cc.map(formatAddress) : undefined,
      bcc: payload.bcc.length > 0 ? payload.bcc.map(formatAddress) : undefined,
      subject: payload.subject,
      text: payload.bodyText,
      html: payload.bodyHtml || plainTextToHtml(payload.bodyText),
      messageId: payload.messageIdHeader,
      inReplyTo: payload.inReplyTo || undefined,
      references: payload.inReplyTo || undefined,
      attachments: mailAttachments.length > 0 ? mailAttachments : undefined,
    });
    return { messageId: info.messageId || payload.messageIdHeader };
  } finally {
    transporter.close();
  }
}

export async function syncExternalImapAccount(
  account: MailAccount,
  tenantId: string | null,
  ownerUserId: string,
  limit = 40,
): Promise<{ imported: number; totalChecked: number }> {
  if (!account.imapEnabled || !account.imapHost || !account.imapUser || !account.imapPasswordEnc) {
    throw new Error('IMAP no está habilitado o configurado en esta cuenta.');
  }

  await prisma.mailAccount.update({
    where: { id: account.id },
    data: { lastSyncStatus: 'SYNCING', lastSyncError: null },
  });

  const imapPassword = decryptSecret(account.imapPasswordEnc);
  const client = new ImapFlow({
    host: account.imapHost,
    port: account.imapPort ?? 993,
    secure: account.imapSecure ?? true,
    auth: {
      user: account.imapUser,
      pass: imapPassword,
    },
    logger: false,
  });

  let imported = 0;
  let totalChecked = 0;

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const status = client.mailbox;
      const exists = status && typeof status === 'object' && 'exists' in status ? status.exists : 0;
      if (!exists) {
        await prisma.mailAccount.update({
          where: { id: account.id },
          data: {
            lastSyncedAt: new Date(),
            lastSyncStatus: 'OK',
            lastSyncError: null,
          },
        });
        return { imported: 0, totalChecked: 0 };
      }

      const startSeq = Math.max(1, exists - limit + 1);
      const range = `${startSeq}:*`;

      for await (const msg of client.fetch(range, {
        uid: true,
        source: true,
        flags: true,
        internalDate: true,
      })) {
        totalChecked += 1;
        const externalUid = String(msg.uid);
        const existing = await prisma.mailMessage.findFirst({
          where: {
            accountId: account.id,
            externalUid,
          },
          select: { id: true },
        });
        if (existing) continue;

        if (!msg.source) continue;
        const parsed = await simpleParser(msg.source);

        const fromAddr = parsed.from?.value?.[0];
        const fromEmail = fromAddr?.address || 'desconocido@external.local';
        const fromName = fromAddr?.name || fromEmail;

        const mapAddrList = (field: typeof parsed.to): MailRecipient[] => {
          if (!field) return [];
          const arr = Array.isArray(field) ? field : [field];
          return arr.flatMap((g) =>
            g.value
              .filter((v) => Boolean(v.address))
              .map((v) => ({
                email: v.address!,
                name: v.name || null,
              })),
          );
        };

        const toRecipients = mapAddrList(parsed.to);
        const ccRecipients = mapAddrList(parsed.cc);
        const subject = parsed.subject?.trim() || '(Sin asunto)';
        const bodyText = (parsed.text || '').trim();
        const bodyHtml = typeof parsed.html === 'string' ? parsed.html : null;
        const snippet = buildSnippet(bodyText || subject);
        const messageIdHeader = parsed.messageId || null;
        const inReplyTo = typeof parsed.inReplyTo === 'string' ? parsed.inReplyTo : null;

        let threadKey = generateThreadKey();
        if (inReplyTo) {
          const parent = await prisma.mailMessage.findFirst({
            where: {
              tenantId,
              ownerUserId,
              messageIdHeader: inReplyTo,
            },
            select: { threadKey: true },
          });
          if (parent) threadKey = parent.threadKey;
        }

        const isRead = msg.flags ? msg.flags.has('\\Seen') : false;
        const isStarred = msg.flags ? msg.flags.has('\\Flagged') : false;
        const receivedAt =
          parsed.date instanceof Date
            ? parsed.date
            : msg.internalDate instanceof Date
              ? msg.internalDate
              : new Date();

        const created = await prisma.mailMessage.create({
          data: {
            tenantId,
            ownerUserId,
            accountId: account.id,
            source: 'EXTERNAL',
            externalUid,
            messageIdHeader,
            inReplyTo,
            threadKey,
            folder: 'INBOX',
            fromName,
            fromEmail,
            toRecipients: toRecipients as unknown as Prisma.InputJsonValue,
            ccRecipients: ccRecipients as unknown as Prisma.InputJsonValue,
            bccRecipients: [] as Prisma.InputJsonValue,
            subject,
            snippet,
            bodyText,
            bodyHtml,
            isRead,
            isStarred,
            isDraft: false,
            receivedAt,
          },
          select: { id: true },
        });

        // Save lightweight attachments metadata (cap at 5 MB per attachment inline dataUrl)
        if (parsed.attachments && parsed.attachments.length > 0) {
          const attachmentRows = parsed.attachments
            .filter((a) => a.size <= 5 * 1024 * 1024)
            .slice(0, 10)
            .map((a) => ({
              messageId: created.id,
              fileName: a.filename || 'adjunto',
              mimeType: a.contentType || 'application/octet-stream',
              sizeBytes: a.size || 0,
              storageUrl: `data:${a.contentType || 'application/octet-stream'};base64,${a.content.toString('base64')}`,
            }));
          if (attachmentRows.length > 0) {
            await prisma.mailAttachment.createMany({ data: attachmentRows });
          }
        }

        imported += 1;
      }
    } finally {
      lock.release();
    }

    await client.logout();
    await prisma.mailAccount.update({
      where: { id: account.id },
      data: {
        lastSyncedAt: new Date(),
        lastSyncStatus: 'OK',
        lastSyncError: null,
      },
    });
    return { imported, totalChecked };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error sincronizando IMAP.';
    logger.warn({ err, accountId: account.id }, 'IMAP sync failed');
    await prisma.mailAccount.update({
      where: { id: account.id },
      data: {
        lastSyncStatus: 'ERROR',
        lastSyncError: message.slice(0, 500),
      },
    });
    throw new Error(message);
  }
}
