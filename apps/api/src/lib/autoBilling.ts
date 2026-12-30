import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { logger } from './logger.js';

function currentPeriodLabel(date: Date): string {
  try {
    const raw = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(date);
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }
}

async function generateReceiptCode(tenantId: string | null): Promise<string> {
  const count = await prisma.receipt.count({
    where: tenantId ? { tenantId } : {},
  });
  let seq = count + 1;
  for (let i = 0; i < 30; i++) {
    const candidate = `REC-${String(seq).padStart(4, '0')}`;
    const exists = await prisma.receipt.findFirst({
      where: { ...(tenantId ? { tenantId } : {}), code: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
    seq += 1;
  }
  return `REC-${Date.now().toString().slice(-6)}`;
}

export async function runAutoBillingSweep(now = new Date()): Promise<number> {
  const todayDay = now.getDate();
  const periodLabel = currentPeriodLabel(now);

  try {
    const candidates = await prisma.customer.findMany({
      where: {
        status: 'ACTIVE',
        autoBillingEnabled: true,
        billingDay: todayDay,
        serviceId: { not: null },
      },
      include: {
        service: true,
      },
    });

    if (candidates.length === 0) return 0;

    // Pre-fetch existing receipts for this period in a single query (eliminates N+1)
    const candidateIds = candidates.map((c) => c.id);
    const existingReceipts = await prisma.receipt.findMany({
      where: {
        customerId: { in: candidateIds },
        periodLabel,
        status: { not: 'VOID' },
      },
      select: { customerId: true },
    });
    const existingSet = new Set(existingReceipts.map((r) => r.customerId));

    const pendingCustomers = candidates.filter((c) => c.service && !existingSet.has(c.id));
    if (pendingCustomers.length === 0) return 0;

    // Pre-fetch base receipt counts per distinct tenant
    const tenantKeys = Array.from(new Set(pendingCustomers.map((c) => c.tenantId ?? '__null__')));
    const tenantSeqMap = new Map<string, number>();
    await Promise.all(
      tenantKeys.map(async (key) => {
        const tId = key === '__null__' ? null : key;
        const count = await prisma.receipt.count({ where: tId ? { tenantId: tId } : {} });
        tenantSeqMap.set(key, count);
      }),
    );

    const rowsToCreate = [];
    for (const customer of pendingCustomers) {
      if (!customer.service) continue;
      const totalCents = customer.service.priceCents ?? 0;
      const igvRate = 18;
      const subtotalCents = Math.round(totalCents / (1 + igvRate / 100));
      const igvCents = totalCents - subtotalCents;

      const dueDate = new Date(now);
      dueDate.setDate(dueDate.getDate() + (customer.billingDueDays || 15));

      const downloadMaxMbps = customer.service.downloadMbps ?? null;
      const uploadMaxMbps = customer.service.uploadMbps ?? null;

      const tKey = customer.tenantId ?? '__null__';
      const nextSeq = (tenantSeqMap.get(tKey) ?? 0) + 1;
      tenantSeqMap.set(tKey, nextSeq);
      const code = `REC-${String(nextSeq).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const shareToken = crypto.randomBytes(16).toString('base64url');

      rowsToCreate.push({
        tenantId: customer.tenantId,
        customerId: customer.id,
        serviceId: customer.service.id,
        code,
        shareToken,
        periodLabel,
        issuedAt: now,
        dueDate,
        status: 'PENDING',
        currency: customer.service.currency || 'PEN',
        igvRate,
        subtotalCents,
        igvCents,
        totalCents,
        items: [
          {
            description: `Servicio Internet Fijo — Plan ${customer.service.name}`,
            quantity: 1,
            unitPriceCents: totalCents,
            totalCents,
          },
        ],
        technicalDetails: {
          planName: customer.service.name,
          technology: 'FTTH',
          downloadLabel: 'Ilimitada',
          billingCycleDays: 30,
          downloadMaxMbps,
          downloadMinMbps: downloadMaxMbps !== null ? Math.round(downloadMaxMbps * 0.7) : null,
          uploadMaxMbps,
          uploadMinMbps: uploadMaxMbps !== null ? Math.round(uploadMaxMbps * 0.7) : null,
          guaranteedPercent: 70,
          equipmentPolicy:
            'Los equipos (ONT/router) son propiedad del proveedor en calidad de comodato. Deben devolverse dentro de los 15 días calendario de finalizado el contrato.',
        },
        notes: 'Recibo emitido automáticamente según la fecha programada del cliente.',
      });
    }

    const result = await prisma.receipt.createMany({
      data: rowsToCreate,
      skipDuplicates: true,
    });
    const createdCount = result.count;

    if (createdCount > 0) {
      logger.info({ createdCount, periodLabel }, 'Auto-billing generated scheduled receipts');
    }
    return createdCount;
  } catch (err) {
    logger.warn({ err }, 'Auto-billing sweep skipped due to error');
    return 0;
  }
}

export function startAutoBillingScheduler() {
  // Initial check 10s after boot, then every hour
  const initialTimer = setTimeout(() => {
    void runAutoBillingSweep();
  }, 10_000);
  initialTimer.unref?.();

  const interval = setInterval(() => {
    void runAutoBillingSweep();
  }, 60 * 60 * 1000);
  interval.unref?.();
}
