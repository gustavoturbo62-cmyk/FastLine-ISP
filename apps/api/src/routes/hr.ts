import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

export interface SpecialDayConfig {
  day: string; // 'LUN' | 'MAR' | 'MIE' | 'JUE' | 'VIE' | 'SAB' | 'DOM'
  shift: string; // '09:00 - 17:00'
  entryTime: string; // '09:00'
}

export interface StaffHrProfile {
  userId: string;
  shareToken: string;
  fullName?: string;
  dni: string;
  area: 'CDS' | 'ADM' | 'VTAS';
  position: string;
  phone: string;
  emergencyContact: string;
  birthDate: string; // YYYY-MM-DD
  baseSalary: number;
  monthlyBonus: number;
  bonusReason: string;
  workModality: string;
  entryTime: string; // HH:mm
  exitTime: string; // HH:mm
  shiftLabel: string;
  workDays: string[]; // ['LUN','MAR','MIE','JUE','VIE','SAB']
  specialDays: SpecialDayConfig[];
  contractType: string;
  hireDate: string; // YYYY-MM-DD
  contractEndDate: string; // YYYY-MM-DD
  pensionRegime: string;
  cuspp?: string;
  vacationDays: number;
  accountStatus: 'ACTIVE' | 'VACATION' | 'LICENSE' | 'INACTIVE';
  updatedAt: string;
}

export interface StaffPaymentRecord {
  id: string;
  userId: string;
  period: string; // '2026-12'
  periodLabel: string; // 'Diciembre de 2026'
  baseSalary: number;
  hoursWorked: number;
  absences: number;
  overtime25: number;
  overtime35: number;
  bonusAmount: number;
  subsidyAmount: number;
  pensionDeduction: number;
  rent5ta: number;
  advanceAmount: number;
  esSaludAmount: number;
  netPay: number;
  status: 'PAID' | 'PENDING';
  paidAt?: string | null;
}

interface HrStoreDoc {
  profiles: Record<string, StaffHrProfile>;
  payments: StaffPaymentRecord[];
}

export function getHrScopeKey(tenantId: string | null | undefined): string {
  return `hr:${tenantId || 'global'}`;
}

export async function loadHrStore(tenantId: string | null | undefined): Promise<HrStoreDoc> {
  const row = await prisma.tenantWorkspaceConfig.findUnique({
    where: { scopeKey: getHrScopeKey(tenantId) },
    select: { messageBadges: true },
  });
  const raw = row?.messageBadges as Partial<HrStoreDoc> | null;
  return {
    profiles: raw?.profiles && typeof raw.profiles === 'object' ? raw.profiles : {},
    payments: Array.isArray(raw?.payments) ? raw.payments : [],
  };
}

export async function saveHrStore(
  tenantId: string | null | undefined,
  doc: HrStoreDoc,
): Promise<void> {
  const scopeKey = getHrScopeKey(tenantId);
  await prisma.tenantWorkspaceConfig.upsert({
    where: { scopeKey },
    create: { scopeKey, messageBadges: doc as object },
    update: { messageBadges: doc as object },
  });
}

export function makeDefaultProfile(userId: string, fullName?: string): StaffHrProfile {
  return {
    userId,
    shareToken: crypto.randomBytes(12).toString('hex'),
    fullName,
    dni: '',
    area: 'ADM',
    position: 'Colaborador',
    phone: '',
    emergencyContact: '',
    birthDate: '',
    baseSalary: 1500,
    monthlyBonus: 0,
    bonusReason: '',
    workModality: 'Tienda / Sede Fija (GPS Móvil)',
    entryTime: '08:00',
    exitTime: '17:00',
    shiftLabel: '08:00 - 17:00',
    workDays: ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'],
    specialDays: [],
    contractType: 'Plazo Fijo (Renovable)',
    hireDate: new Date().toISOString().slice(0, 10),
    contractEndDate: '',
    pensionRegime: 'AFP Integra - Comisión Mixta (11.37%)',
    cuspp: '',
    vacationDays: 15,
    accountStatus: 'ACTIVE',
    updatedAt: new Date().toISOString(),
  };
}

export function calcPensionRate(regime: string): number {
  if (/onp/i.test(regime)) return 0.13;
  if (/11\.37/i.test(regime)) return 0.1137;
  if (/flujo/i.test(regime)) return 0.129;
  if (/mixta/i.test(regime)) return 0.1137;
  return 0.1137;
}

const hrProfileSchema = z.object({
  dni: z.string().max(20).optional().default(''),
  area: z.enum(['CDS', 'ADM', 'VTAS']).optional().default('ADM'),
  position: z.string().max(120).optional().default('Colaborador'),
  phone: z.string().max(40).optional().default(''),
  emergencyContact: z.string().max(120).optional().default(''),
  birthDate: z.string().max(20).optional().default(''),
  baseSalary: z.number().min(0).max(500000).optional().default(0),
  monthlyBonus: z.number().min(0).max(500000).optional().default(0),
  bonusReason: z.string().max(120).optional().default(''),
  workModality: z.string().max(120).optional().default('Tienda / Sede Fija (GPS Móvil)'),
  entryTime: z.string().max(10).optional().default('08:00'),
  exitTime: z.string().max(10).optional().default('17:00'),
  shiftLabel: z.string().max(40).optional().default('08:00 - 17:00'),
  workDays: z.array(z.string()).optional().default(['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']),
  specialDays: z
    .array(
      z.object({
        day: z.string(),
        shift: z.string(),
        entryTime: z.string(),
      }),
    )
    .optional()
    .default([]),
  contractType: z.string().max(100).optional().default('Plazo Fijo (Renovable)'),
  hireDate: z.string().max(20).optional().default(''),
  contractEndDate: z.string().max(20).optional().default(''),
  pensionRegime: z.string().max(120).optional().default('AFP Integra - Comisión Mixta (11.37%)'),
  cuspp: z.string().max(40).optional().default(''),
  vacationDays: z.number().min(0).max(365).optional().default(15),
  accountStatus: z.enum(['ACTIVE', 'VACATION', 'LICENSE', 'INACTIVE']).optional().default('ACTIVE'),
});

const paymentSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/),
  periodLabel: z.string().min(2).max(60),
  baseSalary: z.number().min(0),
  hoursWorked: z.number().min(0).max(400).default(208),
  absences: z.number().int().min(0).max(31).default(0),
  overtime25: z.number().min(0).default(0),
  overtime35: z.number().min(0).default(0),
  bonusAmount: z.number().min(0).default(0),
  subsidyAmount: z.number().min(0).default(0),
  rent5ta: z.number().min(0).default(0),
  advanceAmount: z.number().min(0).default(0),
  status: z.enum(['PAID', 'PENDING']).default('PENDING'),
});

export const hrRouter = Router();
hrRouter.use(requireAuth);

hrRouter.get('/hr/staff', requirePermission('users.manage'), async (req, res) => {
  const tenantId = req.auth!.tenantId;
  const period = typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period)
    ? req.query.period
    : new Date().toISOString().slice(0, 7);

  const [users, store, tenant] = await Promise.all([
    prisma.user.findMany({
      where: tenantId
        ? { memberships: { some: { tenantId } } }
        : {},
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        isActive: true,
        avatarUrl: true,
        role: { select: { id: true, slug: true, name: true } },
      },
    }),
    loadHrStore(tenantId),
    tenantId
      ? prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } })
      : null,
  ]);

  let dirty = false;
  const staff = users.map((u) => {
    let profile = store.profiles[u.id];
    if (!profile) {
      profile = makeDefaultProfile(u.id, u.fullName);
      profile.position = u.role.name || 'Colaborador';
      store.profiles[u.id] = profile;
      dirty = true;
    }
    const payments = store.payments
      .filter((p) => p.userId === u.id)
      .sort((a, b) => b.period.localeCompare(a.period));
    const currentPeriodPayment = payments.find((p) => p.period === period) ?? null;

    return {
      user: u,
      tenantName: tenant?.name ?? 'FASTLINE',
      profile,
      currentPeriodPayment,
      paymentsCount: payments.length,
    };
  });

  if (dirty) {
    await saveHrStore(tenantId, store);
  }

  return sendOk(res, { period, staff });
});

hrRouter.put('/hr/staff/:userId', requirePermission('users.manage'), async (req, res) => {
  const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  const parsed = hrProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos laborales inválidos.');
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true },
  });
  if (!user) return sendError(res, 404, 'NOT_FOUND', 'Usuario no encontrado.');

  const tenantId = req.auth!.tenantId;
  const store = await loadHrStore(tenantId);
  const existing = store.profiles[userId] ?? makeDefaultProfile(userId, user.fullName);
  const updated: StaffHrProfile = {
    ...existing,
    ...parsed.data,
    userId,
    shareToken: existing.shareToken || crypto.randomBytes(12).toString('hex'),
    fullName: user.fullName,
    updatedAt: new Date().toISOString(),
  };

  store.profiles[userId] = updated;
  await saveHrStore(tenantId, store);
  return sendOk(res, updated);
});

hrRouter.post('/hr/staff/:userId/payments', requirePermission('users.manage'), async (req, res) => {
  const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de pago inválidos.');
  }

  const tenantId = req.auth!.tenantId;
  const store = await loadHrStore(tenantId);
  const profile = store.profiles[userId] ?? makeDefaultProfile(userId);
  const d = parsed.data;

  const gross = d.baseSalary + d.overtime25 + d.overtime35 + d.bonusAmount + d.subsidyAmount;
  const pensionRate = calcPensionRate(profile.pensionRegime);
  const pensionDeduction = Number(((d.baseSalary + d.overtime25 + d.overtime35 + d.bonusAmount) * pensionRate).toFixed(2));
  const esSaludAmount = Number(((d.baseSalary + d.overtime25 + d.overtime35 + d.bonusAmount) * 0.09).toFixed(2));
  const netPay = Number(Math.max(0, gross - pensionDeduction - d.rent5ta - d.advanceAmount).toFixed(2));

  const idx = store.payments.findIndex((p) => p.userId === userId && p.period === d.period);
  const record: StaffPaymentRecord = {
    id: idx >= 0 ? store.payments[idx].id : `pay_${crypto.randomBytes(6).toString('hex')}`,
    userId,
    period: d.period,
    periodLabel: d.periodLabel,
    baseSalary: d.baseSalary,
    hoursWorked: d.hoursWorked,
    absences: d.absences,
    overtime25: d.overtime25,
    overtime35: d.overtime35,
    bonusAmount: d.bonusAmount,
    subsidyAmount: d.subsidyAmount,
    pensionDeduction,
    rent5ta: d.rent5ta,
    advanceAmount: d.advanceAmount,
    esSaludAmount,
    netPay,
    status: d.status,
    paidAt: d.status === 'PAID' ? new Date().toISOString() : null,
  };

  if (idx >= 0) store.payments[idx] = record;
  else store.payments.push(record);

  await saveHrStore(tenantId, store);
  return sendOk(res, record, undefined, 201);
});

export const hrPublicRouter = Router();

hrPublicRouter.get('/staff/:token', async (req, res) => {
  const token = String(req.params.token ?? '').trim();
  if (!token || token.length < 8) {
    return sendError(res, 400, 'INVALID_TOKEN', 'Token de ficha inválido.');
  }

  const rows = await prisma.tenantWorkspaceConfig.findMany({
    where: { scopeKey: { startsWith: 'hr:' } },
    select: { scopeKey: true, messageBadges: true },
  });

  for (const row of rows) {
    const raw = row.messageBadges as Partial<HrStoreDoc> | null;
    const profiles = raw?.profiles && typeof raw.profiles === 'object' ? raw.profiles : {};
    const match = Object.values(profiles).find((p) => p?.shareToken === token);
    if (match) {
      const user = await prisma.user.findUnique({
        where: { id: match.userId },
        select: {
          id: true,
          fullName: true,
          email: true,
          avatarUrl: true,
          isActive: true,
          role: { select: { name: true, slug: true } },
        },
      });
      const tenantId = row.scopeKey.slice(3);
      const tenant =
        tenantId && tenantId !== 'global'
          ? await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } })
          : null;
      const payments = (Array.isArray(raw?.payments) ? raw.payments : [])
        .filter((p) => p.userId === match.userId)
        .sort((a, b) => b.period.localeCompare(a.period));

      return sendOk(res, {
        companyName: tenant?.name ?? 'FASTLINE',
        user: user ?? {
          id: match.userId,
          fullName: match.fullName || 'Colaborador',
          email: '',
          avatarUrl: null,
          isActive: true,
          role: { name: match.position, slug: 'staff' },
        },
        profile: match,
        payments,
      });
    }
  }

  return sendError(res, 404, 'NOT_FOUND', 'Ficha de personal no encontrada.');
});
