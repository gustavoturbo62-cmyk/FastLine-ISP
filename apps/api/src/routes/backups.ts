import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { encryptSecret } from '../lib/crypto.js';
import { requireStaffAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';
import {
  buildTenantBackupPayload,
  runScheduledBackupForTenant,
  sendBackupEmail,
} from '../lib/backupScheduler.js';

export const backupsRouter = Router();

const restoreBackupSchema = z.object({
  filename: z.string().trim().max(180).optional(),
  payload: z.object({
    tenant: z
      .object({
        name: z.string().trim().min(1).max(120).optional(),
        brandingOverride: z.record(z.unknown()).optional(),
      })
      .optional(),
    inventoryCategories: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          description: z.string().max(400).optional(),
          color: z.string().max(24).optional(),
        }),
      )
      .max(200)
      .optional(),
  }),
});

const backupScheduleSchema = z.object({
  isEnabled: z.boolean().default(false),
  intervalDays: z.number().int().min(1).max(30).default(1),
  runHour: z.number().int().min(0).max(23).default(3),
  runMinute: z.number().int().min(0).max(59).default(0),
  retentionCount: z.number().int().min(3).max(90).default(14),
  sendByEmail: z.boolean().default(false),
  recipientEmail: z.string().trim().email().nullable().optional(),
  mailAccountId: z.string().trim().nullable().optional(),
  customSmtpHost: z.string().trim().max(180).nullable().optional(),
  customSmtpPort: z.number().int().min(1).max(65535).nullable().optional(),
  customSmtpTls: z.boolean().default(true),
  customSmtpUser: z.string().trim().max(180).nullable().optional(),
  customSmtpPass: z.string().max(200).nullable().optional(),
});

function tenantScope(tenantId: string | null | undefined) {
  return tenantId ? { tenantId } : {};
}

backupsRouter.get(
  '/backups',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const logs = await prisma.backupLog.findMany({
      where: tenantScope(tenantId),
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return sendOk(res, { logs });
  },
);

backupsRouter.get(
  '/backups/schedule',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const [schedule, mailAccounts] = await Promise.all([
      tenantId
        ? prisma.backupSchedule.findUnique({ where: { tenantId } })
        : prisma.backupSchedule.findFirst({ where: { tenantId: null } }),
      prisma.mailAccount.findMany({
        where: tenantScope(tenantId),
        select: { id: true, emailAddress: true, senderName: true, label: true, smtpHost: true, smtpPort: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return sendOk(res, {
      schedule: schedule
        ? {
            isEnabled: schedule.isEnabled,
            intervalDays: schedule.intervalDays,
            runHour: schedule.runHour,
            runMinute: schedule.runMinute,
            retentionCount: schedule.retentionCount,
            sendByEmail: schedule.sendByEmail,
            recipientEmail: schedule.recipientEmail,
            mailAccountId: schedule.mailAccountId,
            customSmtpHost: schedule.customSmtpHost,
            customSmtpPort: schedule.customSmtpPort,
            customSmtpTls: schedule.customSmtpTls,
            customSmtpUser: schedule.customSmtpUser,
            hasCustomSmtpPass: Boolean(schedule.customSmtpPassEnc),
            lastRunAt: schedule.lastRunAt,
            lastStatus: schedule.lastStatus,
          }
        : {
            isEnabled: false,
            intervalDays: 1,
            runHour: 3,
            runMinute: 0,
            retentionCount: 14,
            sendByEmail: false,
            recipientEmail: null,
            mailAccountId: null,
            customSmtpHost: null,
            customSmtpPort: 587,
            customSmtpTls: true,
            customSmtpUser: null,
            hasCustomSmtpPass: false,
            lastRunAt: null,
            lastStatus: null,
          },
      mailAccounts,
    });
  },
);

backupsRouter.put(
  '/backups/schedule',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const parsed = backupScheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Datos de programación inválidos.',
      );
    }

    const tenantId = req.auth!.tenantId ?? null;
    const d = parsed.data;
    const existing = tenantId
      ? await prisma.backupSchedule.findUnique({ where: { tenantId } })
      : await prisma.backupSchedule.findFirst({ where: { tenantId: null } });

    const passEnc =
      d.customSmtpPass && d.customSmtpPass.trim()
        ? encryptSecret(d.customSmtpPass.trim())
        : existing?.customSmtpPassEnc ?? null;

    const data = {
      isEnabled: d.isEnabled,
      intervalDays: d.intervalDays,
      runHour: d.runHour,
      runMinute: d.runMinute,
      retentionCount: d.retentionCount,
      sendByEmail: d.sendByEmail,
      recipientEmail: d.recipientEmail ?? null,
      mailAccountId: d.mailAccountId || null,
      customSmtpHost: d.customSmtpHost || null,
      customSmtpPort: d.customSmtpPort ?? 587,
      customSmtpTls: d.customSmtpTls,
      customSmtpUser: d.customSmtpUser || null,
      customSmtpPassEnc: passEnc,
    };

    const saved = existing
      ? await prisma.backupSchedule.update({ where: { id: existing.id }, data })
      : await prisma.backupSchedule.create({ data: { tenantId, ...data } });

    return sendOk(res, {
      schedule: {
        ...saved,
        customSmtpPassEnc: undefined,
        hasCustomSmtpPass: Boolean(saved.customSmtpPassEnc),
      },
    });
  },
);

backupsRouter.post(
  '/backups/schedule/test-email',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId ?? null;
    const schedule = tenantId
      ? await prisma.backupSchedule.findUnique({ where: { tenantId } })
      : await prisma.backupSchedule.findFirst({ where: { tenantId: null } });
    const recipient = (typeof req.body?.recipientEmail === 'string' && req.body.recipientEmail.trim()) || schedule?.recipientEmail;
    if (!recipient) {
      return sendError(res, 400, 'MISSING_EMAIL', 'Ingresa un correo destinatario primero.');
    }

    const result = await sendBackupEmail({
      tenantId,
      recipientEmail: recipient,
      subject: '[FASTLINE] Prueba de envío de backups automáticos',
      text: `Este es un correo de prueba de backups automáticos de FASTLINE enviado el ${new Date().toLocaleString('es-PE')}.`,
      mailAccountId: schedule?.mailAccountId,
      customSmtpHost: schedule?.customSmtpHost,
      customSmtpPort: schedule?.customSmtpPort,
      customSmtpTls: schedule?.customSmtpTls,
      customSmtpUser: schedule?.customSmtpUser,
      customSmtpPassEnc: schedule?.customSmtpPassEnc,
    });
    if (!result.ok) {
      return sendError(res, 502, 'SMTP_ERROR', result.error || 'No se pudo enviar el correo de prueba.');
    }
    return sendOk(res, { sent: true, recipient });
  },
);

backupsRouter.post(
  '/backups/schedule/run-now',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const result = await runScheduledBackupForTenant(req.auth!.tenantId ?? null, req.auth!.email);
    return sendOk(res, result);
  },
);

backupsRouter.post(
  '/backups/export',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const isSuper = req.auth!.roleSlug === 'superadmin';
    const { filename, payload, sizeBytes } = await buildTenantBackupPayload(tenantId, isSuper);

    await prisma.backupLog.create({
      data: {
        tenantId,
        filename,
        type: 'EXPORT',
        sizeBytes,
        createdBy: req.auth!.email,
      },
    });

    return sendOk(res, { filename, payload });
  },
);

backupsRouter.post(
  '/backups/restore',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const parsed = restoreBackupSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'INVALID_BACKUP', 'Archivo de backup inválido.');
    }
    const { filename, payload } = parsed.data;

    if (tenantId && payload.tenant?.name) {
      let safeBrandingOverride: Record<string, unknown> | undefined;
      if (payload.tenant.brandingOverride) {
        const { isPrimary: _stripPrimary, ...restOverride } = payload.tenant.brandingOverride;
        safeBrandingOverride = restOverride;
      }
      await prisma.tenant.update({
        where: { id: tenantId },
        data: {
          name: payload.tenant.name,
          ...(safeBrandingOverride ? { brandingOverride: safeBrandingOverride as object } : {}),
        },
      });
    }

    if (Array.isArray(payload.inventoryCategories)) {
      for (const c of payload.inventoryCategories) {
        if (!c?.name) continue;
        const existing = await prisma.inventoryCategory.findFirst({
          where: { ...tenantScope(tenantId), name: String(c.name) },
        });
        if (!existing) {
          await prisma.inventoryCategory.create({
            data: {
              tenantId,
              name: String(c.name),
              description: String(c.description || ''),
              color: String(c.color || '#0070F3'),
            },
          });
        }
      }
    }

    const sizeBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    await prisma.backupLog.create({
      data: {
        tenantId,
        filename: filename || `restore-${new Date().toISOString().slice(0, 10)}.json`,
        type: 'RESTORE',
        sizeBytes,
        createdBy: req.auth!.email,
      },
    });

    return sendOk(res, { restored: true });
  },
);
