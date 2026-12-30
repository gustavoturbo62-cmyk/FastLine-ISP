import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireStaffAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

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

backupsRouter.post(
  '/backups/export',
  requireStaffAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const isSuper = req.auth!.roleSlug === 'superadmin';
    const [tenant, company, appearance, roles, services, categories, products] = await Promise.all([
      tenantId ? prisma.tenant.findUnique({ where: { id: tenantId } }) : Promise.resolve(null),
      isSuper ? prisma.companySettings.findUnique({ where: { id: 'default' } }) : Promise.resolve(null),
      isSuper ? prisma.systemAppearance.findUnique({ where: { id: 'default' } }) : Promise.resolve(null),
      isSuper
        ? prisma.role.findMany({ select: { slug: true, name: true, description: true, permissions: true, isSystem: true } })
        : Promise.resolve([]),
      prisma.service.findMany({ where: tenantScope(tenantId) }),
      prisma.inventoryCategory.findMany({ where: tenantScope(tenantId) }),
      prisma.inventoryProduct.findMany({ where: tenantScope(tenantId) }),
    ]);

    const payload = {
      meta: {
        system: 'FASTLINE',
        exportedAt: new Date().toISOString(),
        tenantSlug: tenant?.slug || 'default',
      },
      tenant: tenant
        ? {
            name: tenant.name,
            slug: tenant.slug,
            brandingOverride: tenant.brandingOverride,
          }
        : null,
      company,
      appearance,
      roles,
      servicesCount: services.length,
      inventoryCategories: categories.map((c) => ({
        name: c.name,
        description: c.description,
        color: c.color,
      })),
      inventoryProductsCount: products.length,
    };

    const json = JSON.stringify(payload, null, 2);
    const filename = `backup-${tenant?.slug || 'fastline'}-${new Date().toISOString().slice(0, 10)}.json`;

    await prisma.backupLog.create({
      data: {
        tenantId,
        filename,
        type: 'EXPORT',
        sizeBytes: Buffer.byteLength(json, 'utf8'),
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
