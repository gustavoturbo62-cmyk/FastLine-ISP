import { Router } from 'express';
import { z } from 'zod';
import type {
  DashboardChannelCount,
  DashboardMetricsResponse,
  DashboardRange,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { requirePermission, requireStaffAuth } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireStaffAuth);
dashboardRouter.use(requirePermission('dashboard.read'));

const rangeSchema = z.enum(['7d', '30d', '90d', '12m']).default('30d');

const CACHE_TTL_MS = 45_000;
const metricsCache = new Map<string, { expiresAt: number; data: DashboardMetricsResponse }>();

function calcDelta(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function formatDayKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMonthKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

const MONTH_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function buildBuckets(range: DashboardRange, now: Date): {
  startDate: Date;
  prevStartDate: Date;
  prevEndDate: Date;
  keys: { dateKey: string; label: string }[];
  mode: 'day' | 'month';
} {
  if (range === '12m') {
    const keys: { dateKey: string; label: string }[] = [];
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    for (let i = 0; i < 12; i += 1) {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      keys.push({
        dateKey: formatMonthKey(d),
        label: `${MONTH_LABELS[d.getUTCMonth()]}`,
      });
    }
    const prevStart = new Date(Date.UTC(start.getUTCFullYear() - 1, start.getUTCMonth(), 1));
    return {
      startDate: start,
      prevStartDate: prevStart,
      prevEndDate: start,
      keys,
      mode: 'month',
    };
  }

  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const endDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(endDay.getTime() - (days - 1) * 86_400_000);
  const prevStart = new Date(start.getTime() - days * 86_400_000);

  const keys: { dateKey: string; label: string }[] = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const dayNum = d.getUTCDate();
    const mon = MONTH_LABELS[d.getUTCMonth()];
    keys.push({
      dateKey: formatDayKey(d),
      label: days === 7 ? `${dayNum} ${mon}` : `${dayNum}/${d.getUTCMonth() + 1}`,
    });
  }

  return {
    startDate: start,
    prevStartDate: prevStart,
    prevEndDate: start,
    keys,
    mode: 'day',
  };
}

dashboardRouter.get('/metrics', async (req, res) => {
  const parsed = rangeSchema.safeParse(req.query.range);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Rango inválido. Usa 7d, 30d, 90d o 12m.');
  }

  const range = parsed.data;
  const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
  const tenantId = req.auth?.tenantId ?? null;
  const cacheKey = `${tenantId ?? 'global'}:${range}`;

  const cached = metricsCache.get(cacheKey);
  if (!fresh && cached && cached.expiresAt > Date.now()) {
    return sendOk(res, cached.data);
  }

  try {
    const now = new Date();
    const { startDate, prevStartDate, prevEndDate, keys, mode } = buildBuckets(range, now);
    const tenantWhere = tenantId ? { tenantId } : {};

    const [
      customersByStatusRows,
      customersNewCurrent,
      customersNewPrev,
      receiptsCurrent,
      receiptsPrevPaidAgg,
      receiptsAllOpenAgg,
      installationsCurrent,
      installationsPrevCompleted,
      conversationsCurrent,
      conversationsPrevOpen,
      ftthNodesByStatus,
      ftthPortsByStatus,
      companySettings,
      servicesAll,
      activeCustomersWithService,
      inventoryByStatus,
      backpackPendingRequests,
      mailAccountsTotal,
      mailUnreadCount,
      apiConnectionsAll,
      usersTotal,
      usersActive,
      lastBackup,
    ] = await Promise.all([
      prisma.customer.groupBy({
        by: ['status'],
        where: tenantWhere,
        _count: { _all: true },
      }),
      prisma.customer.count({
        where: { ...tenantWhere, createdAt: { gte: startDate } },
      }),
      prisma.customer.count({
        where: { ...tenantWhere, createdAt: { gte: prevStartDate, lt: prevEndDate } },
      }),
      prisma.receipt.findMany({
        where: {
          ...tenantWhere,
          issuedAt: { gte: startDate },
          status: { not: 'VOID' },
        },
        select: {
          issuedAt: true,
          status: true,
          totalCents: true,
          currency: true,
        },
      }),
      prisma.receipt.aggregate({
        where: {
          ...tenantWhere,
          status: 'PAID',
          issuedAt: { gte: prevStartDate, lt: prevEndDate },
        },
        _sum: { totalCents: true },
      }),
      prisma.receipt.groupBy({
        by: ['status'],
        where: {
          ...tenantWhere,
          status: { in: ['PENDING', 'OVERDUE'] },
        },
        _sum: { totalCents: true },
      }),
      prisma.installationRecord.findMany({
        where: {
          ...tenantWhere,
          createdAt: { gte: startDate },
        },
        select: {
          createdAt: true,
          status: true,
        },
      }),
      prisma.installationRecord.count({
        where: {
          ...tenantWhere,
          status: { in: ['INSTALLED', 'COMPLETED'] },
          createdAt: { gte: prevStartDate, lt: prevEndDate },
        },
      }),
      prisma.conversation.findMany({
        where: {
          ...tenantWhere,
          createdAt: { gte: startDate },
        },
        select: {
          channel: true,
          status: true,
        },
      }),
      prisma.conversation.count({
        where: {
          ...tenantWhere,
          status: { in: ['OPEN', 'PENDING'] },
          createdAt: { gte: prevStartDate, lt: prevEndDate },
        },
      }),
      prisma.ftthNode.groupBy({
        by: ['status'],
        where: tenantWhere,
        _count: { _all: true },
      }),
      prisma.ftthPort.groupBy({
        by: ['status'],
        where: tenantId ? { node: { tenantId } } : {},
        _count: { _all: true },
      }),
      prisma.companySettings.findFirst({
        select: {
          legalName: true,
          tradeName: true,
          taxId: true,
          currency: true,
          locale: true,
        },
      }),
      prisma.service.findMany({
        where: tenantWhere,
        select: { status: true, currency: true },
      }),
      prisma.customer.findMany({
        where: { ...tenantWhere, status: 'ACTIVE', serviceId: { not: null } },
        select: {
          service: {
            select: { priceCents: true, currency: true },
          },
        },
      }),
      prisma.inventoryProduct.groupBy({
        by: ['status'],
        where: tenantWhere,
        _count: { _all: true },
      }),
      prisma.inventoryRequest.count({
        where: { ...tenantWhere, status: 'PENDIENTE' },
      }),
      prisma.mailAccount.count({
        where: { ...tenantWhere, isEnabled: true },
      }),
      prisma.mailMessage.count({
        where: { ...tenantWhere, isRead: false },
      }),
      prisma.apiConnection.findMany({
        select: { isEnabled: true },
      }),
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.backupLog.findFirst({
        where: tenantWhere,
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, filename: true },
      }),
    ]);

    const customersByStatus = customersByStatusRows.map((row) => ({
      status: row.status,
      count: row._count._all,
    }));
    const customersTotal = customersByStatus.reduce((acc, r) => acc + r.count, 0);
    const customersActive =
      customersByStatus.find((r) => r.status === 'ACTIVE')?.count ?? 0;

    // Revenue buckets
    const revenueMap = new Map<
      string,
      { paidCents: number; pendingCents: number; overdueCents: number }
    >();
    for (const k of keys) {
      revenueMap.set(k.dateKey, { paidCents: 0, pendingCents: 0, overdueCents: 0 });
    }
    let revenuePaidCents = 0;
    for (const r of receiptsCurrent) {
      const key = mode === 'month' ? formatMonthKey(r.issuedAt) : formatDayKey(r.issuedAt);
      const bucket = revenueMap.get(key);
      if (r.status === 'PAID') {
        revenuePaidCents += r.totalCents;
        if (bucket) bucket.paidCents += r.totalCents;
      } else if (r.status === 'OVERDUE') {
        if (bucket) bucket.overdueCents += r.totalCents;
      } else if (r.status === 'PENDING') {
        if (bucket) bucket.pendingCents += r.totalCents;
      }
    }
    const prevPaidCents = receiptsPrevPaidAgg._sum.totalCents ?? 0;
    const revenuePendingCents =
      receiptsAllOpenAgg.find((r) => r.status === 'PENDING')?._sum.totalCents ?? 0;
    const revenueOverdueCents =
      receiptsAllOpenAgg.find((r) => r.status === 'OVERDUE')?._sum.totalCents ?? 0;

    // Installations buckets
    const instMap = new Map<
      string,
      { completed: number; scheduled: number; inProgress: number }
    >();
    for (const k of keys) {
      instMap.set(k.dateKey, { completed: 0, scheduled: 0, inProgress: 0 });
    }
    let installationsCompleted = 0;
    let installationsScheduled = 0;
    let installationsPending = 0;
    for (const inst of installationsCurrent) {
      const key =
        mode === 'month' ? formatMonthKey(inst.createdAt) : formatDayKey(inst.createdAt);
      const bucket = instMap.get(key);
      if (inst.status === 'INSTALLED' || inst.status === 'COMPLETED') {
        installationsCompleted += 1;
        if (bucket) bucket.completed += 1;
      } else if (inst.status === 'SCHEDULED' || inst.status === 'DRAFT') {
        installationsScheduled += 1;
        installationsPending += 1;
        if (bucket) bucket.scheduled += 1;
      } else if (inst.status === 'IN_PROGRESS') {
        installationsPending += 1;
        if (bucket) bucket.inProgress += 1;
      }
    }

    // Conversations breakdown
    const channelMap = new Map<string, DashboardChannelCount>();
    let conversationsOpen = 0;
    for (const c of conversationsCurrent) {
      const existing = channelMap.get(c.channel) ?? {
        channel: c.channel,
        count: 0,
        openCount: 0,
      };
      existing.count += 1;
      if (c.status === 'OPEN' || c.status === 'PENDING') {
        existing.openCount += 1;
        conversationsOpen += 1;
      }
      channelMap.set(c.channel, existing);
    }

    // FTTH summary
    let totalNodes = 0;
    let activeNodes = 0;
    let faultNodes = 0;
    for (const row of ftthNodesByStatus) {
      totalNodes += row._count._all;
      if (row.status === 'ACTIVE') activeNodes += row._count._all;
      if (row.status === 'FAULT') faultNodes += row._count._all;
    }

    let totalPorts = 0;
    let freePorts = 0;
    let occupiedPorts = 0;
    let reservedPorts = 0;
    let faultPorts = 0;
    for (const row of ftthPortsByStatus) {
      totalPorts += row._count._all;
      if (row.status === 'FREE') freePorts += row._count._all;
      if (row.status === 'OCCUPIED') occupiedPorts += row._count._all;
      if (row.status === 'RESERVED') reservedPorts += row._count._all;
      if (row.status === 'FAULT') faultPorts += row._count._all;
    }

    const mrrCents = activeCustomersWithService.reduce(
      (sum, c) => sum + (c.service?.priceCents ?? 0),
      0,
    );
    const servicesTotal = servicesAll.length;
    const servicesActive = servicesAll.filter((s) => s.status === 'ACTIVE').length;
    const serviceCurrency =
      activeCustomersWithService.find((c) => c.service?.currency)?.service?.currency ??
      servicesAll.find((s) => s.currency)?.currency ??
      null;

    let inventoryTotal = 0;
    let inventoryLowStock = 0;
    let inventoryOutOfStock = 0;
    for (const row of inventoryByStatus) {
      inventoryTotal += row._count._all;
      if (row.status === 'Bajo stock') inventoryLowStock += row._count._all;
      if (row.status === 'Agotado') inventoryOutOfStock += row._count._all;
    }

    const apiConnectionsTotal = apiConnectionsAll.length;
    const apiConnectionsEnabled = apiConnectionsAll.filter((a) => a.isEnabled).length;

    const currency =
      receiptsCurrent.find((r) => r.currency)?.currency ??
      serviceCurrency ??
      companySettings?.currency ??
      'PEN';

    const payload: DashboardMetricsResponse = {
      range,
      generatedAt: now.toISOString(),
      currency,
      company: companySettings
        ? {
            tradeName: companySettings.tradeName,
            legalName: companySettings.legalName,
            taxId: companySettings.taxId,
            currency,
            locale: companySettings.locale,
          }
        : undefined,
      kpis: {
        customersActive: {
          value: customersActive,
          previousValue: Math.max(0, customersActive - (customersNewCurrent - customersNewPrev)),
          deltaPercent: calcDelta(customersNewCurrent, customersNewPrev),
        },
        customersTotal,
        revenuePaidCents: {
          value: revenuePaidCents,
          previousValue: prevPaidCents,
          deltaPercent: calcDelta(revenuePaidCents, prevPaidCents),
        },
        revenuePendingCents,
        revenueOverdueCents,
        installationsCompleted: {
          value: installationsCompleted,
          previousValue: installationsPrevCompleted,
          deltaPercent: calcDelta(installationsCompleted, installationsPrevCompleted),
        },
        installationsPending,
        conversationsOpen: {
          value: conversationsOpen,
          previousValue: conversationsPrevOpen,
          deltaPercent: calcDelta(conversationsOpen, conversationsPrevOpen),
        },
        conversationsTotal: conversationsCurrent.length,
      },
      revenueSeries: keys.map((k) => {
        const b = revenueMap.get(k.dateKey) ?? {
          paidCents: 0,
          pendingCents: 0,
          overdueCents: 0,
        };
        return { dateKey: k.dateKey, label: k.label, ...b };
      }),
      installationsSeries: keys.map((k) => {
        const b = instMap.get(k.dateKey) ?? {
          completed: 0,
          scheduled: 0,
          inProgress: 0,
        };
        return { dateKey: k.dateKey, label: k.label, ...b };
      }),
      customersByStatus,
      conversationsByChannel: Array.from(channelMap.values()).sort(
        (a, b) => b.count - a.count,
      ),
      funnel: [
        { key: 'conversations', label: 'Conversaciones', value: conversationsCurrent.length },
        {
          key: 'scheduled',
          label: 'Instalaciones iniciadas',
          value: installationsScheduled + installationsCompleted,
        },
        { key: 'completed', label: 'Instalaciones completadas', value: installationsCompleted },
        { key: 'active_customers', label: 'Clientes activos', value: customersActive },
      ],
      ftth: {
        totalNodes,
        activeNodes,
        faultNodes,
        totalPorts,
        freePorts,
        occupiedPorts,
        reservedPorts,
        faultPorts,
      },
      modules: {
        servicesTotal,
        servicesActive,
        mrrCents,
        inventoryTotal,
        inventoryLowStock,
        inventoryOutOfStock,
        backpackPendingRequests,
        mailAccountsTotal,
        mailUnreadCount,
        apiConnectionsTotal,
        apiConnectionsEnabled,
        usersActive,
        usersTotal,
        lastBackupAt: lastBackup?.createdAt ? lastBackup.createdAt.toISOString() : null,
        lastBackupFilename: lastBackup?.filename ?? null,
      },
    };

    metricsCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: payload,
    });

    return sendOk(res, payload);
  } catch (err) {
    console.error('[dashboard] Error computing metrics:', err);
    return sendError(res, 500, 'INTERNAL_ERROR', 'No se pudieron calcular las métricas.');
  }
});
