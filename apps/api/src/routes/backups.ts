import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

export const backupsRouter = Router();

function tenantScope(tenantId: string | null | undefined) {
  return tenantId ? { tenantId } : {};
}

backupsRouter.get(
  '/backups',
  requireAuth,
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
  requireAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const [tenant, company, appearance, roles, services, categories, products] = await Promise.all([
      tenantId ? prisma.tenant.findUnique({ where: { id: tenantId } }) : Promise.resolve(null),
      prisma.companySettings.findUnique({ where: { id: 'default' } }),
      prisma.systemAppearance.findUnique({ where: { id: 'default' } }),
      prisma.role.findMany({ select: { slug: true, name: true, description: true, permissions: true, isSystem: true } }),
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
  requireAuth,
  requireAnyPermission('backups.manage', 'system.update', 'settings.write'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const { filename, payload } = req.body as { filename?: string; payload?: any };

    if (!payload || typeof payload !== 'object') {
      return sendError(res, 400, 'INVALID_BACKUP', 'Archivo de backup inválido.');
    }

    if (tenantId && payload.tenant?.name) {
      await prisma.tenant.update({
        where: { id: tenantId },
        data: {
          name: String(payload.tenant.name),
          ...(payload.tenant.brandingOverride ? { brandingOverride: payload.tenant.brandingOverride } : {}),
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
