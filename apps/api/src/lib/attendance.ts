import { prisma } from './prisma.js';

export interface AttendanceConfig {
  enabled: boolean;
  defaultEntryTime: string; // HH:mm
  toleranceMinutes: number;
  requireLocation: boolean;
  requireSelfie: boolean;
  blockOnLate: boolean;
  timezone: string;
}

export type AttendanceStatus = 'ON_TIME' | 'LATE' | 'BLOCKED';

export interface AttendanceRecord {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  area: string;
  dateKey: string; // YYYY-MM-DD
  checkInAt: string; // ISO
  expectedTime: string; // HH:mm
  toleranceMinutes: number;
  minutesLate: number;
  status: AttendanceStatus;
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  photoDataUrl: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  unlockedAt: string | null;
  unlockedByName: string | null;
  notes: string | null;
}

interface AttendanceStoreDoc {
  config: AttendanceConfig;
  records: AttendanceRecord[];
}

export const DEFAULT_ATTENDANCE_CONFIG: AttendanceConfig = {
  enabled: true,
  defaultEntryTime: '08:00',
  toleranceMinutes: 15,
  requireLocation: true,
  requireSelfie: true,
  blockOnLate: true,
  timezone: 'America/Lima',
};

const MAX_RECORDS_PER_TENANT = 1500;

export function getAttendanceScopeKey(tenantId: string | null | undefined): string {
  return `hr-attendance:${tenantId || 'global'}`;
}

export async function loadAttendanceStore(
  tenantId: string | null | undefined,
): Promise<AttendanceStoreDoc> {
  const row = await prisma.tenantWorkspaceConfig.findUnique({
    where: { scopeKey: getAttendanceScopeKey(tenantId) },
    select: { automationConfig: true },
  });
  const raw = row?.automationConfig as Partial<AttendanceStoreDoc> | null;
  return {
    config: {
      ...DEFAULT_ATTENDANCE_CONFIG,
      ...(raw?.config && typeof raw.config === 'object' ? raw.config : {}),
    },
    records: Array.isArray(raw?.records) ? raw.records : [],
  };
}

export async function saveAttendanceStore(
  tenantId: string | null | undefined,
  doc: AttendanceStoreDoc,
): Promise<void> {
  const scopeKey = getAttendanceScopeKey(tenantId);
  const trimmed: AttendanceStoreDoc = {
    config: doc.config,
    records: doc.records.slice(0, MAX_RECORDS_PER_TENANT),
  };
  await prisma.tenantWorkspaceConfig.upsert({
    where: { scopeKey },
    create: { scopeKey, automationConfig: trimmed as object },
    update: { automationConfig: trimmed as object },
  });
}

export function getLocalDateAndMinutes(now: Date, timezone: string): {
  dateKey: string;
  minutesOfDay: number;
} {
  let tz = timezone || 'America/Lima';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
  } catch {
    tz = 'America/Lima';
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;

  const hour = Number(map.hour === '24' ? '0' : map.hour ?? '0');
  const minute = Number(map.minute ?? '0');
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    minutesOfDay: hour * 60 + minute,
  };
}

export function parseTimeToMinutes(hhmm: string, fallback = '08:00'): number {
  const safe = /^\d{1,2}:\d{2}$/.test(hhmm) ? hhmm : fallback;
  const [h, m] = safe.split(':').map((v) => Number(v));
  return Math.min(23, Math.max(0, h)) * 60 + Math.min(59, Math.max(0, m));
}

export function evaluateCheckIn(
  now: Date,
  expectedTime: string,
  toleranceMinutes: number,
  timezone: string,
  blockOnLate: boolean,
): { dateKey: string; minutesLate: number; status: AttendanceStatus } {
  const { dateKey, minutesOfDay } = getLocalDateAndMinutes(now, timezone);
  const expectedMin = parseTimeToMinutes(expectedTime);
  const diff = minutesOfDay - expectedMin;
  const minutesLate = diff > 0 ? diff : 0;

  if (minutesLate <= toleranceMinutes) {
    return { dateKey, minutesLate, status: 'ON_TIME' };
  }
  return {
    dateKey,
    minutesLate,
    status: blockOnLate ? 'BLOCKED' : 'LATE',
  };
}
