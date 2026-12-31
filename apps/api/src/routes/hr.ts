import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireStaffAuth, requirePermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';
import { decryptSecret, encryptSecret } from '../lib/crypto.js';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpToken } from '../lib/totp.js';
import {
  evaluateCheckIn,
  getLocalDateAndMinutes,
  loadAttendanceStore,
  saveAttendanceStore,
  type AttendanceRecord,
} from '../lib/attendance.js';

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
hrRouter.use(requireStaffAuth);

const usedTotpSteps = new Map<string, number>();
function markAndCheckTotpReplay(key: string, code: string): boolean {
  const step = Math.floor(Date.now() / 30_000);
  const composite = `${key}:${code}`;
  const prev = usedTotpSteps.get(composite);
  if (prev !== undefined && Math.abs(step - prev) <= 2) {
    return false;
  }
  usedTotpSteps.set(composite, step);
  if (usedTotpSteps.size > 500) {
    for (const [k, s] of usedTotpSteps.entries()) {
      if (step - s > 4) usedTotpSteps.delete(k);
    }
  }
  return true;
}

async function assertHrUserInTenant(req: Express.Request, userId: string): Promise<boolean> {
  if (req.auth?.roleSlug === 'superadmin') return true;
  const tenantId = req.auth?.tenantId;
  if (!tenantId) return false;
  const membership = await prisma.tenantMember.findFirst({
    where: { userId, tenantId },
    select: { id: true },
  });
  return Boolean(membership);
}

hrRouter.get('/hr/me', async (req, res) => {
  const auth = req.auth!;
  const tenantId = auth.tenantId;
  const [user, store, tenant] = await Promise.all([
    prisma.user.findUnique({
      where: { id: auth.sub },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: { select: { id: true, slug: true, name: true } },
      },
    }),
    loadHrStore(tenantId),
    tenantId
      ? prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } })
      : null,
  ]);
  if (!user) return sendError(res, 404, 'NOT_FOUND', 'Usuario no encontrado.');

  const existing = store.profiles[user.id];
  const profile = existing
    ? { ...existing, fullName: user.fullName }
    : {
        ...makeDefaultProfile(user.id, user.fullName),
        position: user.role.name || 'Colaborador',
      };

  return sendOk(res, {
    tenantName: tenant?.name ?? 'FASTLINE',
    profile: {
      position: profile.position,
      area: profile.area,
      baseSalary: profile.baseSalary,
      monthlyBonus: profile.monthlyBonus,
      bonusReason: profile.bonusReason,
      workModality: profile.workModality,
      entryTime: profile.entryTime,
      exitTime: profile.exitTime,
      shiftLabel: profile.shiftLabel,
      workDays: profile.workDays,
      specialDays: profile.specialDays ?? [],
      contractType: profile.contractType,
      hireDate: profile.hireDate,
      accountStatus: profile.accountStatus,
      vacationDays: profile.vacationDays,
    },
  });
});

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

  const inTenant = await assertHrUserInTenant(req, userId);
  if (!inTenant) return sendError(res, 404, 'NOT_FOUND', 'Usuario no encontrado en tu empresa.');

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

  const inTenant = await assertHrUserInTenant(req, userId);
  if (!inTenant) return sendError(res, 404, 'NOT_FOUND', 'Usuario no encontrado en tu empresa.');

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

/* ─────────────────────────── Asistencias + GPS + Selfie + TOTP ─────────────────────────── */

const attendanceConfigSchema = z.object({
  enabled: z.boolean().optional(),
  defaultEntryTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  toleranceMinutes: z.number().int().min(0).max(180).optional(),
  requireLocation: z.boolean().optional(),
  requireSelfie: z.boolean().optional(),
  blockOnLate: z.boolean().optional(),
  timezone: z.string().min(2).max(60).optional(),
});

const checkInSchema = z.object({
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  accuracyMeters: z.number().min(0).max(50000).nullable().optional(),
  photoDataUrl: z.string().max(450_000).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

const totpCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Ingresa un código de 6 dígitos.'),
});

function isPrivilegedManager(roleSlug: string, permissions: string[]): boolean {
  return (
    roleSlug === 'superadmin' ||
    roleSlug === 'tenant_admin' ||
    permissions.includes('users.manage') ||
    permissions.includes('settings.write')
  );
}

hrRouter.get('/hr/attendance/config', async (req, res) => {
  const tenantId = req.auth!.tenantId;
  const store = await loadAttendanceStore(tenantId);
  const currentUser = await prisma.user.findUnique({
    where: { id: req.auth!.sub },
    select: { totpEnabled: true },
  });
  const anyTotpAdmin = await prisma.user.count({
    where: {
      isActive: true,
      totpEnabled: true,
      totpSecretEnc: { not: null },
      role: { slug: 'superadmin' },
    },
  });

  return sendOk(res, {
    config: store.config,
    totp: {
      currentUserEnabled: Boolean(currentUser?.totpEnabled),
      superadminTotpConfigured: anyTotpAdmin > 0,
    },
  });
});

hrRouter.put('/hr/attendance/config', async (req, res) => {
  if (!isPrivilegedManager(req.auth!.roleSlug, req.auth!.permissions)) {
    return sendError(res, 403, 'FORBIDDEN', 'Solo administradores pueden cambiar la tolerancia.');
  }
  const parsed = attendanceConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Configuración de asistencia inválida.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const tenantId = req.auth!.tenantId;
  const store = await loadAttendanceStore(tenantId);
  store.config = {
    ...store.config,
    ...parsed.data,
  };
  await saveAttendanceStore(tenantId, store);
  return sendOk(res, { config: store.config });
});

hrRouter.get('/hr/attendance/status', async (req, res) => {
  const auth = req.auth!;
  if (auth.roleSlug === 'superadmin' || auth.accountType === 'customer') {
    return sendOk(res, {
      required: false,
      blocked: false,
      checkedIn: false,
      record: null,
      config: null,
    });
  }

  const tenantId = auth.tenantId;
  const [store, hrStore] = await Promise.all([
    loadAttendanceStore(tenantId),
    loadHrStore(tenantId),
  ]);

  if (!store.config.enabled) {
    return sendOk(res, {
      required: false,
      blocked: false,
      checkedIn: false,
      record: null,
      config: store.config,
    });
  }

  const { dateKey } = getLocalDateAndMinutes(new Date(), store.config.timezone);
  const todayRecord = store.records.find(
    (r) => r.userId === auth.sub && r.dateKey === dateKey,
  );
  const expectedTime = hrStore.profiles[auth.sub]?.entryTime || store.config.defaultEntryTime;

  if (!todayRecord) {
    return sendOk(res, {
      required: true,
      blocked: false,
      checkedIn: false,
      expectedTime,
      record: null,
      config: store.config,
    });
  }

  const stillBlocked = todayRecord.status === 'BLOCKED' && !todayRecord.unlockedAt;
  return sendOk(res, {
    required: stillBlocked,
    blocked: stillBlocked,
    checkedIn: true,
    expectedTime: todayRecord.expectedTime,
    record: todayRecord,
    config: store.config,
  });
});

hrRouter.post('/hr/attendance/check-in', async (req, res) => {
  const auth = req.auth!;
  if (auth.accountType === 'customer') {
    return sendError(res, 403, 'FORBIDDEN', 'Solo el personal registra asistencia.');
  }

  const parsed = checkInSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de asistencia inválidos.');
  }

  const tenantId = auth.tenantId;
  const [store, hrStore, user] = await Promise.all([
    loadAttendanceStore(tenantId),
    loadHrStore(tenantId),
    prisma.user.findUnique({
      where: { id: auth.sub },
      select: { fullName: true, email: true, role: { select: { name: true } } },
    }),
  ]);

  if (store.config.requireLocation && (parsed.data.lat == null || parsed.data.lng == null)) {
    return sendError(res, 400, 'LOCATION_REQUIRED', 'Debes activar y permitir tu ubicación GPS.');
  }
  if (
    store.config.requireSelfie &&
    (!parsed.data.photoDataUrl || !parsed.data.photoDataUrl.startsWith('data:image/'))
  ) {
    return sendError(res, 400, 'SELFIE_REQUIRED', 'Debes tomarte una foto en vivo para ingresar.');
  }

  const now = new Date();
  const profile = hrStore.profiles[auth.sub];
  const expectedTime = profile?.entryTime || store.config.defaultEntryTime;
  const evaluation = evaluateCheckIn(
    now,
    expectedTime,
    store.config.toleranceMinutes,
    store.config.timezone,
    store.config.blockOnLate,
  );

  // Prevent duplicate record for same day: if already exists, return it
  const existing = store.records.find(
    (r) => r.userId === auth.sub && r.dateKey === evaluation.dateKey,
  );
  if (existing) {
    const blocked = existing.status === 'BLOCKED' && !existing.unlockedAt;
    return sendOk(res, { record: existing, blocked });
  }

  const record: AttendanceRecord = {
    id: crypto.randomUUID(),
    userId: auth.sub,
    fullName: user?.fullName ?? auth.email,
    email: user?.email ?? auth.email,
    roleName: user?.role.name ?? auth.roleSlug,
    area: profile?.area ?? 'ADM',
    dateKey: evaluation.dateKey,
    checkInAt: now.toISOString(),
    expectedTime,
    toleranceMinutes: store.config.toleranceMinutes,
    minutesLate: evaluation.minutesLate,
    status: evaluation.status,
    lat: parsed.data.lat ?? null,
    lng: parsed.data.lng ?? null,
    accuracyMeters: parsed.data.accuracyMeters ?? null,
    photoDataUrl: parsed.data.photoDataUrl ?? null,
    userAgent: req.headers['user-agent']?.slice(0, 180) ?? null,
    ipAddress: req.ip ?? null,
    unlockedAt: null,
    unlockedByName: null,
    notes: parsed.data.notes ?? null,
  };

  store.records.unshift(record);
  await saveAttendanceStore(tenantId, store);

  return sendOk(
    res,
    {
      record,
      blocked: record.status === 'BLOCKED',
    },
    undefined,
    201,
  );
});

hrRouter.post('/hr/attendance/unlock-totp', async (req, res) => {
  const parsed = totpCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Ingresa el código de 6 dígitos de Google Authenticator.');
  }

  const auth = req.auth!;
  const tenantId = auth.tenantId;
  const store = await loadAttendanceStore(tenantId);
  const { dateKey } = getLocalDateAndMinutes(new Date(), store.config.timezone);

  const record = store.records.find(
    (r) => r.userId === auth.sub && r.dateKey === dateKey && r.status === 'BLOCKED' && !r.unlockedAt,
  );
  if (!record) {
    return sendOk(res, { unlocked: true, record: null });
  }

  // Verify against user's own TOTP or any enabled superadmin Google Authenticator secret
  const candidates = await prisma.user.findMany({
    where: {
      isActive: true,
      totpEnabled: true,
      totpSecretEnc: { not: null },
      OR: [{ id: auth.sub }, { role: { slug: 'superadmin' } }],
    },
    select: { fullName: true, totpSecretEnc: true },
  });

  if (candidates.length === 0) {
    return sendError(
      res,
      400,
      'TOTP_NOT_CONFIGURED',
      'Google Authenticator no está configurado aún. Solicita desbloqueo manual al Superadmin.',
    );
  }

  let matchedBy: string | null = null;
  for (const c of candidates) {
    if (!c.totpSecretEnc) continue;
    try {
      const secret = decryptSecret(c.totpSecretEnc);
      if (verifyTotpToken(secret, parsed.data.code, 1)) {
        if (!markAndCheckTotpReplay(c.fullName, parsed.data.code)) {
          return sendError(res, 401, 'TOTP_REPLAY', 'Este código TOTP ya fue utilizado. Espera el siguiente código.');
        }
        matchedBy = `Google Authenticator (${c.fullName})`;
        break;
      }
    } catch {
      // Ignore decrypt errors on unrelated records
    }
  }

  if (!matchedBy) {
    return sendError(res, 401, 'INVALID_TOTP', 'Código de Google Authenticator inválido o expirado.');
  }

  record.unlockedAt = new Date().toISOString();
  record.unlockedByName = matchedBy;
  await saveAttendanceStore(tenantId, store);

  return sendOk(res, { unlocked: true, record });
});

hrRouter.post('/hr/attendance/records/:id/unlock', async (req, res) => {
  if (!isPrivilegedManager(req.auth!.roleSlug, req.auth!.permissions)) {
    return sendError(res, 403, 'FORBIDDEN', 'No tienes permiso para desbloquear asistencias.');
  }
  const id = String(req.params.id ?? '');
  const tenantId = req.auth!.tenantId;
  const store = await loadAttendanceStore(tenantId);
  const record = store.records.find((r) => r.id === id);
  if (!record) {
    return sendError(res, 404, 'NOT_FOUND', 'Registro de asistencia no encontrado.');
  }

  const adminUser = await prisma.user.findUnique({
    where: { id: req.auth!.sub },
    select: { fullName: true },
  });

  record.unlockedAt = new Date().toISOString();
  record.unlockedByName = adminUser?.fullName ?? req.auth!.email;
  await saveAttendanceStore(tenantId, store);
  return sendOk(res, record);
});

hrRouter.get('/hr/attendance/records', async (req, res) => {
  const canViewAll = isPrivilegedManager(req.auth!.roleSlug, req.auth!.permissions);
  const tenantId = req.auth!.tenantId;
  const store = await loadAttendanceStore(tenantId);
  const { dateKey: todayKey } = getLocalDateAndMinutes(new Date(), store.config.timezone);

  const preset = String(req.query.preset ?? 'today');
  const fromQ = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const toQ = typeof req.query.to === 'string' ? req.query.to.trim() : '';
  const statusQ = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : 'ALL';
  const searchQ = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const shiftDateKey = (baseKey: string, deltaDays: number): string => {
    const [y, m, d] = baseKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m ?? 1) - 1, (d ?? 1) + deltaDays));
    return dt.toISOString().slice(0, 10);
  };

  let minKey = todayKey;
  let maxKey = todayKey;
  if (preset === '7d') {
    minKey = shiftDateKey(todayKey, -6);
  } else if (preset === '15d') {
    minKey = shiftDateKey(todayKey, -14);
  } else if (preset === '30d' || preset === 'month') {
    minKey = shiftDateKey(todayKey, -29);
  } else if (preset === 'custom') {
    minKey = /^\d{4}-\d{2}-\d{2}$/.test(fromQ) ? fromQ : '0000-01-01';
    maxKey = /^\d{4}-\d{2}-\d{2}$/.test(toQ) ? toQ : '9999-12-31';
  }

  const filtered = store.records.filter((r) => {
    if (!canViewAll && r.userId !== req.auth!.sub) return false;
    if (r.dateKey < minKey || r.dateKey > maxKey) return false;
    if (statusQ !== 'ALL' && r.status !== statusQ) return false;
    if (searchQ) {
      const hay = `${r.fullName} ${r.email} ${r.roleName} ${r.area}`.toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }
    return true;
  });

  const summary = {
    total: filtered.length,
    onTime: filtered.filter((r) => r.status === 'ON_TIME').length,
    late: filtered.filter((r) => r.status === 'LATE').length,
    blocked: filtered.filter((r) => r.status === 'BLOCKED' && !r.unlockedAt).length,
    unlocked: filtered.filter((r) => r.status === 'BLOCKED' && Boolean(r.unlockedAt)).length,
  };

  return sendOk(res, {
    records: filtered,
    summary,
    range: { preset, from: minKey, to: maxKey },
    config: store.config,
  });
});

hrRouter.post('/hr/attendance/totp/setup', async (req, res) => {
  if (req.auth!.roleSlug !== 'superadmin') {
    return sendError(res, 403, 'FORBIDDEN', 'Solo el Superadmin configura el Google Authenticator.');
  }
  const secret = generateTotpSecret(20);
  const enc = encryptSecret(secret);
  const user = await prisma.user.update({
    where: { id: req.auth!.sub },
    data: { totpSecretEnc: enc, totpEnabled: false },
    select: { email: true },
  });
  const otpauthUrl = buildOtpAuthUri('FASTLINE', user.email, secret);
  return sendOk(res, { secret, otpauthUrl });
});

hrRouter.post('/hr/attendance/totp/confirm', async (req, res) => {
  if (req.auth!.roleSlug !== 'superadmin') {
    return sendError(res, 403, 'FORBIDDEN', 'Solo el Superadmin puede confirmar TOTP.');
  }
  const parsed = totpCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Ingresa un código de 6 dígitos.');
  }
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.sub },
    select: { totpSecretEnc: true },
  });
  if (!user?.totpSecretEnc) {
    return sendError(res, 400, 'NO_SECRET', 'Primero genera la clave secreta.');
  }
  const secret = decryptSecret(user.totpSecretEnc);
  if (!verifyTotpToken(secret, parsed.data.code, 1)) {
    return sendError(res, 401, 'INVALID_TOTP', 'El código no coincide. Verifica la hora de tu teléfono.');
  }
  await prisma.user.update({
    where: { id: req.auth!.sub },
    data: { totpEnabled: true },
  });
  return sendOk(res, { enabled: true });
});

hrRouter.post('/hr/attendance/totp/disable', async (req, res) => {
  if (req.auth!.roleSlug !== 'superadmin') {
    return sendError(res, 403, 'FORBIDDEN', 'Solo el Superadmin puede desactivar TOTP.');
  }
  await prisma.user.update({
    where: { id: req.auth!.sub },
    data: { totpEnabled: false, totpSecretEnc: null },
  });
  return sendOk(res, { enabled: false });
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
        user: {
          id: user?.id ?? match.userId,
          fullName: user?.fullName ?? match.fullName ?? 'Colaborador',
          email: '',
          avatarUrl: user?.avatarUrl ?? null,
          isActive: user?.isActive ?? true,
          role: user?.role ?? { name: match.position, slug: 'staff' },
        },
        profile: {
          userId: match.userId,
          area: match.area,
          position: match.position,
          workModality: match.workModality,
          shiftLabel: match.shiftLabel,
          workDays: match.workDays,
          accountStatus: match.accountStatus,
        },
        payments: [],
      });
    }
  }

  return sendError(res, 404, 'NOT_FOUND', 'Ficha de personal no encontrada.');
});
