import { Router } from 'express';
import type { Prisma, MailFolder } from '@prisma/client';
import {
  bulkMailActionSchema,
  createMailLabelSchema,
  mailAccountSchema,
  mailPreferenceSchema,
  saveDraftSchema,
  sendMailSchema,
  updateMailLabelSchema,
  updateMailMessageSchema,
  type MailAccountItem,
  type MailContactSuggestion,
  type MailFolderCounts,
  type MailMessageDetail,
  type MailMessageSummary,
  type MailRecipient,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { encryptSecret, decryptSecret } from '../lib/crypto.js';
import {
  buildSnippet,
  generateMessageIdHeader,
  generateThreadKey,
  normalizeRecipients,
  plainTextToHtml,
  sendViaExternalSmtp,
  syncExternalImapAccount,
  testImapConfig,
  testSmtpConfig,
} from '../lib/mailService.js';
import { requireStaffAuth } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

export const mailRouter = Router();

mailRouter.use('/mail', requireStaffAuth);

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function getScope(req: Express.Request) {
  const userId = req.auth!.sub;
  const tenantId = req.auth!.tenantId ?? null;
  return { userId, tenantId };
}

function serializeAccount(acc: {
  id: string;
  label: string;
  emailAddress: string;
  senderName: string | null;
  provider: MailAccountItem['provider'];
  isDefault: boolean;
  isEnabled: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPasswordEnc: string;
  imapEnabled: boolean;
  imapHost: string | null;
  imapPort: number | null;
  imapSecure: boolean | null;
  imapUser: string | null;
  imapPasswordEnc: string | null;
  lastSyncedAt: Date | null;
  lastSyncStatus: MailAccountItem['lastSyncStatus'];
  lastSyncError: string | null;
  lastTestedAt: Date | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  signatureHtml: string | null;
  createdAt: Date;
  updatedAt: Date;
}): MailAccountItem {
  return {
    id: acc.id,
    label: acc.label,
    emailAddress: acc.emailAddress,
    senderName: acc.senderName,
    provider: acc.provider,
    isDefault: acc.isDefault,
    isEnabled: acc.isEnabled,
    smtpHost: acc.smtpHost,
    smtpPort: acc.smtpPort,
    smtpSecure: acc.smtpSecure,
    smtpUser: acc.smtpUser,
    hasSmtpPassword: Boolean(acc.smtpPasswordEnc),
    imapEnabled: acc.imapEnabled,
    imapHost: acc.imapHost,
    imapPort: acc.imapPort,
    imapSecure: acc.imapSecure,
    imapUser: acc.imapUser,
    hasImapPassword: Boolean(acc.imapPasswordEnc),
    lastSyncedAt: acc.lastSyncedAt ? acc.lastSyncedAt.toISOString() : null,
    lastSyncStatus: acc.lastSyncStatus,
    lastSyncError: acc.lastSyncError,
    lastTestedAt: acc.lastTestedAt ? acc.lastTestedAt.toISOString() : null,
    lastTestOk: acc.lastTestOk,
    lastTestError: acc.lastTestError,
    signatureHtml: acc.signatureHtml,
    createdAt: acc.createdAt.toISOString(),
    updatedAt: acc.updatedAt.toISOString(),
  };
}

const SUMMARY_INCLUDE = {
  labels: {
    include: {
      label: {
        select: { id: true, name: true, color: true },
      },
    },
  },
  _count: {
    select: { attachments: true },
  },
} satisfies Prisma.MailMessageInclude;

function serializeSummary(
  msg: Prisma.MailMessageGetPayload<{ include: typeof SUMMARY_INCLUDE }>,
): MailMessageSummary {
  return {
    id: msg.id,
    accountId: msg.accountId,
    source: msg.source === 'EXTERNAL' ? 'EXTERNAL' : 'INTERNAL',
    threadKey: msg.threadKey,
    folder: msg.folder,
    fromName: msg.fromName,
    fromEmail: msg.fromEmail,
    toRecipients: normalizeRecipients(msg.toRecipients),
    ccRecipients: normalizeRecipients(msg.ccRecipients),
    subject: msg.subject,
    snippet: msg.snippet,
    isRead: msg.isRead,
    isStarred: msg.isStarred,
    isDraft: msg.isDraft,
    hasAttachments: msg._count.attachments > 0,
    sentAt: msg.sentAt ? msg.sentAt.toISOString() : null,
    receivedAt: msg.receivedAt.toISOString(),
    labels: msg.labels.map((l) => l.label),
  };
}

// ============================================================================
// FOLDER COUNTS
// ============================================================================

mailRouter.get('/mail/counts', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const baseWhere: Prisma.MailMessageWhereInput = { ownerUserId: userId, tenantId };

  const [inbox, unreadInbox, sent, drafts, starred, archive, trash] = await Promise.all([
    prisma.mailMessage.count({ where: { ...baseWhere, folder: 'INBOX' } }),
    prisma.mailMessage.count({ where: { ...baseWhere, folder: 'INBOX', isRead: false } }),
    prisma.mailMessage.count({ where: { ...baseWhere, folder: 'SENT' } }),
    prisma.mailMessage.count({ where: { ...baseWhere, folder: 'DRAFTS' } }),
    prisma.mailMessage.count({
      where: { ...baseWhere, isStarred: true, folder: { not: 'TRASH' } },
    }),
    prisma.mailMessage.count({ where: { ...baseWhere, folder: 'ARCHIVE' } }),
    prisma.mailMessage.count({ where: { ...baseWhere, folder: 'TRASH' } }),
  ]);

  const counts: MailFolderCounts = {
    INBOX: inbox,
    unreadInbox,
    SENT: sent,
    DRAFTS: drafts,
    STARRED: starred,
    ARCHIVE: archive,
    TRASH: trash,
  };
  return sendOk(res, counts);
});

// ============================================================================
// CONTACT SUGGESTIONS (strictly scoped to active tenant)
// ============================================================================

mailRouter.get('/mail/contacts', async (req, res) => {
  const { tenantId } = getScope(req);
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const userWhere: Prisma.UserWhereInput = {
    isActive: true,
    ...(tenantId
      ? {
          memberships: {
            some: { tenantId },
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const customerWhere: Prisma.CustomerWhereInput = {
    email: { not: null },
    ...(tenantId ? { tenantId } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [users, customers] = await Promise.all([
    prisma.user.findMany({
      where: userWhere,
      take: 15,
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        avatarUrl: true,
        role: { select: { name: true } },
      },
    }),
    prisma.customer.findMany({
      where: customerWhere,
      take: 15,
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        code: true,
      },
    }),
  ]);

  const items: MailContactSuggestion[] = [
    ...users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      avatarUrl: u.avatarUrl,
      kind: 'USER' as const,
      subtitle: u.role.name,
    })),
    ...customers
      .filter((c): c is typeof c & { email: string } => Boolean(c.email))
      .map((c) => ({
        id: c.id,
        fullName: c.fullName,
        email: c.email,
        avatarUrl: null,
        kind: 'CUSTOMER' as const,
        subtitle: c.code ? `Cliente · ${c.code}` : 'Cliente',
      })),
  ];

  return sendOk(res, items);
});

// ============================================================================
// LIST MESSAGES
// ============================================================================

mailRouter.get('/mail/messages', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const rawFolder = typeof req.query.folder === 'string' ? req.query.folder.toUpperCase() : 'INBOX';
  const folder = ['INBOX', 'SENT', 'DRAFTS', 'STARRED', 'ARCHIVE', 'TRASH'].includes(rawFolder)
    ? (rawFolder as MailFolder)
    : 'INBOX';
  const labelId = typeof req.query.labelId === 'string' ? req.query.labelId.trim() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const unreadOnly = req.query.unreadOnly === 'true';
  const source = typeof req.query.source === 'string' ? req.query.source.toUpperCase() : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 30));

  const where: Prisma.MailMessageWhereInput = {
    ownerUserId: userId,
    tenantId,
  };

  if (labelId) {
    where.labels = { some: { labelId } };
    where.folder = { not: 'TRASH' };
  } else if (folder === 'STARRED') {
    where.isStarred = true;
    where.folder = { not: 'TRASH' };
  } else {
    where.folder = folder;
  }

  if (unreadOnly) where.isRead = false;
  if (source === 'INTERNAL' || source === 'EXTERNAL') where.source = source;

  if (q) {
    where.OR = [
      { subject: { contains: q, mode: 'insensitive' } },
      { bodyText: { contains: q, mode: 'insensitive' } },
      { fromEmail: { contains: q, mode: 'insensitive' } },
      { fromName: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.mailMessage.count({ where }),
    prisma.mailMessage.findMany({
      where,
      include: SUMMARY_INCLUDE,
      orderBy: { receivedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return sendOk(res, {
    items: rows.map(serializeSummary),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

// ============================================================================
// GET SINGLE MESSAGE + THREAD
// ============================================================================

mailRouter.get('/mail/messages/:id', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);

  const msg = await prisma.mailMessage.findFirst({
    where: { id, ownerUserId: userId, tenantId },
    include: {
      attachments: true,
      labels: {
        include: {
          label: { select: { id: true, name: true, color: true } },
        },
      },
    },
  });

  if (!msg) {
    return sendError(res, 404, 'NOT_FOUND', 'Correo no encontrado.');
  }

  const threadRows = await prisma.mailMessage.findMany({
    where: {
      ownerUserId: userId,
      tenantId,
      threadKey: msg.threadKey,
      folder: { not: 'TRASH' },
    },
    include: {
      attachments: true,
      labels: {
        include: {
          label: { select: { id: true, name: true, color: true } },
        },
      },
    },
    orderBy: { receivedAt: 'asc' },
  });

  const toDetail = (m: typeof msg): MailMessageDetail => ({
    id: m.id,
    accountId: m.accountId,
    source: m.source === 'EXTERNAL' ? 'EXTERNAL' : 'INTERNAL',
    threadKey: m.threadKey,
    folder: m.folder,
    previousFolder: m.previousFolder,
    fromName: m.fromName,
    fromEmail: m.fromEmail,
    toRecipients: normalizeRecipients(m.toRecipients),
    ccRecipients: normalizeRecipients(m.ccRecipients),
    bccRecipients: normalizeRecipients(m.bccRecipients),
    subject: m.subject,
    snippet: m.snippet,
    bodyHtml: m.bodyHtml,
    bodyText: m.bodyText,
    isRead: m.isRead,
    isStarred: m.isStarred,
    isDraft: m.isDraft,
    hasAttachments: m.attachments.length > 0,
    messageIdHeader: m.messageIdHeader,
    inReplyTo: m.inReplyTo,
    sentAt: m.sentAt ? m.sentAt.toISOString() : null,
    receivedAt: m.receivedAt.toISOString(),
    labels: m.labels.map((l) => l.label),
    attachments: m.attachments.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      storageUrl: a.storageUrl,
    })),
  });

  return sendOk(res, {
    message: toDetail(msg),
    thread: threadRows.map(toDetail),
  });
});

// ============================================================================
// SEND EMAIL (Internal multi-tenant OR External SMTP)
// ============================================================================

mailRouter.post('/mail/messages/send', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const parsed = sendMailSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Datos de envío inválidos.',
    );
  }

  const sender = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, email: true },
  });
  if (!sender) {
    return sendError(res, 404, 'USER_NOT_FOUND', 'Usuario remitente no encontrado.');
  }

  const pref = await prisma.mailPreference.findFirst({
    where: { userId, tenantId },
  });

  const data = parsed.data;
  const threadKey = data.threadKey || generateThreadKey();
  const now = new Date();
  const subject = data.subject.trim() || '(Sin asunto)';
  const bodyText = data.bodyText;
  const bodyHtml = data.bodyHtml || plainTextToHtml(bodyText);
  const snippet = buildSnippet(bodyText || subject);

  // External SMTP account selected?
  if (data.accountId) {
    const account = await prisma.mailAccount.findFirst({
      where: {
        id: data.accountId,
        userId,
        tenantId,
        isEnabled: true,
      },
    });
    if (!account) {
      return sendError(res, 404, 'ACCOUNT_NOT_FOUND', 'Cuenta de correo externa no encontrada.');
    }

    const fromName = account.senderName || pref?.displayName || sender.fullName;
    const messageIdHeader = generateMessageIdHeader(account.emailAddress);

    try {
      await sendViaExternalSmtp(account, {
        fromName,
        to: data.to,
        cc: data.cc,
        bcc: data.bcc,
        subject,
        bodyText,
        bodyHtml,
        inReplyTo: data.inReplyTo,
        messageIdHeader,
        attachments: data.attachments,
      });
    } catch (err) {
      return sendError(
        res,
        502,
        'SMTP_SEND_FAILED',
        err instanceof Error ? `Error SMTP: ${err.message}` : 'No se pudo enviar por SMTP.',
      );
    }

    const sentMsg = await prisma.mailMessage.create({
      data: {
        tenantId,
        ownerUserId: userId,
        accountId: account.id,
        source: 'EXTERNAL',
        messageIdHeader,
        inReplyTo: data.inReplyTo || null,
        threadKey,
        folder: 'SENT',
        fromName,
        fromEmail: account.emailAddress,
        toRecipients: data.to as unknown as Prisma.InputJsonValue,
        ccRecipients: data.cc as unknown as Prisma.InputJsonValue,
        bccRecipients: data.bcc as unknown as Prisma.InputJsonValue,
        subject,
        snippet,
        bodyText,
        bodyHtml,
        isRead: true,
        isDraft: false,
        sentAt: now,
        receivedAt: now,
        attachments: {
          create: data.attachments.map((att) => ({
            fileName: att.fileName,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
            storageUrl: att.dataUrl,
          })),
        },
      },
      include: SUMMARY_INCLUDE,
    });

    if (data.draftId) {
      await prisma.mailMessage.deleteMany({
        where: { id: data.draftId, ownerUserId: userId, tenantId, isDraft: true },
      });
    }

    return sendOk(res, serializeSummary(sentMsg), undefined, 201);
  }

  // INTERNAL multi-tenant mailbox delivery
  const fromName = pref?.displayName || sender.fullName;
  const fromEmail = sender.email;
  const messageIdHeader = generateMessageIdHeader(fromEmail);

  const sentMsg = await prisma.mailMessage.create({
    data: {
      tenantId,
      ownerUserId: userId,
      source: 'INTERNAL',
      messageIdHeader,
      inReplyTo: data.inReplyTo || null,
      threadKey,
      folder: 'SENT',
      fromName,
      fromEmail,
      toRecipients: data.to as unknown as Prisma.InputJsonValue,
      ccRecipients: data.cc as unknown as Prisma.InputJsonValue,
      bccRecipients: data.bcc as unknown as Prisma.InputJsonValue,
      subject,
      snippet,
      bodyText,
      bodyHtml,
      isRead: true,
      isDraft: false,
      sentAt: now,
      receivedAt: now,
      attachments: {
        create: data.attachments.map((att) => ({
          fileName: att.fileName,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
          storageUrl: att.dataUrl,
        })),
      },
    },
    include: SUMMARY_INCLUDE,
  });

  // Deliver independent INBOX copy to each matching user within the SAME tenant
  const allRecipients: MailRecipient[] = [...data.to, ...data.cc, ...data.bcc];
  const uniqueEmails = Array.from(new Set(allRecipients.map((r) => r.email.toLowerCase())));

  const targetUsers = await prisma.user.findMany({
    where: {
      email: { in: uniqueEmails, mode: 'insensitive' },
      isActive: true,
      ...(tenantId
        ? {
            memberships: {
              some: { tenantId },
            },
          }
        : {}),
    },
    select: { id: true, email: true },
  });

  let deliveredInternal = 0;
  for (const recipientUser of targetUsers) {
    // Avoid duplicating into sender's own INBOX unless they explicitly emailed themselves
    if (recipientUser.id === userId && uniqueEmails.length > 1) continue;

    await prisma.mailMessage.create({
      data: {
        tenantId,
        ownerUserId: recipientUser.id,
        source: 'INTERNAL',
        messageIdHeader,
        inReplyTo: data.inReplyTo || null,
        threadKey,
        folder: 'INBOX',
        fromName,
        fromEmail,
        toRecipients: data.to as unknown as Prisma.InputJsonValue,
        ccRecipients: data.cc as unknown as Prisma.InputJsonValue,
        // Never leak BCC to recipients
        bccRecipients: [] as Prisma.InputJsonValue,
        subject,
        snippet,
        bodyText,
        bodyHtml,
        isRead: false,
        isDraft: false,
        sentAt: now,
        receivedAt: now,
        attachments: {
          create: data.attachments.map((att) => ({
            fileName: att.fileName,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
            storageUrl: att.dataUrl,
          })),
        },
      },
    });
    deliveredInternal += 1;
  }

  if (data.draftId) {
    await prisma.mailMessage.deleteMany({
      where: { id: data.draftId, ownerUserId: userId, tenantId, isDraft: true },
    });
  }

  return sendOk(res, { ...serializeSummary(sentMsg), deliveredInternal }, undefined, 201);
});

// ============================================================================
// SAVE / UPDATE DRAFT
// ============================================================================

mailRouter.post('/mail/messages/draft', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const parsed = saveDraftSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Borrador inválido.');
  }

  const sender = await prisma.user.findUnique({
    where: { id: userId },
    select: { fullName: true, email: true },
  });
  if (!sender) return sendError(res, 404, 'USER_NOT_FOUND', 'Usuario no encontrado.');

  const data = parsed.data;
  const snippet = buildSnippet(data.bodyText || data.subject || '');

  if (data.draftId) {
    const existing = await prisma.mailMessage.findFirst({
      where: { id: data.draftId, ownerUserId: userId, tenantId, isDraft: true },
      select: { id: true },
    });
    if (existing) {
      const updated = await prisma.mailMessage.update({
        where: { id: existing.id },
        data: {
          accountId: data.accountId || null,
          toRecipients: data.to as unknown as Prisma.InputJsonValue,
          ccRecipients: data.cc as unknown as Prisma.InputJsonValue,
          bccRecipients: data.bcc as unknown as Prisma.InputJsonValue,
          subject: data.subject || '(Sin asunto)',
          snippet,
          bodyText: data.bodyText,
          bodyHtml: data.bodyHtml || null,
          receivedAt: new Date(),
        },
        include: SUMMARY_INCLUDE,
      });
      return sendOk(res, serializeSummary(updated));
    }
  }

  const draft = await prisma.mailMessage.create({
    data: {
      tenantId,
      ownerUserId: userId,
      accountId: data.accountId || null,
      source: data.accountId ? 'EXTERNAL' : 'INTERNAL',
      threadKey: data.threadKey || generateThreadKey(),
      inReplyTo: data.inReplyTo || null,
      folder: 'DRAFTS',
      fromName: sender.fullName,
      fromEmail: sender.email,
      toRecipients: data.to as unknown as Prisma.InputJsonValue,
      ccRecipients: data.cc as unknown as Prisma.InputJsonValue,
      bccRecipients: data.bcc as unknown as Prisma.InputJsonValue,
      subject: data.subject || '(Sin asunto)',
      snippet,
      bodyText: data.bodyText,
      bodyHtml: data.bodyHtml || null,
      isRead: true,
      isDraft: true,
      receivedAt: new Date(),
    },
    include: SUMMARY_INCLUDE,
  });

  return sendOk(res, serializeSummary(draft), undefined, 201);
});

// ============================================================================
// UPDATE MESSAGE (read, star, move folder, assign labels)
// ============================================================================

mailRouter.patch('/mail/messages/:id', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const parsed = updateMailMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de actualización inválidos.');
  }

  const existing = await prisma.mailMessage.findFirst({
    where: { id, ownerUserId: userId, tenantId },
    select: { id: true, folder: true, previousFolder: true },
  });
  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Correo no encontrado.');
  }

  const patch = parsed.data;
  const updateData: Prisma.MailMessageUpdateInput = {};

  if (typeof patch.isRead === 'boolean') updateData.isRead = patch.isRead;
  if (typeof patch.isStarred === 'boolean') updateData.isStarred = patch.isStarred;
  if (patch.folder && patch.folder !== existing.folder) {
    updateData.previousFolder = existing.folder;
    updateData.folder = patch.folder;
  }

  await prisma.$transaction(async (tx) => {
    if (Object.keys(updateData).length > 0) {
      await tx.mailMessage.update({ where: { id: existing.id }, data: updateData });
    }
    if (patch.labelIds !== undefined) {
      // Only allow labels owned by this user + tenant
      const validLabels = await tx.mailLabel.findMany({
        where: { id: { in: patch.labelIds }, userId, tenantId },
        select: { id: true },
      });
      await tx.mailMessageLabel.deleteMany({ where: { messageId: existing.id } });
      if (validLabels.length > 0) {
        await tx.mailMessageLabel.createMany({
          data: validLabels.map((l) => ({ messageId: existing.id, labelId: l.id })),
        });
      }
    }
  });

  const updated = await prisma.mailMessage.findUniqueOrThrow({
    where: { id: existing.id },
    include: SUMMARY_INCLUDE,
  });

  return sendOk(res, serializeSummary(updated));
});

// ============================================================================
// DELETE MESSAGE (soft to Trash or permanent)
// ============================================================================

mailRouter.delete('/mail/messages/:id', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const permanent = req.query.permanent === 'true';

  const existing = await prisma.mailMessage.findFirst({
    where: { id, ownerUserId: userId, tenantId },
    select: { id: true, folder: true },
  });
  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Correo no encontrado.');
  }

  if (permanent || existing.folder === 'TRASH') {
    await prisma.mailMessage.delete({ where: { id: existing.id } });
    return sendOk(res, { deleted: true, permanent: true });
  }

  await prisma.mailMessage.update({
    where: { id: existing.id },
    data: { previousFolder: existing.folder, folder: 'TRASH' },
  });
  return sendOk(res, { deleted: true, permanent: false });
});

// ============================================================================
// BULK ACTIONS
// ============================================================================

mailRouter.post('/mail/messages/bulk', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const parsed = bulkMailActionSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Acción masiva inválida.');
  }

  const { ids, action } = parsed.data;
  const where: Prisma.MailMessageWhereInput = {
    id: { in: ids },
    ownerUserId: userId,
    tenantId,
  };

  if (action === 'read') {
    await prisma.mailMessage.updateMany({ where, data: { isRead: true } });
  } else if (action === 'unread') {
    await prisma.mailMessage.updateMany({ where, data: { isRead: false } });
  } else if (action === 'star') {
    await prisma.mailMessage.updateMany({ where, data: { isStarred: true } });
  } else if (action === 'unstar') {
    await prisma.mailMessage.updateMany({ where, data: { isStarred: false } });
  } else if (action === 'archive') {
    await prisma.mailMessage.updateMany({ where, data: { folder: 'ARCHIVE' } });
  } else if (action === 'trash') {
    await prisma.mailMessage.updateMany({ where, data: { folder: 'TRASH' } });
  } else if (action === 'restore') {
    await prisma.mailMessage.updateMany({ where, data: { folder: 'INBOX' } });
  } else if (action === 'deleteForever') {
    await prisma.mailMessage.deleteMany({ where });
  }

  return sendOk(res, { ok: true, action, count: ids.length });
});

// ============================================================================
// LABELS (per user + per tenant)
// ============================================================================

mailRouter.get('/mail/labels', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const labels = await prisma.mailLabel.findMany({
    where: { userId, tenantId },
    orderBy: { name: 'asc' },
    include: {
      _count: {
        select: { messages: true },
      },
    },
  });

  return sendOk(
    res,
    labels.map((l) => ({
      id: l.id,
      name: l.name,
      color: l.color,
      messageCount: l._count.messages,
    })),
  );
});

mailRouter.post('/mail/labels', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const parsed = createMailLabelSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Etiqueta inválida.',
    );
  }

  const existing = await prisma.mailLabel.findFirst({
    where: { userId, tenantId, name: { equals: parsed.data.name, mode: 'insensitive' } },
  });
  if (existing) {
    return sendError(res, 409, 'DUPLICATE', 'Ya tienes una etiqueta con ese nombre.');
  }

  const label = await prisma.mailLabel.create({
    data: {
      userId,
      tenantId,
      name: parsed.data.name,
      color: parsed.data.color,
    },
  });

  return sendOk(res, { id: label.id, name: label.name, color: label.color, messageCount: 0 }, undefined, 201);
});

mailRouter.patch('/mail/labels/:id', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const parsed = updateMailLabelSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de etiqueta inválidos.');
  }

  const existing = await prisma.mailLabel.findFirst({ where: { id, userId, tenantId } });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Etiqueta no encontrada.');

  const updated = await prisma.mailLabel.update({
    where: { id: existing.id },
    data: {
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.color ? { color: parsed.data.color } : {}),
    },
  });

  return sendOk(res, { id: updated.id, name: updated.name, color: updated.color });
});

mailRouter.delete('/mail/labels/:id', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const existing = await prisma.mailLabel.findFirst({ where: { id, userId, tenantId } });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Etiqueta no encontrada.');

  await prisma.mailLabel.delete({ where: { id: existing.id } });
  return sendOk(res, { deleted: true });
});

// ============================================================================
// EXTERNAL SMTP/IMAP ACCOUNTS (per user + per tenant, encrypted secrets)
// ============================================================================

mailRouter.get('/mail/accounts', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const accounts = await prisma.mailAccount.findMany({
    where: { userId, tenantId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  return sendOk(res, accounts.map(serializeAccount));
});

mailRouter.post('/mail/accounts', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const parsed = mailAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Configuración de cuenta inválida.',
    );
  }
  const data = parsed.data;
  if (!data.smtpPassword || !data.smtpPassword.trim()) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'La contraseña SMTP es obligatoria.');
  }

  const existing = await prisma.mailAccount.findFirst({
    where: { userId, tenantId, emailAddress: { equals: data.emailAddress, mode: 'insensitive' } },
  });
  if (existing) {
    return sendError(res, 409, 'DUPLICATE', 'Ya tienes configurada una cuenta con ese correo.');
  }

  if (data.isDefault) {
    await prisma.mailAccount.updateMany({
      where: { userId, tenantId },
      data: { isDefault: false },
    });
  }

  const created = await prisma.mailAccount.create({
    data: {
      userId,
      tenantId,
      label: data.label,
      emailAddress: data.emailAddress.toLowerCase(),
      senderName: data.senderName || null,
      provider: data.provider,
      isDefault: data.isDefault,
      isEnabled: data.isEnabled,
      smtpHost: data.smtpHost,
      smtpPort: data.smtpPort,
      smtpSecure: data.smtpSecure,
      smtpUser: data.smtpUser,
      smtpPasswordEnc: encryptSecret(data.smtpPassword.trim()),
      imapEnabled: data.imapEnabled,
      imapHost: data.imapHost || null,
      imapPort: data.imapPort ?? 993,
      imapSecure: data.imapSecure ?? true,
      imapUser: data.imapUser || null,
      imapPasswordEnc:
        data.imapPassword && data.imapPassword.trim()
          ? encryptSecret(data.imapPassword.trim())
          : data.imapEnabled
            ? encryptSecret(data.smtpPassword.trim())
            : null,
      signatureHtml: data.signatureHtml || null,
    },
  });

  return sendOk(res, serializeAccount(created), undefined, 201);
});

mailRouter.patch('/mail/accounts/:id', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const parsed = mailAccountSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Datos inválidos.',
    );
  }

  const existing = await prisma.mailAccount.findFirst({ where: { id, userId, tenantId } });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Cuenta no encontrada.');

  const data = parsed.data;
  if (data.isDefault) {
    await prisma.mailAccount.updateMany({
      where: { userId, tenantId, id: { not: existing.id } },
      data: { isDefault: false },
    });
  }

  const updated = await prisma.mailAccount.update({
    where: { id: existing.id },
    data: {
      ...(data.label !== undefined ? { label: data.label } : {}),
      ...(data.emailAddress !== undefined ? { emailAddress: data.emailAddress.toLowerCase() } : {}),
      ...(data.senderName !== undefined ? { senderName: data.senderName || null } : {}),
      ...(data.provider !== undefined ? { provider: data.provider } : {}),
      ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
      ...(data.isEnabled !== undefined ? { isEnabled: data.isEnabled } : {}),
      ...(data.smtpHost !== undefined ? { smtpHost: data.smtpHost } : {}),
      ...(data.smtpPort !== undefined ? { smtpPort: data.smtpPort } : {}),
      ...(data.smtpSecure !== undefined ? { smtpSecure: data.smtpSecure } : {}),
      ...(data.smtpUser !== undefined ? { smtpUser: data.smtpUser } : {}),
      ...(data.smtpPassword && data.smtpPassword.trim()
        ? { smtpPasswordEnc: encryptSecret(data.smtpPassword.trim()) }
        : {}),
      ...(data.imapEnabled !== undefined ? { imapEnabled: data.imapEnabled } : {}),
      ...(data.imapHost !== undefined ? { imapHost: data.imapHost || null } : {}),
      ...(data.imapPort !== undefined ? { imapPort: data.imapPort ?? 993 } : {}),
      ...(data.imapSecure !== undefined ? { imapSecure: data.imapSecure ?? true } : {}),
      ...(data.imapUser !== undefined ? { imapUser: data.imapUser || null } : {}),
      ...(data.imapPassword && data.imapPassword.trim()
        ? { imapPasswordEnc: encryptSecret(data.imapPassword.trim()) }
        : {}),
      ...(data.signatureHtml !== undefined ? { signatureHtml: data.signatureHtml || null } : {}),
    },
  });

  return sendOk(res, serializeAccount(updated));
});

mailRouter.delete('/mail/accounts/:id', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const existing = await prisma.mailAccount.findFirst({ where: { id, userId, tenantId } });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Cuenta no encontrada.');

  await prisma.mailAccount.delete({ where: { id: existing.id } });
  return sendOk(res, { deleted: true });
});

mailRouter.post('/mail/accounts/:id/test', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const account = await prisma.mailAccount.findFirst({ where: { id, userId, tenantId } });
  if (!account) return sendError(res, 404, 'NOT_FOUND', 'Cuenta no encontrada.');

  const smtpResult = await testSmtpConfig({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpSecure,
    user: account.smtpUser,
    password: decryptSecret(account.smtpPasswordEnc),
  });

  let imapResult: { ok: boolean; error?: string } | null = null;
  if (account.imapEnabled && account.imapHost && account.imapUser && account.imapPasswordEnc) {
    imapResult = await testImapConfig({
      host: account.imapHost,
      port: account.imapPort ?? 993,
      secure: account.imapSecure ?? true,
      user: account.imapUser,
      password: decryptSecret(account.imapPasswordEnc),
    });
  }

  const allOk = smtpResult.ok && (imapResult ? imapResult.ok : true);
  const errorMsg = [
    !smtpResult.ok ? `SMTP: ${smtpResult.error}` : null,
    imapResult && !imapResult.ok ? `IMAP: ${imapResult.error}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  await prisma.mailAccount.update({
    where: { id: account.id },
    data: {
      lastTestedAt: new Date(),
      lastTestOk: allOk,
      lastTestError: errorMsg || null,
    },
  });

  return sendOk(res, { ok: allOk, smtp: smtpResult, imap: imapResult });
});

mailRouter.post('/mail/accounts/:id/sync', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const id = paramId(req.params.id);
  const account = await prisma.mailAccount.findFirst({
    where: { id, userId, tenantId, isEnabled: true },
  });
  if (!account) return sendError(res, 404, 'NOT_FOUND', 'Cuenta no encontrada.');

  try {
    const result = await syncExternalImapAccount(account, tenantId, userId, 40);
    return sendOk(res, result);
  } catch (err) {
    return sendError(
      res,
      502,
      'IMAP_SYNC_FAILED',
      err instanceof Error ? err.message : 'Error sincronizando correo IMAP.',
    );
  }
});

// ============================================================================
// PREFERENCES (internal signature & display defaults per user + per tenant)
// ============================================================================

mailRouter.get('/mail/preferences', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const pref = await prisma.mailPreference.findFirst({ where: { userId, tenantId } });
  return sendOk(res, {
    displayName: pref?.displayName ?? null,
    internalSignature: pref?.internalSignature ?? null,
    autoMarkRead: pref?.autoMarkRead ?? true,
  });
});

mailRouter.put('/mail/preferences', async (req, res) => {
  const { userId, tenantId } = getScope(req);
  const parsed = mailPreferenceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Preferencias inválidas.');
  }

  const existing = await prisma.mailPreference.findFirst({ where: { userId, tenantId } });
  const saved = existing
    ? await prisma.mailPreference.update({
        where: { id: existing.id },
        data: {
          displayName: parsed.data.displayName || null,
          internalSignature: parsed.data.internalSignature || null,
          autoMarkRead: parsed.data.autoMarkRead,
        },
      })
    : await prisma.mailPreference.create({
        data: {
          userId,
          tenantId,
          displayName: parsed.data.displayName || null,
          internalSignature: parsed.data.internalSignature || null,
          autoMarkRead: parsed.data.autoMarkRead,
        },
      });

  return sendOk(res, {
    displayName: saved.displayName,
    internalSignature: saved.internalSignature,
    autoMarkRead: saved.autoMarkRead,
  });
});
