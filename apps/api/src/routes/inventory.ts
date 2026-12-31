import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { requireAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';
import { buildUidTag, computeBackpacks } from '../lib/backpack.js';
import { emitBackpackUpdate, subscribeBackpackStream } from '../lib/backpackEvents.js';
import { scrapeProductUrl } from '../lib/productScraper.js';

export const inventoryRouter = Router();

const variantSchema = z.object({
  id: z.string().min(1),
  name: z.string().default(''),
  sku: z.string().default(''),
  qty: z.coerce.number().min(0).default(0),
  cost: z.coerce.number().min(0).optional().nullable(),
});

const productSchema = z.object({
  productType: z.enum(['SIMPLE', 'BULK', 'EPP']).default('SIMPLE'),
  code: z.string().min(1, 'Código SKU requerido'),
  skuInfinite: z.boolean().default(false),
  barcode: z.string().optional().default(''),
  name: z.string().min(2, 'Nombre del producto requerido'),
  aliases: z.array(z.string()).default([]),
  category: z.string().min(1, 'Categoría requerida').default('General'),
  brand: z.string().optional().default(''),
  model: z.string().optional().default(''),
  unit: z.string().min(1).default('Unidad'),
  stock: z.coerce.number().min(0, 'El stock no puede ser negativo').default(0),
  minStock: z.coerce.number().min(0, 'El stock mínimo no puede ser negativo').default(0),
  criticalStock: z.coerce.number().min(0, 'El stock crítico no puede ser negativo').default(0),
  purchasePrice: z.coerce.number().min(0, 'El precio de compra no puede ser negativo').default(0),
  salePrice: z.coerce.number().min(0, 'El precio de venta no puede ser negativo').default(0),
  currency: z.enum(['PEN', 'USD', 'EUR']).default('PEN'),
  location: z.string().optional().default('Almacén Principal'),
  isFixedAsset: z.boolean().default(false),
  status: z.enum(['Activo', 'Bajo stock', 'Agotado', 'Inactivo']).default('Activo'),
  description: z.string().optional().default(''),
  bulkConfig: z
    .object({
      unitSku: z.string().optional().default(''),
      allowDecimals: z.boolean().optional().default(false),
      barcodes: z.array(z.string()).optional().default([]),
    })
    .optional()
    .default({}),
  variants: z.array(variantSchema).default([]),
  distinctVariantCost: z.boolean().default(false),
  expiryControlEnabled: z.boolean().default(false),
  expiryConfig: z
    .object({
      mode: z.enum(['expiry', 'lifespan', 'both']).optional().default('lifespan'),
      expiryDate: z.string().optional().default(''),
      lifespanValue: z.coerce.number().min(0).optional().default(12),
      lifespanUnit: z.string().optional().default('Meses de uso'),
      inspectionDays: z.coerce.number().min(0).optional().default(30),
      requiresInspection: z.boolean().optional().default(true),
      discardCriteria: z.string().optional().default(''),
    })
    .optional()
    .default({}),
  photos: z.array(z.string()).default([]),
});

function computeStatus(stock: number, minStock: number, requestedStatus?: string): string {
  if (requestedStatus === 'Inactivo') return 'Inactivo';
  if (stock <= 0) return 'Agotado';
  if (minStock > 0 && stock <= minStock) return 'Bajo stock';
  return 'Activo';
}

function serializeProduct(p: any) {
  return {
    ...p,
    stock: Number(p.stock),
    minStock: Number(p.minStock),
    criticalStock: Number(p.criticalStock ?? 0),
    purchasePrice: Number(p.purchasePrice),
    salePrice: Number(p.salePrice),
    aliases: Array.isArray(p.aliases) ? p.aliases : [],
    bulkConfig: p.bulkConfig && typeof p.bulkConfig === 'object' ? p.bulkConfig : {},
    variants: Array.isArray(p.variants) ? p.variants : [],
    expiryConfig: p.expiryConfig && typeof p.expiryConfig === 'object' ? p.expiryConfig : {},
    photos: Array.isArray(p.photos) ? p.photos : [],
  };
}

function serializeMovement(m: any) {
  return {
    ...m,
    quantity: Number(m.quantity),
    unitCost: Number(m.unitCost),
    totalCost: Number(m.totalCost),
  };
}

function tenantScope(tenantId: string | null | undefined) {
  return tenantId ? { tenantId } : {};
}

// SSE stream (accepts ?token=... or Authorization Bearer)
inventoryRouter.get('/inventory/backpack/stream', (req, res) => {
  const rawToken =
    (typeof req.query.token === 'string' ? req.query.token : '') ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '');
  if (!rawToken) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Sesión requerida.');
  }
  try {
    const auth = verifyAccessToken(rawToken);
    if (
      auth.accountType === 'customer' ||
      (auth.roleSlug !== 'superadmin' &&
        !auth.permissions.includes('backpack.read') &&
        !auth.permissions.includes('backpack.read_all') &&
        !auth.permissions.includes('inventory.read') &&
        !auth.permissions.includes('inventory.assign') &&
        !auth.permissions.includes('inventory.create') &&
        !auth.permissions.includes('installations.read'))
    ) {
      return sendError(res, 403, 'FORBIDDEN', 'Sin permiso para eventos de inventario.');
    }
    subscribeBackpackStream(auth.tenantId, req, res);
    return;
  } catch {
    return sendError(res, 401, 'TOKEN_EXPIRED', 'Token inválido o expirado.');
  }
});

// Stats / KPIs
inventoryRouter.get(
  '/inventory/stats',
  requireAuth,
  requireAnyPermission('inventory.read', 'inventory.create', 'installations.read'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const where = tenantScope(tenantId);

    const [products, pendingRequests] = await Promise.all([
      prisma.inventoryProduct.findMany({
        where,
        select: { stock: true, minStock: true, purchasePrice: true, status: true, productType: true },
      }),
      prisma.inventoryRequest.count({
        where: { ...where, status: 'PENDIENTE' },
      }),
    ]);

    let totalUnits = 0;
    let totalValue = 0;
    let lowStock = 0;
    let outOfStock = 0;
    for (const p of products) {
      const s = Number(p.stock);
      totalUnits += s;
      totalValue += s * Number(p.purchasePrice);
      if (p.status === 'Agotado' || s <= 0) outOfStock += 1;
      else if (p.status === 'Bajo stock' || (Number(p.minStock) > 0 && s <= Number(p.minStock))) lowStock += 1;
    }

    return sendOk(res, {
      totalProducts: products.length,
      totalUnits: Math.round(totalUnits * 100) / 100,
      totalValue: Math.round(totalValue * 100) / 100,
      lowStock,
      outOfStock,
      pendingRequests,
    });
  },
);

// GET /inventory/products
inventoryRouter.get(
  '/inventory/products',
  requireAuth,
  requireAnyPermission('inventory.read', 'inventory.create', 'installations.read', 'backpack.read'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSizeRaw = Number.parseInt(String(req.query.pageSize ?? '20'), 10) || 20;
    const pageSize = Math.min(200, Math.max(5, pageSizeRaw));
    const skip = (page - 1) * pageSize;

    const q = String(req.query.q ?? '').trim();
    const category = String(req.query.category ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const productType = String(req.query.productType ?? '').trim();
    const stockFilter = String(req.query.stockFilter ?? '').trim();
    const sortBy = String(req.query.sortBy ?? 'createdAt');
    const sortDir = String(req.query.sortDir ?? 'desc') === 'asc' ? 'asc' : 'desc';

    const allowedSort: Record<string, true> = {
      code: true,
      name: true,
      category: true,
      brand: true,
      barcode: true,
      location: true,
      stock: true,
      salePrice: true,
      status: true,
      createdAt: true,
    };
    const orderBy: Prisma.InventoryProductOrderByWithRelationInput = allowedSort[sortBy]
      ? { [sortBy]: sortDir }
      : { createdAt: 'desc' };

    const andConditions: Prisma.InventoryProductWhereInput[] = [];
    if (tenantId) andConditions.push({ tenantId });

    if (q) {
      andConditions.push({
        OR: [
          { code: { contains: q, mode: 'insensitive' } },
          { barcode: { contains: q, mode: 'insensitive' } },
          { name: { contains: q, mode: 'insensitive' } },
          { category: { contains: q, mode: 'insensitive' } },
          { brand: { contains: q, mode: 'insensitive' } },
          { model: { contains: q, mode: 'insensitive' } },
          { location: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      });
    }
    if (category && category !== 'Todos') {
      andConditions.push({ category: { contains: category, mode: 'insensitive' } });
    }
    if (status && status !== 'Todos') {
      andConditions.push({ status });
    }
    if (productType && ['SIMPLE', 'BULK', 'EPP'].includes(productType)) {
      andConditions.push({ productType });
    }
    if (stockFilter === 'out') {
      andConditions.push({ stock: { lte: 0 } });
    } else if (stockFilter === 'ok') {
      andConditions.push({ stock: { gt: 0 } });
    } else if (stockFilter === 'low') {
      andConditions.push({ status: 'Bajo stock' });
    }

    const where: Prisma.InventoryProductWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

    const [total, items] = await Promise.all([
      prisma.inventoryProduct.count({ where }),
      prisma.inventoryProduct.findMany({ where, orderBy, skip, take: pageSize }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return sendOk(res, {
      items: items.map(serializeProduct),
      total,
      page: Math.min(page, totalPages),
      pageSize,
      totalPages,
    });
  },
);

inventoryRouter.post(
  '/inventory/products',
  requireAuth,
  requireAnyPermission('inventory.create'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const code = parsed.data.code.trim().toUpperCase();
    const exists = await prisma.inventoryProduct.findFirst({
      where: { ...tenantScope(tenantId), code },
    });
    if (exists) {
      return sendError(res, 409, 'DUPLICATE_SKU', 'Ya existe un producto con ese código SKU.');
    }

    const effectiveStock =
      parsed.data.productType === 'EPP' && parsed.data.variants.length > 0
        ? parsed.data.variants.reduce((sum, v) => sum + (Number(v.qty) || 0), 0)
        : parsed.data.stock;

    const status = computeStatus(effectiveStock, parsed.data.minStock, parsed.data.status);

    const product = await prisma.inventoryProduct.create({
      data: {
        tenantId,
        productType: parsed.data.productType,
        code,
        skuInfinite: parsed.data.skuInfinite,
        barcode: parsed.data.barcode.trim(),
        name: parsed.data.name.trim(),
        aliases: parsed.data.aliases.map((a) => a.trim()).filter(Boolean),
        category: parsed.data.category.trim(),
        brand: parsed.data.brand.trim(),
        model: parsed.data.model.trim(),
        unit: parsed.data.unit.trim(),
        stock: effectiveStock,
        minStock: parsed.data.minStock,
        criticalStock: parsed.data.criticalStock,
        purchasePrice: parsed.data.purchasePrice,
        salePrice: parsed.data.salePrice,
        currency: parsed.data.currency,
        location: parsed.data.location.trim() || 'Almacén Principal',
        isFixedAsset: parsed.data.isFixedAsset,
        status,
        description: parsed.data.description.trim(),
        bulkConfig: parsed.data.bulkConfig ?? {},
        variants: parsed.data.variants,
        distinctVariantCost: parsed.data.distinctVariantCost,
        expiryControlEnabled: parsed.data.expiryControlEnabled,
        expiryConfig: parsed.data.expiryConfig ?? {},
        photos: parsed.data.photos,
      },
    });

    return sendOk(res, { product: serializeProduct(product) }, undefined, 201);
  },
);

inventoryRouter.patch(
  '/inventory/products/:id',
  requireAuth,
  requireAnyPermission('inventory.update', 'inventory.create'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const id = String(req.params.id);
    const parsed = productSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const existing = await prisma.inventoryProduct.findFirst({ where: { id, ...tenantScope(tenantId) } });
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Producto no encontrado.');
    }

    const data: Record<string, unknown> = { ...parsed.data };
    if (typeof data.code === 'string') {
      const code = data.code.trim().toUpperCase();
      const dup = await prisma.inventoryProduct.findFirst({
        where: { ...tenantScope(tenantId), code, NOT: { id } },
      });
      if (dup) {
        return sendError(res, 409, 'DUPLICATE_SKU', 'Ya existe otro producto con ese código SKU.');
      }
      data.code = code;
    }

    if (Array.isArray(data.aliases)) {
      data.aliases = (data.aliases as string[]).map((a) => a.trim()).filter(Boolean);
    }

    const nextType = typeof data.productType === 'string' ? data.productType : existing.productType;
    const nextVariants = Array.isArray(data.variants) ? (data.variants as any[]) : [];
    if (nextType === 'EPP' && Array.isArray(data.variants) && nextVariants.length > 0) {
      data.stock = nextVariants.reduce((sum, v) => sum + (Number(v.qty) || 0), 0);
    }

    const nextStock = typeof data.stock === 'number' ? data.stock : Number(existing.stock);
    const nextMinStock = typeof data.minStock === 'number' ? data.minStock : Number(existing.minStock);
    const nextStatus = typeof data.status === 'string' ? data.status : existing.status;
    data.status = computeStatus(nextStock, nextMinStock, nextStatus);

    const product = await prisma.inventoryProduct.update({ where: { id }, data });
    return sendOk(res, { product: serializeProduct(product) });
  },
);

inventoryRouter.delete(
  '/inventory/products/:id',
  requireAuth,
  requireAnyPermission('inventory.delete'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const id = String(req.params.id);
    const deleted = await prisma.inventoryProduct.deleteMany({ where: { id, ...tenantScope(tenantId) } });
    if (deleted.count === 0) {
      return sendError(res, 404, 'NOT_FOUND', 'Producto no encontrado.');
    }
    return sendOk(res, { deleted: true });
  },
);

// ──────────────────────────────────────────────────────────────
// Categorías
// ──────────────────────────────────────────────────────────────
const DEFAULT_CATEGORIES = [
  { name: 'Equipos ONT', color: '#2563EB', description: 'Terminales ópticos y ONUs' },
  { name: 'Routers', color: '#7C3AED', description: 'Routers Wi-Fi y access points' },
  { name: 'Cables', color: '#0891B2', description: 'Patch cords, UTP y cables drop' },
  { name: 'Fibra Óptica', color: '#059669', description: 'Bobinas, conectores y cajas NAP' },
  { name: 'Accesorios', color: '#64748B', description: 'Soportes, abrazaderas y conectores' },
  { name: 'Herramientas', color: '#D97706', description: 'Herramientas de campo e instalación' },
  { name: 'EPP / Seguridad', color: '#DC2626', description: 'Equipos de protección personal' },
  { name: 'Activos Fijos', color: '#4F46E5', description: 'Equipos y bienes patrimoniales' },
  { name: 'General', color: '#475569', description: 'Otros artículos de inventario' },
];

const categorySchema = z.object({
  name: z.string().min(2, 'Nombre de categoría requerido'),
  description: z.string().optional().default(''),
  color: z.string().optional().default('#0070F3'),
});

inventoryRouter.get(
  '/inventory/categories',
  requireAuth,
  requireAnyPermission('inventory.read', 'inventory.create', 'inventory.update', 'installations.read'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    let categories = await prisma.inventoryCategory.findMany({
      where: tenantScope(tenantId),
      orderBy: { name: 'asc' },
    });

    if (categories.length === 0) {
      await prisma.inventoryCategory.createMany({
        data: DEFAULT_CATEGORIES.map((c) => ({ ...c, tenantId })),
        skipDuplicates: true,
      });
      categories = await prisma.inventoryCategory.findMany({
        where: tenantScope(tenantId),
        orderBy: { name: 'asc' },
      });
    }

    return sendOk(res, { categories });
  },
);

inventoryRouter.post(
  '/inventory/categories',
  requireAuth,
  requireAnyPermission('inventory.create', 'inventory.update'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const name = parsed.data.name.trim();
    const exists = await prisma.inventoryCategory.findFirst({
      where: { ...tenantScope(tenantId), name: { equals: name, mode: 'insensitive' } },
    });
    if (exists) {
      return sendError(res, 409, 'DUPLICATE', 'Ya existe una categoría con ese nombre.');
    }

    const category = await prisma.inventoryCategory.create({
      data: {
        tenantId,
        name,
        description: parsed.data.description.trim(),
        color: parsed.data.color || '#0070F3',
      },
    });
    return sendOk(res, { category }, undefined, 201);
  },
);

inventoryRouter.patch(
  '/inventory/categories/:id',
  requireAuth,
  requireAnyPermission('inventory.update', 'inventory.create'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const id = String(req.params.id);
    const parsed = categorySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const existing = await prisma.inventoryCategory.findFirst({ where: { id, ...tenantScope(tenantId) } });
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Categoría no encontrada.');
    }

    const nextName = parsed.data.name?.trim();
    if (nextName && nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dup = await prisma.inventoryCategory.findFirst({
        where: { ...tenantScope(tenantId), name: { equals: nextName, mode: 'insensitive' }, NOT: { id } },
      });
      if (dup) {
        return sendError(res, 409, 'DUPLICATE', 'Ya existe otra categoría con ese nombre.');
      }
    }

    const category = await prisma.inventoryCategory.update({
      where: { id },
      data: {
        ...(nextName ? { name: nextName } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description.trim() } : {}),
        ...(parsed.data.color !== undefined ? { color: parsed.data.color } : {}),
      },
    });

    if (nextName && nextName !== existing.name) {
      await prisma.inventoryProduct.updateMany({
        where: { ...tenantScope(tenantId), category: existing.name },
        data: { category: nextName },
      });
    }

    return sendOk(res, { category });
  },
);

inventoryRouter.delete(
  '/inventory/categories/:id',
  requireAuth,
  requireAnyPermission('inventory.delete', 'inventory.update'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const id = String(req.params.id);
    const deleted = await prisma.inventoryCategory.deleteMany({ where: { id, ...tenantScope(tenantId) } });
    if (deleted.count === 0) {
      return sendError(res, 404, 'NOT_FOUND', 'Categoría no encontrada.');
    }
    return sendOk(res, { deleted: true });
  },
);

// ──────────────────────────────────────────────────────────────
// Kardex / Historial de movimientos
// ──────────────────────────────────────────────────────────────
inventoryRouter.get(
  '/inventory/history',
  requireAuth,
  requireAnyPermission('inventory.read', 'inventory.create', 'inventory.update'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const q = String(req.query.q ?? '').trim();

    if (!q) {
      const recent = await prisma.inventoryMovement.findMany({
        where: tenantScope(tenantId),
        include: { product: { select: { id: true, code: true, name: true, unit: true, currency: true } } },
        orderBy: { occurredAt: 'desc' },
        take: 50,
      });
      return sendOk(res, {
        product: null,
        kpis: null,
        movements: recent.map(serializeMovement),
        purchases: [],
        installations: [],
        assignments: [],
      });
    }

    const product = await prisma.inventoryProduct.findFirst({
      where: {
        ...tenantScope(tenantId),
        OR: [
          { code: { equals: q, mode: 'insensitive' } },
          { barcode: { equals: q, mode: 'insensitive' } },
          { code: { contains: q, mode: 'insensitive' } },
          { barcode: { contains: q, mode: 'insensitive' } },
          { name: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!product) {
      return sendError(res, 404, 'NOT_FOUND', 'No se encontró ningún producto con ese SKU o código.');
    }

    const rawMovements = await prisma.inventoryMovement.findMany({
      where: { ...tenantScope(tenantId), productId: product.id },
      orderBy: { occurredAt: 'desc' },
    });

    const movements = rawMovements.map(serializeMovement);
    const purchases = movements.filter((m) => m.kind === 'PURCHASE');
    const installations = movements.filter((m) => m.kind === 'INSTALLATION');
    const installedQty = installations.reduce((s, m) => s + m.quantity, 0);
    const damagedQty = movements.filter((m) => m.kind === 'DAMAGED').reduce((s, m) => s + m.quantity, 0);
    const observationQty = movements.filter((m) => m.kind === 'OBSERVATION').reduce((s, m) => s + m.quantity, 0);
    const assignedActiveQty = movements
      .filter((m) => m.kind === 'ASSIGNMENT' && m.status === 'EN_CUSTODIA')
      .reduce((s, m) => s + m.quantity, 0);
    const availableQty = Number(product.stock);
    const totalRegistered = availableQty + installedQty + damagedQty + observationQty + assignedActiveQty;

    return sendOk(res, {
      product: serializeProduct(product),
      kpis: {
        totalRegistered,
        availableQty,
        installedQty,
        damagedQty,
        observationQty,
        assignedActiveQty,
      },
      movements,
      purchases,
      installations,
      assignments: movements.filter((m) => m.kind === 'ASSIGNMENT'),
    });
  },
);

const movementSchema = z.object({
  productId: z.string().min(1),
  kind: z.enum(['PURCHASE', 'INSTALLATION', 'ASSIGNMENT', 'DAMAGED', 'OBSERVATION']),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0'),
  unitCost: z.coerce.number().min(0).optional().default(0),
  supplier: z.string().optional().default(''),
  invoiceNo: z.string().optional().default(''),
  clientName: z.string().optional().default(''),
  contractCode: z.string().optional().default(''),
  address: z.string().optional().default(''),
  serialMac: z.string().optional().default(''),
  staffName: z.string().optional().default(''),
  variantName: z.string().optional().default(''),
  notes: z.string().optional().default(''),
  occurredAt: z.string().optional(),
});

inventoryRouter.post(
  '/inventory/history',
  requireAuth,
  requireAnyPermission('inventory.create', 'inventory.update'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const parsed = movementSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const product = await prisma.inventoryProduct.findFirst({
      where: { id: parsed.data.productId, ...tenantScope(tenantId) },
    });
    if (!product) {
      return sendError(res, 404, 'NOT_FOUND', 'Producto no encontrado.');
    }

    const qty = parsed.data.quantity;
    const currentStock = Number(product.stock);
    const isIncoming = parsed.data.kind === 'PURCHASE';

    if (!isIncoming && currentStock < qty) {
      return sendError(res, 400, 'INSUFFICIENT_STOCK', `Stock insuficiente (disponible: ${currentStock}).`);
    }

    const unitCost = parsed.data.unitCost || Number(product.purchasePrice);
    const totalCost = qty * unitCost;
    const nextStock = isIncoming ? currentStock + qty : Math.max(0, currentStock - qty);
    const occurredAt = parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : new Date();

    const movement = await prisma.$transaction(async (tx) => {
      const created = await tx.inventoryMovement.create({
        data: {
          tenantId,
          productId: product.id,
          kind: parsed.data.kind,
          quantity: qty,
          unitCost,
          totalCost,
          status: parsed.data.kind === 'ASSIGNMENT' ? 'EN_CUSTODIA' : 'COMPLETADO',
          supplier: parsed.data.supplier.trim(),
          invoiceNo: parsed.data.invoiceNo.trim(),
          clientName: parsed.data.clientName.trim(),
          contractCode: parsed.data.contractCode.trim(),
          address: parsed.data.address.trim(),
          serialMac: parsed.data.serialMac.trim(),
          staffName: parsed.data.staffName.trim(),
          variantName: parsed.data.variantName.trim(),
          notes: parsed.data.notes.trim(),
          occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
        },
      });

      await tx.inventoryProduct.update({
        where: { id: product.id },
        data: {
          stock: nextStock,
          status: computeStatus(nextStock, Number(product.minStock), product.status),
        },
      });

      return created;
    });

    return sendOk(res, { movement: serializeMovement(movement) }, undefined, 201);
  },
);

inventoryRouter.post(
  '/inventory/history/:id/return',
  requireAuth,
  requireAnyPermission('inventory.update', 'inventory.create', 'inventory.assign'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const id = String(req.params.id);

    const existing = await prisma.inventoryMovement.findFirst({
      where: { id, ...tenantScope(tenantId), kind: 'ASSIGNMENT' },
      include: { product: true },
    });
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Asignación no encontrada.');
    }
    if (existing.status === 'DEVUELTO') {
      return sendError(res, 400, 'ALREADY_RETURNED', 'Esta asignación ya fue devuelta a stock.');
    }

    const qty = Number(existing.quantity);
    const nextStock = Number(existing.product.stock) + qty;

    await prisma.$transaction(async (tx) => {
      await tx.inventoryMovement.update({ where: { id: existing.id }, data: { status: 'DEVUELTO' } });
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          productId: existing.productId,
          kind: 'RETURN',
          quantity: qty,
          status: 'COMPLETADO',
          staffName: existing.staffName,
          variantName: existing.variantName,
          notes: `Devolución a stock de asignación (${existing.staffName || 'Personal'})`,
          occurredAt: new Date(),
        },
      });
      await tx.inventoryProduct.update({
        where: { id: existing.productId },
        data: {
          stock: nextStock,
          status: computeStatus(nextStock, Number(existing.product.minStock), existing.product.status),
        },
      });
    });

    emitBackpackUpdate(tenantId, { action: 'return', productId: existing.productId });
    return sendOk(res, { returned: true });
  },
);

// ──────────────────────────────────────────────────────────────
// MOCHILA Y ASIGNACIÓN / DESASIGNACIÓN / TRANSFERENCIA
// ──────────────────────────────────────────────────────────────
inventoryRouter.get('/inventory/my-backpack', requireAuth, async (req, res) => {
  const auth = req.auth!;
  const backpacks = await computeBackpacks(auth.tenantId, auth.sub);
  return sendOk(res, {
    backpack: backpacks[0] || null,
    backpacks,
  });
});

inventoryRouter.get(
  '/inventory/backpack',
  requireAuth,
  requireAnyPermission(
    'backpack.read',
    'backpack.read_all',
    'inventory.read',
    'inventory.assign',
    'installations.read',
  ),
  async (req, res) => {
    const auth = req.auth!;
    const hasPerm = (key: string) => auth.roleSlug === 'superadmin' || auth.permissions.includes(key);
    const canViewAll = hasPerm('backpack.read_all') || hasPerm('inventory.read') || hasPerm('inventory.assign');

    const requestedUserId = String(req.query.userId ?? '').trim();
    const filterUserId = canViewAll ? requestedUserId || undefined : auth.sub;

    const backpacks = await computeBackpacks(auth.tenantId, filterUserId);
    return sendOk(res, {
      canViewAll,
      canAssign: hasPerm('inventory.assign') || hasPerm('inventory.update') || hasPerm('inventory.create'),
      backpacks,
    });
  },
);

const assignSchema = z.object({
  userId: z.string().min(1, 'Selecciona un usuario'),
  productId: z.string().min(1, 'Selecciona un producto'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0'),
  serialMac: z.string().optional().default(''),
  variantName: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});

inventoryRouter.post(
  '/inventory/assign',
  requireAuth,
  requireAnyPermission('inventory.assign', 'inventory.update', 'inventory.create'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const parsed = assignSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const { userId, productId, quantity, serialMac, variantName, notes } = parsed.data;
    const [targetUser, product] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { id: true, fullName: true } }),
      prisma.inventoryProduct.findFirst({ where: { id: productId, ...tenantScope(tenantId) } }),
    ]);

    if (!targetUser) return sendError(res, 404, 'NOT_FOUND', 'Usuario no encontrado.');
    if (!product) return sendError(res, 404, 'NOT_FOUND', 'Producto no encontrado.');

    const currentStock = Number(product.stock) || 0;
    if (quantity > currentStock) {
      return sendError(
        res,
        400,
        'INSUFFICIENT_STOCK',
        `Stock insuficiente en almacén. Disponible: ${currentStock} ${product.unit}`,
      );
    }

    let updatedVariants: any[] | null = null;
    if (product.productType === 'EPP' && variantName.trim() && Array.isArray(product.variants)) {
      updatedVariants = (product.variants as any[]).map((v) => {
        if (String(v?.name || '').trim().toLowerCase() === variantName.trim().toLowerCase()) {
          return { ...v, qty: Math.max(0, (Number(v.qty) || 0) - quantity) };
        }
        return v;
      });
    }

    const unitCost = Number(product.purchasePrice) || 0;
    const nextStock = Math.round((currentStock - quantity) * 100) / 100;

    const movement = await prisma.$transaction(async (tx) => {
      const created = await tx.inventoryMovement.create({
        data: {
          tenantId,
          productId: product.id,
          kind: 'ASSIGNMENT',
          quantity,
          unitCost,
          totalCost: Math.round(quantity * unitCost * 100) / 100,
          status: 'EN_CUSTODIA',
          staffName: targetUser.fullName,
          serialMac: serialMac.trim(),
          variantName: variantName.trim(),
          notes: buildUidTag(targetUser.id, notes.trim() || `Asignado a mochila de ${targetUser.fullName}`),
          occurredAt: new Date(),
        },
      });

      await tx.inventoryProduct.update({
        where: { id: product.id },
        data: {
          stock: nextStock,
          status: computeStatus(nextStock, Number(product.minStock), product.status),
          ...(updatedVariants ? { variants: updatedVariants } : {}),
        },
      });

      return created;
    });

    emitBackpackUpdate(tenantId, { action: 'assign', userId: targetUser.id, productId: product.id });
    return sendOk(res, { movement: serializeMovement(movement) }, undefined, 201);
  },
);

const unassignSchema = z.object({
  userId: z.string().min(1, 'Selecciona un usuario'),
  productId: z.string().min(1, 'Selecciona un producto'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0'),
  serialMac: z.string().optional().default(''),
  variantName: z.string().optional().default(''),
  condition: z.enum(['BUENO', 'DANADO', 'EXTRAVIADO']).default('BUENO'),
  notes: z.string().optional().default(''),
});

inventoryRouter.post(
  '/inventory/unassign',
  requireAuth,
  requireAnyPermission('inventory.assign', 'inventory.update', 'inventory.create'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const parsed = unassignSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const { userId, productId, quantity, serialMac, variantName, condition, notes } = parsed.data;
    const [targetUser, product, summaries] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { id: true, fullName: true } }),
      prisma.inventoryProduct.findFirst({ where: { id: productId, ...tenantScope(tenantId) } }),
      computeBackpacks(tenantId, userId),
    ]);

    if (!targetUser || !product) {
      return sendError(res, 404, 'NOT_FOUND', 'Usuario o producto no encontrado.');
    }

    const normVar = variantName.trim().toLowerCase();
    const normSer = serialMac.trim().toLowerCase();
    const heldItem = summaries[0]?.items.find(
      (i) =>
        i.productId === productId &&
        i.variantName.trim().toLowerCase() === normVar &&
        i.serialMac.trim().toLowerCase() === normSer,
    );

    if (!heldItem || heldItem.quantity < quantity) {
      return sendError(
        res,
        400,
        'INSUFFICIENT_BACKPACK',
        `El usuario solo tiene ${heldItem?.quantity ?? 0} disponible(s) en su mochila.`,
      );
    }

    const returnToStock = condition === 'BUENO';
    const unitCost = heldItem.unitCost || Number(product.purchasePrice) || 0;
    const nextStock = returnToStock
      ? Math.round((Number(product.stock) + quantity) * 100) / 100
      : Number(product.stock);

    let updatedVariants: any[] | null = null;
    if (returnToStock && product.productType === 'EPP' && variantName.trim() && Array.isArray(product.variants)) {
      updatedVariants = (product.variants as any[]).map((v) => {
        if (String(v?.name || '').trim().toLowerCase() === normVar) {
          return { ...v, qty: (Number(v.qty) || 0) + quantity };
        }
        return v;
      });
    }

    const conditionLabel =
      condition === 'BUENO'
        ? 'Devuelto en buen estado al almacén'
        : condition === 'DANADO'
        ? 'Retirado por daño / defecto'
        : 'Reportado como extraviado';

    const movement = await prisma.$transaction(async (tx) => {
      const created = await tx.inventoryMovement.create({
        data: {
          tenantId,
          productId: product.id,
          kind: returnToStock ? 'RETURN' : 'DAMAGED',
          quantity,
          unitCost,
          totalCost: Math.round(quantity * unitCost * 100) / 100,
          status: 'COMPLETADO',
          staffName: targetUser.fullName,
          serialMac: serialMac.trim(),
          variantName: variantName.trim(),
          notes: buildUidTag(targetUser.id, `${conditionLabel}${notes.trim() ? ` · ${notes.trim()}` : ''}`),
          occurredAt: new Date(),
        },
      });

      if (returnToStock) {
        await tx.inventoryProduct.update({
          where: { id: product.id },
          data: {
            stock: nextStock,
            status: computeStatus(nextStock, Number(product.minStock), product.status),
            ...(updatedVariants ? { variants: updatedVariants } : {}),
          },
        });
      }

      return created;
    });

    emitBackpackUpdate(tenantId, { action: 'unassign', userId: targetUser.id, productId: product.id });
    return sendOk(res, { movement: serializeMovement(movement) }, undefined, 201);
  },
);

const transferSchema = z.object({
  fromUserId: z.string().min(1, 'Selecciona el usuario origen'),
  toUserId: z.string().min(1, 'Selecciona el usuario destino'),
  productId: z.string().min(1, 'Selecciona un producto'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0'),
  serialMac: z.string().optional().default(''),
  variantName: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});

inventoryRouter.post(
  '/inventory/transfer',
  requireAuth,
  requireAnyPermission('inventory.assign', 'inventory.update', 'inventory.create'),
  async (req, res) => {
    const tenantId = req.auth!.tenantId;
    const parsed = transferSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const { fromUserId, toUserId, productId, quantity, serialMac, variantName, notes } = parsed.data;
    if (fromUserId === toUserId) {
      return sendError(res, 400, 'INVALID_TRANSFER', 'El usuario origen y destino deben ser distintos.');
    }

    const [fromUser, toUser, product, summaries] = await Promise.all([
      prisma.user.findUnique({ where: { id: fromUserId }, select: { id: true, fullName: true } }),
      prisma.user.findUnique({ where: { id: toUserId }, select: { id: true, fullName: true } }),
      prisma.inventoryProduct.findFirst({ where: { id: productId, ...tenantScope(tenantId) } }),
      computeBackpacks(tenantId, fromUserId),
    ]);

    if (!fromUser || !toUser || !product) {
      return sendError(res, 404, 'NOT_FOUND', 'Usuario o producto no encontrado.');
    }

    const normVar = variantName.trim().toLowerCase();
    const normSer = serialMac.trim().toLowerCase();
    const heldItem = summaries[0]?.items.find(
      (i) =>
        i.productId === productId &&
        i.variantName.trim().toLowerCase() === normVar &&
        i.serialMac.trim().toLowerCase() === normSer,
    );

    if (!heldItem || heldItem.quantity < quantity) {
      return sendError(
        res,
        400,
        'INSUFFICIENT_BACKPACK',
        `${fromUser.fullName} solo tiene ${heldItem?.quantity ?? 0} disponible(s) en su mochila.`,
      );
    }

    const unitCost = heldItem.unitCost || Number(product.purchasePrice) || 0;
    const totalCost = Math.round(quantity * unitCost * 100) / 100;
    const now = new Date();
    const extraNote = notes.trim() ? ` · ${notes.trim()}` : '';

    await prisma.$transaction(async (tx) => {
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          productId: product.id,
          kind: 'RETURN',
          quantity,
          unitCost,
          totalCost,
          status: 'TRANSFERIDO',
          staffName: fromUser.fullName,
          serialMac: serialMac.trim(),
          variantName: variantName.trim(),
          notes: buildUidTag(fromUser.id, `[TRANSFER_OUT→${toUser.id}] Transferido a ${toUser.fullName}${extraNote}`),
          occurredAt: now,
        },
      });

      await tx.inventoryMovement.create({
        data: {
          tenantId,
          productId: product.id,
          kind: 'ASSIGNMENT',
          quantity,
          unitCost,
          totalCost,
          status: 'EN_CUSTODIA',
          staffName: toUser.fullName,
          serialMac: serialMac.trim(),
          variantName: variantName.trim(),
          notes: buildUidTag(toUser.id, `[TRANSFER_IN←${fromUser.id}] Recibido desde ${fromUser.fullName}${extraNote}`),
          occurredAt: now,
        },
      });
    });

    emitBackpackUpdate(tenantId, { action: 'transfer', userId: toUser.id, productId: product.id });
    return sendOk(res, { transferred: true }, undefined, 201);
  },
);

// Scrape product metadata from URL
const fetchUrlSchema = z.object({
  url: z.string().url('Ingresa una URL válida (https://...)'),
});

inventoryRouter.post(
  '/inventory/fetch-url',
  requireAuth,
  requireAnyPermission('inventory.create', 'inventory.update'),
  async (req, res) => {
    const parsed = fetchUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'URL inválida');
    }

    try {
      const result = await scrapeProductUrl(parsed.data.url);
      return sendOk(res, result);
    } catch (err) {
      return sendError(
        res,
        422,
        'SCRAPE_FAILED',
        err instanceof Error && err.name === 'AbortError'
          ? 'Tiempo de espera agotado al leer la URL.'
          : err instanceof Error
          ? err.message
          : 'No se pudo obtener información desde esa URL.',
      );
    }
  },
);
