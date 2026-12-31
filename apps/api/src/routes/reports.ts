import { Router } from 'express';
import { z } from 'zod';
import { InstallationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireStaffAuth } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

export const reportsRouter = Router();
reportsRouter.use(requireStaffAuth);

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const periodQuerySchema = z.object({
  mode: z.enum(['month', 'year', 'range']).default('month'),
  year: z.coerce.number().int().min(2020).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  status: z.string().optional(),
  search: z.string().optional(),
  billingDay: z.coerce.number().int().min(1).max(31).optional(),
});

function formatDayKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatMonthKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function resolvePeriodBounds(q: z.infer<typeof periodQuerySchema>) {
  const now = new Date();
  const year = q.year ?? now.getUTCFullYear();
  const month = q.month ?? now.getUTCMonth() + 1;

  if (q.mode === 'year') {
    const start = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    const keys = Array.from({ length: 12 }, (_, i) => ({
      dateKey: `${year}-${String(i + 1).padStart(2, '0')}`,
      label: MONTH_SHORT[i],
    }));
    return {
      mode: 'year' as const,
      year,
      month,
      start,
      end,
      bucketMode: 'month' as const,
      keys,
      label: `Año ${year}`,
    };
  }

  if (q.mode === 'range' && q.startDate && q.endDate) {
    const s = new Date(`${q.startDate}T00:00:00.000Z`);
    const e = new Date(`${q.endDate}T23:59:59.999Z`);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && s <= e) {
      const diffDays = Math.max(1, Math.ceil((e.getTime() - s.getTime()) / 86_400_000));
      if (diffDays > 62) {
        // Group by month for long ranges
        const keys: Array<{ dateKey: string; label: string }> = [];
        const cursor = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1));
        const limit = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), 1));
        while (cursor <= limit && keys.length < 36) {
          keys.push({
            dateKey: formatMonthKey(cursor),
            label: `${MONTH_SHORT[cursor.getUTCMonth()]} ${String(cursor.getUTCFullYear()).slice(-2)}`,
          });
          cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        }
        return {
          mode: 'range' as const,
          year: s.getUTCFullYear(),
          month: s.getUTCMonth() + 1,
          start: s,
          end: e,
          bucketMode: 'month' as const,
          keys,
          label: `${q.startDate} → ${q.endDate}`,
        };
      }
      const keys: Array<{ dateKey: string; label: string }> = [];
      for (let i = 0; i < diffDays && i < 65; i += 1) {
        const d = new Date(s.getTime() + i * 86_400_000);
        keys.push({
          dateKey: formatDayKey(d),
          label: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`,
        });
      }
      return {
        mode: 'range' as const,
        year: s.getUTCFullYear(),
        month: s.getUTCMonth() + 1,
        start: s,
        end: e,
        bucketMode: 'day' as const,
        keys,
        label: `${q.startDate} → ${q.endDate}`,
      };
    }
  }

  // Default: month mode
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, month - 1, daysInMonth, 23, 59, 59, 999));
  const keys = Array.from({ length: daysInMonth }, (_, i) => ({
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`,
    label: String(i + 1),
  }));
  return {
    mode: 'month' as const,
    year,
    month,
    start,
    end,
    bucketMode: 'day' as const,
    keys,
    label: `${MONTH_NAMES[month - 1]} ${year}`,
  };
}

reportsRouter.get('/financial', async (req, res) => {
  const parsed = periodQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Parámetros de reporte inválidos.');
  }

  const q = parsed.data;
  const tenantId = req.auth?.tenantId ?? null;
  const tenantWhere = tenantId ? { tenantId } : {};
  const bounds = resolvePeriodBounds(q);
  const statusFilter = q.status && q.status !== 'ALL' ? q.status.toUpperCase() : null;
  const search = q.search?.trim() || '';

  try {
    const [receiptsRaw, companySettings, activeService] = await Promise.all([
      prisma.receipt.findMany({
        where: {
          ...tenantWhere,
          issuedAt: { gte: bounds.start, lte: bounds.end },
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(q.billingDay ? { customer: { billingDay: q.billingDay } } : {}),
          ...(search
            ? {
                OR: [
                  { code: { contains: search, mode: 'insensitive' } },
                  { periodLabel: { contains: search, mode: 'insensitive' } },
                  { customer: { fullName: { contains: search, mode: 'insensitive' } } },
                  { customer: { documentNumber: { contains: search, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        orderBy: { issuedAt: 'desc' },
        include: {
          customer: {
            select: {
              id: true,
              code: true,
              fullName: true,
              documentNumber: true,
              billingDay: true,
            },
          },
          service: {
            select: { id: true, name: true, currency: true },
          },
        },
      }),
      prisma.companySettings.findFirst({ select: { currency: true } }),
      prisma.service.findFirst({
        where: { ...tenantWhere, status: 'ACTIVE' },
        select: { currency: true },
      }),
    ]);

    const currency =
      receiptsRaw.find((r) => r.currency)?.currency ??
      activeService?.currency ??
      companySettings?.currency ??
      'PEN';

    const bucketMap = new Map<
      string,
      { paidCents: number; pendingCents: number; overdueCents: number }
    >();
    for (const k of bounds.keys) {
      bucketMap.set(k.dateKey, { paidCents: 0, pendingCents: 0, overdueCents: 0 });
    }

    let totalCents = 0;
    let paidCents = 0;
    let pendingCents = 0;
    let overdueCents = 0;
    let voidCents = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let overdueCount = 0;
    let voidCount = 0;

    const serviceAgg = new Map<string, { name: string; paidCents: number; pendingCents: number; count: number }>();

    for (const r of receiptsRaw) {
      const key =
        bounds.bucketMode === 'month' ? formatMonthKey(r.issuedAt) : formatDayKey(r.issuedAt);
      const bucket = bucketMap.get(key);

      if (r.status === 'VOID') {
        voidCents += r.totalCents;
        voidCount += 1;
        continue;
      }

      totalCents += r.totalCents;
      if (r.status === 'PAID') {
        paidCents += r.totalCents;
        paidCount += 1;
        if (bucket) bucket.paidCents += r.totalCents;
      } else if (r.status === 'OVERDUE') {
        overdueCents += r.totalCents;
        overdueCount += 1;
        if (bucket) bucket.overdueCents += r.totalCents;
      } else {
        pendingCents += r.totalCents;
        pendingCount += 1;
        if (bucket) bucket.pendingCents += r.totalCents;
      }

      const svcKey = r.service?.id ?? 'unassigned';
      const svcName = r.service?.name ?? 'Sin plan asignado';
      const entry = serviceAgg.get(svcKey) ?? {
        name: svcName,
        paidCents: 0,
        pendingCents: 0,
        count: 0,
      };
      entry.count += 1;
      if (r.status === 'PAID') entry.paidCents += r.totalCents;
      else entry.pendingCents += r.totalCents;
      serviceAgg.set(svcKey, entry);
    }

    const collectionRate = totalCents > 0 ? Math.round((paidCents / totalCents) * 100) : 0;

    return sendOk(res, {
      currency,
      period: {
        mode: bounds.mode,
        year: bounds.year,
        month: bounds.month,
        startDate: formatDayKey(bounds.start),
        endDate: formatDayKey(bounds.end),
        label: bounds.label,
      },
      summary: {
        totalCents,
        paidCents,
        pendingCents,
        overdueCents,
        voidCents,
        receiptsCount: receiptsRaw.length,
        paidCount,
        pendingCount,
        overdueCount,
        voidCount,
        collectionRate,
      },
      series: bounds.keys.map((k) => ({
        dateKey: k.dateKey,
        label: k.label,
        ...(bucketMap.get(k.dateKey) ?? { paidCents: 0, pendingCents: 0, overdueCents: 0 }),
      })),
      byService: Array.from(serviceAgg.values())
        .sort((a, b) => b.paidCents + b.pendingCents - (a.paidCents + a.pendingCents))
        .slice(0, 6),
      receipts: receiptsRaw.slice(0, 150).map((r) => ({
        id: r.id,
        code: r.code,
        periodLabel: r.periodLabel,
        status: r.status,
        currency: r.currency,
        totalCents: r.totalCents,
        issuedAt: r.issuedAt.toISOString(),
        dueDate: r.dueDate.toISOString(),
        paidAt: r.paidAt ? r.paidAt.toISOString() : null,
        customerName: r.customer?.fullName ?? '—',
        customerDoc: r.customer?.documentNumber ?? null,
        billingDay: r.customer?.billingDay ?? null,
        serviceName: r.service?.name ?? '—',
      })),
    });
  } catch (err) {
    console.error('[reports] Error generating financial report:', err);
    return sendError(res, 500, 'INTERNAL_ERROR', 'No se pudo generar el reporte financiero.');
  }
});

reportsRouter.get('/installations', async (req, res) => {
  const parsed = periodQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Parámetros de reporte inválidos.');
  }

  const q = parsed.data;
  const tenantId = req.auth?.tenantId ?? null;
  const tenantWhere = tenantId ? { tenantId } : {};
  const bounds = resolvePeriodBounds(q);
  const statusFilterRaw = q.status && q.status !== 'ALL' ? q.status.toUpperCase() : null;
  const validStatuses = Object.values(InstallationStatus) as string[];
  const statusFilter =
    statusFilterRaw && validStatuses.includes(statusFilterRaw)
      ? (statusFilterRaw as InstallationStatus)
      : null;
  const search = q.search?.trim() || '';

  try {
    const records = await prisma.installationRecord.findMany({
      where: {
        ...tenantWhere,
        createdAt: { gte: bounds.start, lte: bounds.end },
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search
          ? {
              OR: [
                { customer: { fullName: { contains: search, mode: 'insensitive' } } },
                { technicianName: { contains: search, mode: 'insensitive' } },
                { code: { contains: search, mode: 'insensitive' } },
                { address: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        technicianName: true,
        address: true,
        status: true,
        createdAt: true,
        installedAt: true,
        customer: {
          select: { fullName: true },
        },
      },
    });

    const bucketMap = new Map<
      string,
      { completed: number; inProgress: number; scheduled: number }
    >();
    for (const k of bounds.keys) {
      bucketMap.set(k.dateKey, { completed: 0, inProgress: 0, scheduled: 0 });
    }

    let completed = 0;
    let inProgress = 0;
    let scheduled = 0;
    let cancelled = 0;

    for (const inst of records) {
      const key =
        bounds.bucketMode === 'month' ? formatMonthKey(inst.createdAt) : formatDayKey(inst.createdAt);
      const bucket = bucketMap.get(key);

      if (inst.status === 'COMPLETED' || inst.status === 'INSTALLED') {
        completed += 1;
        if (bucket) bucket.completed += 1;
      } else if (inst.status === 'IN_PROGRESS') {
        inProgress += 1;
        if (bucket) bucket.inProgress += 1;
      } else if (inst.status === 'CANCELLED') {
        cancelled += 1;
      } else {
        scheduled += 1;
        if (bucket) bucket.scheduled += 1;
      }
    }

    return sendOk(res, {
      period: {
        mode: bounds.mode,
        year: bounds.year,
        month: bounds.month,
        startDate: formatDayKey(bounds.start),
        endDate: formatDayKey(bounds.end),
        label: bounds.label,
      },
      summary: {
        total: records.length,
        completed,
        inProgress,
        scheduled,
        cancelled,
        completionRate: records.length > 0 ? Math.round((completed / records.length) * 100) : 0,
      },
      series: bounds.keys.map((k) => ({
        dateKey: k.dateKey,
        label: k.label,
        ...(bucketMap.get(k.dateKey) ?? { completed: 0, inProgress: 0, scheduled: 0 }),
      })),
      items: records.slice(0, 150).map((r) => ({
        id: r.id,
        code: r.code ?? '—',
        customerName: r.customer?.fullName ?? '—',
        technicianName: r.technicianName || 'Sin asignar',
        address: r.address || '—',
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        scheduledAt: r.installedAt ? r.installedAt.toISOString() : null,
      })),
    });
  } catch (err) {
    console.error('[reports] Error generating installations report:', err);
    return sendError(res, 500, 'INTERNAL_ERROR', 'No se pudo generar el reporte de instalaciones.');
  }
});
