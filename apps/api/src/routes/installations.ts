import crypto from 'node:crypto';
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import {
  INSTALLATION_STATUSES,
  createInstallationSchema,
  updateInstallationSchema,
  type InstallationChecklist,
  type InstallationStatus,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { sendOctuviaMessageDetailed } from '../lib/octuvia.js';
import { saveMessageMetadata } from '../lib/messageMeta.js';
import { broadcastRealtimeEvent } from '../lib/realtime.js';
import { saveMediaDataUrl, saveMediaDataUrlAsync } from '../lib/storage.js';
import { requireAuth, requireAnyPermission, requirePermission } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { sendError, sendOk } from '../lib/response.js';

export const installationsRouter = Router();
installationsRouter.use(requireAuth);

const DEFAULT_CHECKLIST: InstallationChecklist = {
  signalTested: false,
  speedTested: false,
  wifiConfigured: false,
  cablesLabeled: false,
  customerTrained: false,
};

const INSTALLATION_INCLUDE = {
  customer: {
    select: {
      id: true,
      code: true,
      fullName: true,
      documentType: true,
      documentNumber: true,
      phone: true,
      email: true,
      address: true,
      city: true,
      zone: true,
    },
  },
  service: {
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      priceCents: true,
      currency: true,
      downloadMbps: true,
      uploadMbps: true,
    },
  },
  technician: {
    select: {
      id: true,
      fullName: true,
      email: true,
    },
  },
} satisfies Prisma.InstallationRecordInclude;

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function buildTenantFilter(tenantId: string | null): Prisma.InstallationRecordWhereInput {
  if (tenantId) {
    return { tenantId };
  }
  return {};
}

async function generateInstallationCode(tenantId: string | null): Promise<string> {
  const count = await prisma.installationRecord.count({
    where: buildTenantFilter(tenantId),
  });
  let seq = count + 1;
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = `ACT-${String(seq).padStart(4, '0')}`;
    const existing = await prisma.installationRecord.findFirst({
      where: {
        ...buildTenantFilter(tenantId),
        code: candidate,
      },
      select: { id: true },
    });
    if (!existing) return candidate;
    seq += 1;
  }
  return `ACT-${Date.now().toString().slice(-6)}`;
}

function normalizeDate(raw?: string): Date {
  if (!raw) return new Date();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function normalizeEvidencePhotos(
  raw: string[] | undefined,
  tenantId: string | null,
): string[] {
  if (!raw || !Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const trimmed = item.trim();
    if (trimmed.startsWith('data:image/') || trimmed.startsWith('data:video/')) {
      const saved = saveMediaDataUrl({
        dataUrl: trimmed,
        tenantId,
        nameHint: trimmed.startsWith('data:video/') ? 'evidencia.mp4' : 'evidencia.jpg',
      });
      if (saved) result.push(saved.url);
    } else {
      result.push(trimmed);
    }
  }
  return result.slice(0, 20);
}

function serializeRecord<
  T extends { materials: Prisma.JsonValue; evidencePhotos?: Prisma.JsonValue | null; checklist: Prisma.JsonValue },
>(row: T) {
  const materials = Array.isArray(row.materials) ? row.materials : [];
  const evidencePhotos = Array.isArray(row.evidencePhotos)
    ? row.evidencePhotos.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    : [];
  const rawChecklist =
    row.checklist && typeof row.checklist === 'object' && !Array.isArray(row.checklist)
      ? (row.checklist as Record<string, unknown>)
      : {};
  const checklist: InstallationChecklist = {
    signalTested: Boolean(rawChecklist.signalTested),
    speedTested: Boolean(rawChecklist.speedTested),
    wifiConfigured: Boolean(rawChecklist.wifiConfigured),
    cablesLabeled: Boolean(rawChecklist.cablesLabeled),
    customerTrained: Boolean(rawChecklist.customerTrained),
  };
  return { ...row, materials, evidencePhotos, checklist };
}

installationsRouter.post(
  '/installations/upload-evidence',
  requireAnyPermission('installations.create', 'installations.update'),
  async (req, res) => {
    const body = (req.body ?? {}) as {
      dataUrl?: unknown;
      mimeType?: unknown;
      filename?: unknown;
    };
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
    if (!dataUrl || (!dataUrl.startsWith('data:image/') && !dataUrl.startsWith('data:video/'))) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Solo se permiten archivos de imagen o video válidos.',
      );
    }

    const saved = await saveMediaDataUrlAsync({
      dataUrl,
      tenantId: req.auth!.tenantId ?? null,
      mimeHint: typeof body.mimeType === 'string' ? body.mimeType : null,
      nameHint: typeof body.filename === 'string' ? body.filename : null,
    });

    if (!saved) {
      return sendError(
        res,
        400,
        'UPLOAD_TOO_LARGE',
        'No se pudo guardar el archivo (máximo 25 MB por foto o video).',
      );
    }

    return sendOk(res, saved);
  },
);

installationsRouter.get(
  '/installations/stats',
  requirePermission('installations.read'),
  async (req, res) => {
    const tenantWhere = buildTenantFilter(req.auth!.tenantId);

    const [total, draft, scheduled, inProgress, installed, completed, cancelled, signed] =
      await Promise.all([
        prisma.installationRecord.count({ where: tenantWhere }),
        prisma.installationRecord.count({ where: { ...tenantWhere, status: 'DRAFT' } }),
        prisma.installationRecord.count({ where: { ...tenantWhere, status: 'SCHEDULED' } }),
        prisma.installationRecord.count({ where: { ...tenantWhere, status: 'IN_PROGRESS' } }),
        prisma.installationRecord.count({ where: { ...tenantWhere, status: 'INSTALLED' } }),
        prisma.installationRecord.count({ where: { ...tenantWhere, status: 'COMPLETED' } }),
        prisma.installationRecord.count({ where: { ...tenantWhere, status: 'CANCELLED' } }),
        prisma.installationRecord.count({
          where: {
            ...tenantWhere,
            customerSignature: { not: null },
          },
        }),
      ]);

    return sendOk(res, {
      total,
      draft,
      scheduled,
      inProgress,
      installed: installed + completed,
      completed,
      cancelled,
      signed,
    });
  },
);

installationsRouter.get(
  '/installations',
  requirePermission('installations.read'),
  async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const statusRaw =
      typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    const customerId =
      typeof req.query.customerId === 'string' ? req.query.customerId.trim() : '';

    const where: Prisma.InstallationRecordWhereInput = {
      ...buildTenantFilter(req.auth!.tenantId),
    };

    if (statusRaw && (INSTALLATION_STATUSES as readonly string[]).includes(statusRaw)) {
      where.status = statusRaw as InstallationStatus;
    }

    if (customerId) {
      where.customerId = customerId;
    }

    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { technicianName: { contains: search, mode: 'insensitive' } },
        { routerSerial: { contains: search, mode: 'insensitive' } },
        { routerModel: { contains: search, mode: 'insensitive' } },
        { address: { contains: search, mode: 'insensitive' } },
        { customer: { fullName: { contains: search, mode: 'insensitive' } } },
        { customer: { documentNumber: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const items = await prisma.installationRecord.findMany({
      where,
      include: INSTALLATION_INCLUDE,
      orderBy: [{ installedAt: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return sendOk(res, items.map(serializeRecord));
  },
);

installationsRouter.get(
  '/installations/:id',
  requirePermission('installations.read'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const record = await prisma.installationRecord.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
      include: INSTALLATION_INCLUDE,
    });

    if (!record) {
      return sendError(res, 404, 'NOT_FOUND', 'Acta de instalación no encontrada.');
    }

    return sendOk(res, serializeRecord(record));
  },
);

installationsRouter.post(
  '/installations',
  requirePermission('installations.create'),
  async (req, res) => {
    const parsed = createInstallationSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Datos del acta de instalación inválidos.',
        parsed.error.flatten().fieldErrors,
      );
    }

    const d = parsed.data;
    const tenantId = req.auth!.tenantId;

    const customer = await prisma.customer.findFirst({
      where: {
        id: d.customerId,
        ...(tenantId ? { tenantId } : {}),
      },
      select: {
        id: true,
        tenantId: true,
        fullName: true,
        documentNumber: true,
        address: true,
        city: true,
        zone: true,
        serviceId: true,
      },
    });

    if (!customer) {
      return sendError(res, 404, 'CUSTOMER_NOT_FOUND', 'El cliente seleccionado no existe.');
    }

    const effectiveTenantId = tenantId ?? customer.tenantId;
    const code = d.code ?? (await generateInstallationCode(effectiveTenantId));

    if (d.code) {
      const duplicate = await prisma.installationRecord.findFirst({
        where: {
          ...buildTenantFilter(effectiveTenantId),
          code: d.code,
        },
        select: { id: true },
      });
      if (duplicate) {
        return sendError(
          res,
          409,
          'CODE_EXISTS',
          `Ya existe un acta con el código "${d.code}".`,
        );
      }
    }

    let resolvedTechName = d.technicianName ?? null;
    if (d.technicianId && !resolvedTechName) {
      const tech = await prisma.user.findUnique({
        where: { id: d.technicianId },
        select: { fullName: true },
      });
      if (tech) resolvedTechName = tech.fullName;
    }

    try {
      const created = await prisma.installationRecord.create({
        data: {
          tenantId: effectiveTenantId,
          code,
          shareToken: crypto.randomBytes(16).toString('base64url'),
          customerId: customer.id,
          serviceId: d.serviceId ?? customer.serviceId ?? null,
          technicianId: d.technicianId ?? null,
          technicianName: resolvedTechName,
          status: d.status,
          installedAt: normalizeDate(d.installedAt),
          address: d.address ?? customer.address ?? null,
          city: d.city ?? customer.city ?? null,
          zone: d.zone ?? customer.zone ?? null,
          coordinates: d.coordinates ?? null,
          routerModel: d.routerModel ?? null,
          routerSerial: d.routerSerial ?? null,
          opticalPowerDbm: d.opticalPowerDbm ?? null,
          vlanOrPppoe: d.vlanOrPppoe ?? null,
          materials: (d.materials ?? []) as unknown as Prisma.InputJsonValue,
          evidencePhotos: normalizeEvidencePhotos(d.evidencePhotos, effectiveTenantId) as unknown as Prisma.InputJsonValue,
          checklist: (d.checklist ?? DEFAULT_CHECKLIST) as unknown as Prisma.InputJsonValue,
          customerSignature: d.customerSignature ?? null,
          technicianSignature: d.technicianSignature ?? null,
          signedByName: d.signedByName ?? customer.fullName ?? null,
          signedByDocument: d.signedByDocument ?? customer.documentNumber ?? null,
          observations: d.observations ?? null,
        },
        include: INSTALLATION_INCLUDE,
      });

      if (created.status === 'INSTALLED' || created.status === 'COMPLETED') {
        await prisma.customer.update({
          where: { id: created.customerId },
          data: {
            ...(created.serviceId ? { serviceId: created.serviceId } : {}),
          },
        });
      }

      await recordAudit({
        userId: req.auth!.sub,
        tenantId: effectiveTenantId,
        action: 'installations.create',
        entity: 'InstallationRecord',
        metadata: {
          installationId: created.id,
          code: created.code,
          customerId: created.customerId,
          status: created.status,
        },
        ipAddress: req.ip,
      });

      return sendOk(res, serializeRecord(created), undefined, 201);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return sendError(res, 409, 'DUPLICATE_CODE', 'Ya existe un acta con ese código.');
      }
      throw err;
    }
  },
);

installationsRouter.put(
  '/installations/:id',
  requirePermission('installations.update'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const parsed = updateInstallationSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Datos del acta de instalación inválidos.',
        parsed.error.flatten().fieldErrors,
      );
    }

    const existing = await prisma.installationRecord.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
    });

    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Acta de instalación no encontrada.');
    }

    const d = parsed.data;
    if (d.code && d.code !== existing.code) {
      const duplicate = await prisma.installationRecord.findFirst({
        where: {
          ...buildTenantFilter(existing.tenantId),
          code: d.code,
          NOT: { id: existing.id },
        },
        select: { id: true },
      });
      if (duplicate) {
        return sendError(
          res,
          409,
          'CODE_EXISTS',
          `Ya existe otra acta con el código "${d.code}".`,
        );
      }
    }

    let nextTechName = d.technicianName;
    if (d.technicianId && nextTechName === undefined) {
      const tech = await prisma.user.findUnique({
        where: { id: d.technicianId },
        select: { fullName: true },
      });
      if (tech) nextTechName = tech.fullName;
    }

    const updated = await prisma.installationRecord.update({
      where: { id: existing.id },
      data: {
        ...(d.code !== undefined ? { code: d.code } : {}),
        ...(d.customerId !== undefined ? { customerId: d.customerId } : {}),
        ...(d.serviceId !== undefined ? { serviceId: d.serviceId } : {}),
        ...(d.technicianId !== undefined ? { technicianId: d.technicianId } : {}),
        ...(nextTechName !== undefined ? { technicianName: nextTechName } : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
        ...(d.installedAt !== undefined ? { installedAt: normalizeDate(d.installedAt) } : {}),
        ...(d.address !== undefined ? { address: d.address } : {}),
        ...(d.city !== undefined ? { city: d.city } : {}),
        ...(d.zone !== undefined ? { zone: d.zone } : {}),
        ...(d.coordinates !== undefined ? { coordinates: d.coordinates } : {}),
        ...(d.routerModel !== undefined ? { routerModel: d.routerModel } : {}),
        ...(d.routerSerial !== undefined ? { routerSerial: d.routerSerial } : {}),
        ...(d.opticalPowerDbm !== undefined ? { opticalPowerDbm: d.opticalPowerDbm } : {}),
        ...(d.vlanOrPppoe !== undefined ? { vlanOrPppoe: d.vlanOrPppoe } : {}),
        ...(d.materials !== undefined
          ? { materials: d.materials as unknown as Prisma.InputJsonValue }
          : {}),
        ...(d.checklist !== undefined
          ? { checklist: d.checklist as unknown as Prisma.InputJsonValue }
          : {}),
        ...(d.customerSignature !== undefined ? { customerSignature: d.customerSignature } : {}),
        ...(d.technicianSignature !== undefined
          ? { technicianSignature: d.technicianSignature }
          : {}),
        ...(d.signedByName !== undefined ? { signedByName: d.signedByName } : {}),
        ...(d.signedByDocument !== undefined ? { signedByDocument: d.signedByDocument } : {}),
        ...(d.observations !== undefined ? { observations: d.observations } : {}),
        ...(d.evidencePhotos !== undefined
          ? {
              evidencePhotos: normalizeEvidencePhotos(
                d.evidencePhotos,
                existing.tenantId,
              ) as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
      include: INSTALLATION_INCLUDE,
    });

    if (updated.status === 'INSTALLED' || updated.status === 'COMPLETED') {
      await prisma.customer.update({
        where: { id: updated.customerId },
        data: {
          ...(updated.serviceId ? { serviceId: updated.serviceId } : {}),
        },
      });
    }

    await recordAudit({
      userId: req.auth!.sub,
      tenantId: existing.tenantId,
      action: 'installations.update',
      entity: 'InstallationRecord',
      metadata: {
        installationId: updated.id,
        code: updated.code,
        status: updated.status,
      },
      ipAddress: req.ip,
    });

    return sendOk(res, serializeRecord(updated));
  },
);

installationsRouter.delete(
  '/installations/:id',
  requirePermission('installations.delete'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const existing = await prisma.installationRecord.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
    });

    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Acta de instalación no encontrada.');
    }

    await prisma.installationRecord.delete({ where: { id: existing.id } });

    await recordAudit({
      userId: req.auth!.sub,
      tenantId: existing.tenantId,
      action: 'installations.delete',
      entity: 'InstallationRecord',
      metadata: {
        installationId: existing.id,
        code: existing.code,
      },
      ipAddress: req.ip,
    });

    return sendOk(res, { deleted: true });
  },
);

installationsRouter.post(
  '/installations/:id/share-token',
  requirePermission('installations.read'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const existing = await prisma.installationRecord.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
      select: { id: true, shareToken: true },
    });

    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Acta de instalación no encontrada.');
    }

    if (existing.shareToken) {
      return sendOk(res, { shareToken: existing.shareToken });
    }

    const token = crypto.randomBytes(16).toString('base64url');
    await prisma.installationRecord.update({
      where: { id: existing.id },
      data: { shareToken: token },
    });

    return sendOk(res, { shareToken: token });
  },
);

installationsRouter.post(
  '/installations/:id/notify-whatsapp',
  requirePermission('installations.read'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const rawBody = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawBody) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Escribe el mensaje que deseas enviar.');
    }

    const record = await prisma.installationRecord.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
      include: {
        customer: {
          select: { id: true, fullName: true, phone: true, email: true },
        },
      },
    });

    if (!record) {
      return sendError(res, 404, 'NOT_FOUND', 'Acta de instalación no encontrada.');
    }

    const phone = record.customer?.phone?.trim();
    if (!phone) {
      return sendError(
        res,
        400,
        'NO_PHONE',
        'El cliente no tiene un número de teléfono registrado.',
      );
    }

    const tenantId = record.tenantId ?? req.auth!.tenantId;
    let conv = await prisma.conversation.findFirst({
      where: {
        tenantId,
        channel: 'WHATSAPP',
        OR: [{ customerId: record.customer.id }, { contactPhone: phone }],
      },
      orderBy: { lastMessageAt: 'desc' },
    });

    if (!conv) {
      conv = await prisma.conversation.create({
        data: {
          tenantId,
          customerId: record.customer.id,
          contactName: record.customer.fullName,
          contactPhone: phone,
          contactEmail: record.customer.email,
          channel: 'WHATSAPP',
          status: 'OPEN',
          lastMessage: rawBody,
          lastMessageAt: new Date(),
        },
      });
    }

    const senderUser = await prisma.user.findUnique({
      where: { id: req.auth!.sub },
      select: { fullName: true },
    });

    const msg = await prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          conversationId: conv!.id,
          senderType: 'AGENT',
          senderUserId: req.auth!.sub,
          senderName: senderUser?.fullName ?? 'Técnico',
          body: rawBody,
          messageType: 'TEXT',
        },
      });
      await tx.conversation.update({
        where: { id: conv!.id },
        data: {
          lastMessage: rawBody,
          lastMessageAt: new Date(),
          status: 'OPEN',
        },
      });
      return created;
    });

    broadcastRealtimeEvent({
      type: 'message.created',
      tenantId: conv.tenantId,
      payload: { ...msg, reactions: {} },
    });

    const octuviaResult = await sendOctuviaMessageDetailed({
      to: phone,
      body: rawBody,
      messageType: 'TEXT',
      conversationId: conv.id,
    });

    const deliveryMeta = {
      delivery: octuviaResult.ok
        ? { status: 'queued', octuviaMessageId: octuviaResult.octuviaMessageId ?? null }
        : { status: 'failed', error: octuviaResult.error ?? 'Octuvia rechazó el envío.' },
    };
    await saveMessageMetadata(msg.id, deliveryMeta);
    broadcastRealtimeEvent({
      type: 'message.updated',
      tenantId: conv.tenantId,
      payload: { ...msg, reactions: {}, metadata: deliveryMeta },
    });

    if (!octuviaResult.ok) {
      console.error('[installations] Octuvia notify-whatsapp failed:', octuviaResult.error);
    }

    return sendOk(res, {
      sent: octuviaResult.ok,
      conversationId: conv.id,
      messageId: msg.id,
      octuvia: octuviaResult,
    });
  },
);
