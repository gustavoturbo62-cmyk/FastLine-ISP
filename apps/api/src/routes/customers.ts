import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  createCustomerSchema,
  updateCustomerSchema,
  type CustomerStatus,
  type CustomerType,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { decryptSecret } from '../lib/crypto.js';
import { requireAuth, requirePermission } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import {
  assignCustomerIpHost,
  attachCustomerNetworkFields,
  saveCustomerNetworkFields,
} from '../lib/customerNetwork.js';
import { sendError, sendOk } from '../lib/response.js';

export const customersRouter = Router();
customersRouter.use(requireAuth);

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function buildTenantFilter(tenantId: string | null): Prisma.CustomerWhereInput {
  if (tenantId) {
    return { tenantId };
  }
  return {};
}

const CUSTOMER_SERVICE_INCLUDE = {
  service: {
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      categories: true,
      priceCents: true,
      currency: true,
      billingCycle: true,
      downloadMbps: true,
      uploadMbps: true,
      status: true,
    },
  },
} as const;

async function generateCustomerCode(tenantId: string | null): Promise<string> {
  const count = await prisma.customer.count({
    where: buildTenantFilter(tenantId),
  });
  let seq = count + 1;
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `CLI-${String(seq).padStart(4, '0')}`;
    const existing = await prisma.customer.findFirst({
      where: {
        ...buildTenantFilter(tenantId),
        code: candidate,
      },
      select: { id: true },
    });
    if (!existing) return candidate;
    seq += 1;
  }
  return `CLI-${Date.now().toString().slice(-6)}`;
}

customersRouter.get('/customers/stats', requirePermission('customers.read'), async (req, res) => {
  const tenantWhere = buildTenantFilter(req.auth!.tenantId);

  const [total, active, suspended, pending, inactive, business] = await Promise.all([
    prisma.customer.count({ where: tenantWhere }),
    prisma.customer.count({ where: { ...tenantWhere, status: 'ACTIVE' } }),
    prisma.customer.count({ where: { ...tenantWhere, status: 'SUSPENDED' } }),
    prisma.customer.count({ where: { ...tenantWhere, status: 'PENDING' } }),
    prisma.customer.count({ where: { ...tenantWhere, status: 'INACTIVE' } }),
    prisma.customer.count({ where: { ...tenantWhere, type: 'BUSINESS' } }),
  ]);

  return sendOk(res, { total, active, suspended, pending, inactive, business });
});

async function findFacturaloConnection() {
  const bySlug = await prisma.apiConnection.findUnique({
    where: { slug: 'facturalo-pe' },
  });
  if (bySlug) return bySlug;

  return prisma.apiConnection.findFirst({
    where: {
      baseUrl: { contains: 'facturalo.pe', mode: 'insensitive' },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

function asNonEmptyString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

customersRouter.get('/customers/lookup/status', requirePermission('customers.read'), async (_req, res) => {
  const conn = await findFacturaloConnection();
  return sendOk(res, {
    configured: Boolean(conn && conn.apiKeyEnc),
    enabled: Boolean(conn && conn.isEnabled && conn.apiKeyEnc),
    provider: 'facturalo.pe',
    baseUrl: conn?.baseUrl || 'https://api.facturalo.pe/api/v3',
  });
});

customersRouter.get('/customers/lookup', requirePermission('customers.read'), async (req, res) => {
  const rawNumber = typeof req.query.number === 'string' ? req.query.number.replace(/\D/g, '') : '';
  const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toUpperCase() : '';

  const docType: 'DNI' | 'RUC' | null =
    rawType === 'DNI' || rawType === 'RUC'
      ? rawType
      : rawNumber.length === 8
        ? 'DNI'
        : rawNumber.length === 11
          ? 'RUC'
          : null;

  if (!docType) {
    return sendError(
      res,
      400,
      'INVALID_DOCUMENT',
      'Ingresa un DNI de 8 dígitos o un RUC de 11 dígitos.',
    );
  }

  if (docType === 'DNI' && rawNumber.length !== 8) {
    return sendError(res, 400, 'INVALID_DNI', 'El DNI debe tener exactamente 8 dígitos.');
  }

  if (docType === 'RUC' && rawNumber.length !== 11) {
    return sendError(res, 400, 'INVALID_RUC', 'El RUC debe tener exactamente 11 dígitos.');
  }

  const conn = await findFacturaloConnection();
  if (!conn || !conn.apiKeyEnc) {
    return sendError(
      res,
      400,
      'FACTURALO_NOT_CONFIGURED',
      'Facturalo.pe aún no está configurado. Ve a Configuración → Conexiones API para agregar tu token.',
    );
  }

  if (!conn.isEnabled) {
    return sendError(
      res,
      400,
      'FACTURALO_DISABLED',
      'La conexión de Facturalo.pe está deshabilitada en Configuración → Conexiones API.',
    );
  }

  let token = '';
  try {
    token = decryptSecret(conn.apiKeyEnc).trim();
  } catch {
    return sendError(
      res,
      500,
      'FACTURALO_SECRET_ERROR',
      'No se pudo descifrar el token de Facturalo.pe. Vuelve a guardarlo en Conexiones API.',
    );
  }

  const rawBaseUrl = conn.baseUrl?.trim() ?? '';
  const baseUrl = (
    /^https?:\/\//i.test(rawBaseUrl) ? rawBaseUrl : 'https://api.facturalo.pe/api/v3'
  ).replace(/\/+$/, '');
  const endpoint =
    docType === 'DNI'
      ? `${baseUrl}/consulta/dni/${rawNumber}`
      : `${baseUrl}/consulta/ruc/${rawNumber}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  if (conn.authType === 'bearer') {
    headers.Authorization = `Bearer ${token}`;
  } else if (conn.authType === 'api_key') {
    headers['x-api-key'] = token;
  } else if (conn.authType === 'custom_header' && conn.authHeaderName) {
    headers[conn.authHeaderName] = token;
  } else {
    // Facturalo.pe v3 standard: raw token in Authorization header (no "Bearer")
    headers.Authorization = token;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;

    if (!response.ok) {
      const apiMsg =
        asNonEmptyString(payload?.message) ||
        asNonEmptyString(payload?.error) ||
        (response.status === 401 || response.status === 403
          ? 'Token de Facturalo.pe inválido o sin permisos.'
          : response.status === 404
            ? `No se encontró información para el ${docType} ${rawNumber}.`
            : `Facturalo.pe respondió con HTTP ${response.status}.`);
      return sendError(res, response.status === 404 ? 404 : 502, 'FACTURALO_API_ERROR', apiMsg);
    }

    const data =
      payload && typeof payload.data === 'object' && payload.data !== null
        ? (payload.data as Record<string, unknown>)
        : payload;

    if (!data || payload?.success === false) {
      const apiMsg =
        asNonEmptyString(payload?.message) ||
        `No se encontraron datos para el ${docType} ${rawNumber}.`;
      return sendError(res, 404, 'FACTURALO_NOT_FOUND', apiMsg);
    }

    const nombreCompleto =
      asNonEmptyString(data.nombre_completo) ||
      asNonEmptyString(data.nombre_o_razon_social) ||
      asNonEmptyString(data.razon_social) ||
      [
        asNonEmptyString(data.nombres),
        asNonEmptyString(data.apellido_paterno),
        asNonEmptyString(data.apellido_materno),
      ]
        .filter(Boolean)
        .join(' ') ||
      null;

    if (!nombreCompleto) {
      return sendError(
        res,
        404,
        'FACTURALO_EMPTY_RESULT',
        `No se encontraron nombres para el ${docType} ${rawNumber}.`,
      );
    }

    const departamento = asNonEmptyString(data.departamento);
    const provincia = asNonEmptyString(data.provincia);
    const distrito = asNonEmptyString(data.distrito);
    const address =
      asNonEmptyString(data.direccion_completa) ||
      asNonEmptyString(data.direccion) ||
      null;

    const city = [provincia, departamento].filter(Boolean).join(', ') || null;

    return sendOk(res, {
      documentType: docType,
      documentNumber:
        asNonEmptyString(data.numero) || asNonEmptyString(data.ruc) || rawNumber,
      customerType: docType === 'RUC' ? 'BUSINESS' : 'RESIDENTIAL',
      fullName: nombreCompleto,
      address,
      city,
      zone: distrito,
      statusLabel: asNonEmptyString(data.estado),
      conditionLabel: asNonEmptyString(data.condicion),
      provider: 'facturalo.pe' as const,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return sendError(
      res,
      504,
      isAbort ? 'FACTURALO_TIMEOUT' : 'FACTURALO_NETWORK_ERROR',
      isAbort
        ? 'La consulta a Facturalo.pe excedió el tiempo de espera.'
        : 'No se pudo conectar con la API de Facturalo.pe.',
    );
  }
});

customersRouter.get('/customers', requirePermission('customers.read'), async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
  const typeRaw = typeof req.query.type === 'string' ? req.query.type.trim().toUpperCase() : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

  const where: Prisma.CustomerWhereInput = {
    ...buildTenantFilter(req.auth!.tenantId),
  };

  if (statusRaw && (CUSTOMER_STATUSES as readonly string[]).includes(statusRaw)) {
    where.status = statusRaw as CustomerStatus;
  }

  if (typeRaw && (CUSTOMER_TYPES as readonly string[]).includes(typeRaw)) {
    where.type = typeRaw as CustomerType;
  }

  if (search) {
    where.OR = [
      { fullName: { contains: search, mode: 'insensitive' } },
      { code: { contains: search, mode: 'insensitive' } },
      { documentNumber: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search, mode: 'insensitive' } },
      { city: { contains: search, mode: 'insensitive' } },
      { zone: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: CUSTOMER_SERVICE_INCLUDE,
    }),
  ]);

  const hydrated = await attachCustomerNetworkFields(items);

  // Aggregate pending/overdue debt per customer in a single query
  const customerIds = hydrated.map((c) => c.id);
  const debtMap = new Map<
    string,
    { debtCents: number; debtMonths: number; overdueMonths: number; debtCurrency: string | null }
  >();
  if (customerIds.length > 0) {
    const unpaidReceipts = await prisma.receipt.findMany({
      where: {
        customerId: { in: customerIds },
        status: { in: ['PENDING', 'OVERDUE'] },
      },
      select: {
        customerId: true,
        status: true,
        totalCents: true,
        currency: true,
        dueDate: true,
      },
    });
    const now = Date.now();
    for (const r of unpaidReceipts) {
      const entry = debtMap.get(r.customerId) ?? {
        debtCents: 0,
        debtMonths: 0,
        overdueMonths: 0,
        debtCurrency: r.currency || null,
      };
      entry.debtCents += r.totalCents;
      entry.debtMonths += 1;
      if (r.status === 'OVERDUE' || r.dueDate.getTime() < now) {
        entry.overdueMonths += 1;
      }
      if (!entry.debtCurrency && r.currency) {
        entry.debtCurrency = r.currency;
      }
      debtMap.set(r.customerId, entry);
    }
  }

  const enriched = hydrated.map((c) => {
    const debt = debtMap.get(c.id);
    return {
      ...c,
      debtCents: debt?.debtCents ?? 0,
      debtMonths: debt?.debtMonths ?? 0,
      overdueMonths: debt?.overdueMonths ?? 0,
      debtCurrency: debt?.debtCurrency ?? c.service?.currency ?? 'PEN',
    };
  });

  return sendOk(res, enriched, { page, limit, total });
});

customersRouter.get('/customers/:id', requirePermission('customers.read'), async (req, res) => {
  const id = paramId(req.params.id);
  const customer = await prisma.customer.findFirst({
    where: {
      id,
      ...buildTenantFilter(req.auth!.tenantId),
    },
    include: CUSTOMER_SERVICE_INCLUDE,
  });

  if (!customer) {
    return sendError(res, 404, 'NOT_FOUND', 'Cliente no encontrado.');
  }

  const [hydrated] = await attachCustomerNetworkFields([customer]);
  return sendOk(res, hydrated);
});

customersRouter.post('/customers', requirePermission('customers.create'), async (req, res) => {
  const parsed = createCustomerSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos del cliente inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const d = parsed.data;
  const tenantId = req.auth!.tenantId;
  const code = d.code ?? (await generateCustomerCode(tenantId));

  if (d.code) {
    const duplicate = await prisma.customer.findFirst({
      where: {
        ...buildTenantFilter(tenantId),
        code: d.code,
      },
      select: { id: true },
    });
    if (duplicate) {
      return sendError(
        res,
        409,
        'CODE_EXISTS',
        `Ya existe un cliente con el código "${d.code}".`,
      );
    }
  }

  if (d.serviceId) {
    const svc = await prisma.service.findFirst({
      where: {
        id: d.serviceId,
        ...(tenantId ? { tenantId } : {}),
      },
      select: { id: true },
    });
    if (!svc) {
      return sendError(res, 404, 'SERVICE_NOT_FOUND', 'El servicio seleccionado no existe en este tenant.');
    }
  }

  try {
    const created = await prisma.customer.create({
      data: {
        tenantId,
        code,
        type: d.type,
        fullName: d.fullName,
        documentType: d.documentType ?? 'CC',
        documentNumber: d.documentNumber ?? null,
        email: d.email ?? null,
        phone: d.phone ?? null,
        secondaryPhone: d.secondaryPhone ?? null,
        address: d.address ?? null,
        city: d.city ?? null,
        zone: d.zone ?? null,
        status: d.status,
        serviceId: d.serviceId ?? null,
        autoBillingEnabled: d.autoBillingEnabled ?? false,
        billingDay: d.autoBillingEnabled ? (d.billingDay ?? 1) : (d.billingDay ?? null),
        billingDueDays: d.billingDueDays ?? 15,
        notes: d.notes ?? null,
      },
      include: CUSTOMER_SERVICE_INCLUDE,
    });

    const netFields = await saveCustomerNetworkFields(created.id, {
      pppoeUsername: d.pppoeUsername ?? null,
      pppoePassword: d.pppoePassword ?? null,
      onuSerial: d.onuSerial ?? null,
      mikrotikConnectionId: d.mikrotikConnectionId ?? null,
      smartoltConnectionId: d.smartoltConnectionId ?? null,
      networkAccessType: d.networkAccessType ?? null,
      subnetId: d.subnetId ?? null,
      ipAddress: d.ipAddress ?? null,
      macAddress: d.macAddress ?? null,
      cpeModel: d.cpeModel ?? null,
      cpeOwnership: d.cpeOwnership ?? null,
      installationPriceCents: d.installationPriceCents ?? null,
      routerIp: d.routerIp ?? null,
      wifiSsid: d.wifiSsid ?? null,
      wifiPassword: d.wifiPassword ?? null,
      ttlChange: d.ttlChange ?? false,
      dnsFilter: d.dnsFilter ?? false,
      accessPorts: d.accessPorts ?? null,
    });

    if (d.subnetId && d.ipAddress) {
      await assignCustomerIpHost({
        tenantId,
        customerId: created.id,
        subnetId: d.subnetId,
        ipAddress: d.ipAddress,
        macAddress: d.macAddress ?? null,
        pppoeUsername: d.pppoeUsername ?? null,
      });
    }

    await recordAudit({
      userId: req.auth!.sub,
      tenantId,
      action: 'customers.create',
      entity: 'Customer',
      metadata: { customerId: created.id, code: created.code, fullName: created.fullName },
      ipAddress: req.ip,
    });

    return sendOk(res, { ...created, ...netFields }, undefined, 201);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return sendError(res, 409, 'DUPLICATE_CUSTOMER', 'Ya existe un cliente con ese código.');
    }
    throw err;
  }
});

customersRouter.put('/customers/:id', requirePermission('customers.update'), async (req, res) => {
  const id = paramId(req.params.id);
  const parsed = updateCustomerSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos del cliente inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const tenantId = req.auth!.tenantId;
  const existing = await prisma.customer.findFirst({
    where: {
      id,
      ...buildTenantFilter(tenantId),
    },
  });

  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Cliente no encontrado.');
  }

  const d = parsed.data;
  if (d.code && d.code !== existing.code) {
    const duplicate = await prisma.customer.findFirst({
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
        `Ya existe otro cliente con el código "${d.code}".`,
      );
    }
  }

  if (d.serviceId) {
    const svc = await prisma.service.findFirst({
      where: {
        id: d.serviceId,
        ...(existing.tenantId ? { tenantId: existing.tenantId } : {}),
      },
      select: { id: true },
    });
    if (!svc) {
      return sendError(res, 404, 'SERVICE_NOT_FOUND', 'El servicio seleccionado no existe en este tenant.');
    }
  }

  const updated = await prisma.customer.update({
    where: { id: existing.id },
    data: {
      ...(d.code !== undefined ? { code: d.code } : {}),
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.fullName !== undefined ? { fullName: d.fullName } : {}),
      ...(d.documentType !== undefined ? { documentType: d.documentType } : {}),
      ...(d.documentNumber !== undefined ? { documentNumber: d.documentNumber } : {}),
      ...(d.email !== undefined ? { email: d.email } : {}),
      ...(d.phone !== undefined ? { phone: d.phone } : {}),
      ...(d.secondaryPhone !== undefined ? { secondaryPhone: d.secondaryPhone } : {}),
      ...(d.address !== undefined ? { address: d.address } : {}),
      ...(d.city !== undefined ? { city: d.city } : {}),
      ...(d.zone !== undefined ? { zone: d.zone } : {}),
      ...(d.status !== undefined ? { status: d.status } : {}),
      ...(d.serviceId !== undefined ? { serviceId: d.serviceId } : {}),
      ...(d.autoBillingEnabled !== undefined ? { autoBillingEnabled: d.autoBillingEnabled } : {}),
      ...(d.billingDay !== undefined ? { billingDay: d.billingDay } : {}),
      ...(d.billingDueDays !== undefined ? { billingDueDays: d.billingDueDays } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
    },
    include: CUSTOMER_SERVICE_INCLUDE,
  });

  const hasNetPatch =
    d.pppoeUsername !== undefined ||
    d.pppoePassword !== undefined ||
    d.onuSerial !== undefined ||
    d.mikrotikConnectionId !== undefined ||
    d.smartoltConnectionId !== undefined ||
    d.networkAccessType !== undefined ||
    d.subnetId !== undefined ||
    d.ipAddress !== undefined ||
    d.macAddress !== undefined ||
    d.cpeModel !== undefined ||
    d.cpeOwnership !== undefined ||
    d.installationPriceCents !== undefined ||
    d.routerIp !== undefined ||
    d.wifiSsid !== undefined ||
    d.wifiPassword !== undefined ||
    d.ttlChange !== undefined ||
    d.dnsFilter !== undefined ||
    d.accessPorts !== undefined;

  const netFields = hasNetPatch
    ? await saveCustomerNetworkFields(updated.id, {
        ...(d.pppoeUsername !== undefined ? { pppoeUsername: d.pppoeUsername } : {}),
        ...(d.pppoePassword !== undefined ? { pppoePassword: d.pppoePassword } : {}),
        ...(d.onuSerial !== undefined ? { onuSerial: d.onuSerial } : {}),
        ...(d.mikrotikConnectionId !== undefined
          ? { mikrotikConnectionId: d.mikrotikConnectionId }
          : {}),
        ...(d.smartoltConnectionId !== undefined
          ? { smartoltConnectionId: d.smartoltConnectionId }
          : {}),
        ...(d.networkAccessType !== undefined ? { networkAccessType: d.networkAccessType } : {}),
        ...(d.subnetId !== undefined ? { subnetId: d.subnetId } : {}),
        ...(d.ipAddress !== undefined ? { ipAddress: d.ipAddress } : {}),
        ...(d.macAddress !== undefined ? { macAddress: d.macAddress } : {}),
        ...(d.cpeModel !== undefined ? { cpeModel: d.cpeModel } : {}),
        ...(d.cpeOwnership !== undefined ? { cpeOwnership: d.cpeOwnership } : {}),
        ...(d.installationPriceCents !== undefined
          ? { installationPriceCents: d.installationPriceCents }
          : {}),
        ...(d.routerIp !== undefined ? { routerIp: d.routerIp } : {}),
        ...(d.wifiSsid !== undefined ? { wifiSsid: d.wifiSsid } : {}),
        ...(d.wifiPassword !== undefined ? { wifiPassword: d.wifiPassword } : {}),
        ...(d.ttlChange !== undefined ? { ttlChange: d.ttlChange } : {}),
        ...(d.dnsFilter !== undefined ? { dnsFilter: d.dnsFilter } : {}),
        ...(d.accessPorts !== undefined ? { accessPorts: d.accessPorts } : {}),
      })
    : (await attachCustomerNetworkFields([updated]))[0];

  if (d.subnetId !== undefined || d.ipAddress !== undefined) {
    const ipRes = await assignCustomerIpHost({
      tenantId: existing.tenantId,
      customerId: updated.id,
      subnetId: netFields.subnetId ?? null,
      ipAddress: netFields.ipAddress ?? null,
      macAddress: netFields.macAddress ?? null,
      pppoeUsername: netFields.pppoeUsername ?? null,
    });
    if (ipRes.error) {
      return sendError(res, 409, 'IP_ASSIGNMENT_ERROR', ipRes.error);
    }
  }

  await recordAudit({
    userId: req.auth!.sub,
    tenantId: existing.tenantId,
    action: 'customers.update',
    entity: 'Customer',
    metadata: { customerId: updated.id, code: updated.code, status: updated.status },
    ipAddress: req.ip,
  });

  return sendOk(res, { ...updated, ...netFields });
});

customersRouter.delete('/customers/:id', requirePermission('customers.delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const existing = await prisma.customer.findFirst({
    where: {
      id,
      ...buildTenantFilter(req.auth!.tenantId),
    },
  });

  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Cliente no encontrado.');
  }

  await prisma.customer.delete({ where: { id: existing.id } });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId: existing.tenantId,
    action: 'customers.delete',
    entity: 'Customer',
    metadata: { customerId: existing.id, code: existing.code, fullName: existing.fullName },
    ipAddress: req.ip,
  });

  return sendOk(res, { deleted: true });
});

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500),
});

customersRouter.post('/customers/bulk-delete', requirePermission('customers.delete'), async (req, res) => {
  const parsed = bulkDeleteSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Selecciona al menos un cliente válido para eliminar.');
  }

  const uniqueIds = Array.from(new Set(parsed.data.ids));
  const tenantFilter = buildTenantFilter(req.auth!.tenantId);

  const result = await prisma.customer.deleteMany({
    where: {
      id: { in: uniqueIds },
      ...tenantFilter,
    },
  });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId: req.auth!.tenantId ?? null,
    action: 'customers.bulk_delete',
    entity: 'Customer',
    metadata: { requestedCount: uniqueIds.length, deletedCount: result.count },
    ipAddress: req.ip,
  });

  return sendOk(res, { deletedCount: result.count });
});

