import nodemailer from 'nodemailer';
import { prisma } from './prisma.js';
import { decryptSecret } from './crypto.js';
import { logger } from './logger.js';

function tenantScope(tenantId: string | null | undefined) {
  return tenantId ? { tenantId } : {};
}

export async function buildTenantBackupPayload(tenantId: string | null, isSuper = false) {
  const [
    tenant,
    company,
    appearance,
    roles,
    services,
    categories,
    products,
    interfaces,
    subnets,
    bankAccounts,
    suspensionPolicy,
  ] = await Promise.all([
    tenantId ? prisma.tenant.findUnique({ where: { id: tenantId } }) : Promise.resolve(null),
    isSuper ? prisma.companySettings.findUnique({ where: { id: 'default' } }) : Promise.resolve(null),
    isSuper ? prisma.systemAppearance.findUnique({ where: { id: 'default' } }) : Promise.resolve(null),
    isSuper
      ? prisma.role.findMany({
          select: { slug: true, name: true, description: true, permissions: true, isSystem: true },
        })
      : Promise.resolve([]),
    prisma.service.findMany({ where: tenantScope(tenantId) }),
    prisma.inventoryCategory.findMany({ where: tenantScope(tenantId) }),
    prisma.inventoryProduct.findMany({ where: tenantScope(tenantId) }),
    prisma.networkInterface.findMany({
      where: tenantScope(tenantId),
      include: { vlans: true },
    }),
    prisma.networkSubnet.findMany({
      where: tenantScope(tenantId),
      include: {
        hosts: {
          where: { status: { not: 'AVAILABLE' } },
          select: {
            ipAddress: true,
            status: true,
            macAddress: true,
            pppoeUsername: true,
            label: true,
            excludeReason: true,
          },
        },
      },
    }),
    prisma.bankAccount.findMany({ where: tenantScope(tenantId) }),
    tenantId
      ? prisma.networkSuspensionPolicy.findUnique({ where: { tenantId } })
      : prisma.networkSuspensionPolicy.findFirst({ where: { tenantId: null } }),
  ]);

  const payload = {
    meta: {
      system: 'FASTLINE',
      version: '2.0',
      exportedAt: new Date().toISOString(),
      tenantSlug: tenant?.slug || 'default',
    },
    tenant: tenant
      ? { name: tenant.name, slug: tenant.slug, brandingOverride: tenant.brandingOverride }
      : null,
    company,
    appearance,
    roles,
    servicesCount: services.length,
    services,
    inventoryCategories: categories.map((c) => ({
      name: c.name,
      description: c.description,
      color: c.color,
    })),
    inventoryProductsCount: products.length,
    networkInterfaces: interfaces,
    networkSubnets: subnets,
    bankAccounts,
    suspensionPolicy,
  };

  const json = JSON.stringify(payload, null, 2);
  const filename = `backup-${tenant?.slug || 'fastline'}-${new Date().toISOString().slice(0, 10)}.json`;
  return { filename, json, payload, sizeBytes: Buffer.byteLength(json, 'utf8') };
}

export async function sendBackupEmail(params: {
  tenantId: string | null;
  recipientEmail: string;
  subject: string;
  text: string;
  attachment?: { filename: string; content: string };
  mailAccountId?: string | null;
  customSmtpHost?: string | null;
  customSmtpPort?: number | null;
  customSmtpTls?: boolean;
  customSmtpUser?: string | null;
  customSmtpPassEnc?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  let host = params.customSmtpHost?.trim() || '';
  let port = params.customSmtpPort || 587;
  let secure = Boolean(params.customSmtpTls && port === 465);
  let user = params.customSmtpUser?.trim() || '';
  let pass = '';
  let from = user;

  if (params.customSmtpPassEnc) {
    try {
      pass = decryptSecret(params.customSmtpPassEnc);
    } catch {
      pass = '';
    }
  }

  if (params.mailAccountId) {
    const account = await prisma.mailAccount.findFirst({
      where: { id: params.mailAccountId, ...(params.tenantId ? { tenantId: params.tenantId } : {}) },
    });
    if (!account) return { ok: false, error: 'Cuenta de correo seleccionada no encontrada.' };
    host = account.smtpHost;
    port = account.smtpPort;
    secure = account.smtpSecure;
    user = account.smtpUser;
    from = account.emailAddress;
    try {
      pass = decryptSecret(account.smtpPasswordEnc);
    } catch {
      return { ok: false, error: 'No se pudo descifrar la contraseña SMTP de la cuenta.' };
    }
  }

  if (!host || !user || !pass) {
    return { ok: false, error: 'Configura una cuenta de correo o completa host/usuario/clave SMTP.' };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  try {
    await transporter.sendMail({
      from: from || user,
      to: params.recipientEmail,
      subject: params.subject,
      text: params.text,
      attachments: params.attachment
        ? [{ filename: params.attachment.filename, content: params.attachment.content, contentType: 'application/json' }]
        : [],
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Error enviando correo SMTP.' };
  } finally {
    transporter.close();
  }
}

export async function runScheduledBackupForTenant(
  tenantId: string | null,
  createdBy = 'Programador automático',
) {
  const schedule = tenantId
    ? await prisma.backupSchedule.findUnique({ where: { tenantId } })
    : await prisma.backupSchedule.findFirst({ where: { tenantId: null } });

  const { filename, json, sizeBytes } = await buildTenantBackupPayload(tenantId, !tenantId);

  await prisma.backupLog.create({
    data: {
      tenantId,
      filename,
      type: 'AUTO_EXPORT',
      sizeBytes,
      createdBy,
    },
  });

  // Retention cleanup
  const keepCount = Math.max(3, schedule?.retentionCount ?? 14);
  const oldLogs = await prisma.backupLog.findMany({
    where: { ...tenantScope(tenantId), type: { in: ['AUTO_EXPORT', 'EXPORT'] } },
    orderBy: { createdAt: 'desc' },
    skip: keepCount,
    select: { id: true },
  });
  if (oldLogs.length > 0) {
    await prisma.backupLog.deleteMany({
      where: { id: { in: oldLogs.map((l) => l.id) } },
    });
  }

  let statusMsg = `Backup ${filename} generado (${sizeBytes} B)`;
  if (schedule?.sendByEmail && schedule.recipientEmail) {
    const mailRes = await sendBackupEmail({
      tenantId,
      recipientEmail: schedule.recipientEmail,
      subject: `[FASTLINE] Respaldo automático — ${filename}`,
      text: `Se adjunta el respaldo automático de configuración e IPAM generado el ${new Date().toLocaleString('es-PE')}.`,
      attachment: { filename, content: json },
      mailAccountId: schedule.mailAccountId,
      customSmtpHost: schedule.customSmtpHost,
      customSmtpPort: schedule.customSmtpPort,
      customSmtpTls: schedule.customSmtpTls,
      customSmtpUser: schedule.customSmtpUser,
      customSmtpPassEnc: schedule.customSmtpPassEnc,
    });
    statusMsg += mailRes.ok ? ` · Enviado a ${schedule.recipientEmail}` : ` · Error correo: ${mailRes.error}`;
  }

  if (schedule) {
    await prisma.backupSchedule.update({
      where: { id: schedule.id },
      data: { lastRunAt: new Date(), lastStatus: statusMsg },
    });
  }

  return { filename, sizeBytes, status: statusMsg };
}

export async function runBackupSweep(now = new Date()): Promise<number> {
  try {
    const schedules = await prisma.backupSchedule.findMany({ where: { isEnabled: true } });
    let ran = 0;
    for (const s of schedules) {
      if (now.getHours() !== s.runHour) continue;
      if (s.lastRunAt) {
        const diffMs = now.getTime() - s.lastRunAt.getTime();
        const minMs = Math.max(1, s.intervalDays) * 24 * 60 * 60 * 1000 - 30 * 60 * 1000;
        if (diffMs < minMs) continue;
      }
      await runScheduledBackupForTenant(s.tenantId);
      ran++;
    }
    return ran;
  } catch (err) {
    logger.warn({ err }, 'Backup scheduler sweep skipped');
    return 0;
  }
}

let backupInterval: NodeJS.Timeout | null = null;
export function startBackupScheduler() {
  if (backupInterval) return;
  backupInterval = setInterval(() => {
    void runBackupSweep();
  }, 15 * 60 * 1000);
  backupInterval.unref?.();
  logger.info('Backup scheduler initialized (15 min interval)');
}
