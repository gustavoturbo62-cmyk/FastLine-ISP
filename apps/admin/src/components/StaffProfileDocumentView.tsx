import {
  Briefcase,
  Cake,
  Calendar,
  Clock,
  DollarSign,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';

export interface StaffSpecialDay {
  day: string;
  shift: string;
  entryTime: string;
}

export interface StaffHrProfileView {
  userId: string;
  shareToken: string;
  fullName?: string;
  dni: string;
  area: 'CDS' | 'ADM' | 'VTAS';
  position: string;
  phone: string;
  emergencyContact: string;
  birthDate: string;
  baseSalary: number;
  monthlyBonus: number;
  bonusReason: string;
  workModality: string;
  entryTime: string;
  exitTime: string;
  shiftLabel: string;
  workDays: string[];
  specialDays: StaffSpecialDay[];
  contractType: string;
  hireDate: string;
  contractEndDate: string;
  pensionRegime: string;
  cuspp?: string;
  vacationDays: number;
  accountStatus: 'ACTIVE' | 'VACATION' | 'LICENSE' | 'INACTIVE';
}

export interface StaffPaymentView {
  id: string;
  period: string;
  periodLabel: string;
  baseSalary: number;
  hoursWorked: number;
  absences: number;
  overtime25: number;
  overtime35: number;
  bonusAmount: number;
  pensionDeduction: number;
  rent5ta: number;
  advanceAmount: number;
  esSaludAmount: number;
  netPay: number;
  status: 'PAID' | 'PENDING';
}

export interface StaffPublicPayload {
  companyName: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    avatarUrl?: string | null;
    isActive: boolean;
    role: { name: string; slug: string };
  };
  profile: StaffHrProfileView;
  payments: StaffPaymentView[];
}

const WEEK_DAYS = [
  { key: 'LUN', label: 'Lun' },
  { key: 'MAR', label: 'Mar' },
  { key: 'MIE', label: 'Mié' },
  { key: 'JUE', label: 'Jue' },
  { key: 'VIE', label: 'Vie' },
  { key: 'SAB', label: 'Sáb' },
  { key: 'DOM', label: 'Dom' },
];

function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function fmtMoney(n: number): string {
  return `S/ ${(Number(n) || 0).toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function calcContractDuration(hireDate?: string, endDate?: string): string {
  if (!hireDate || !endDate) return 'Indefinido / No especificado';
  const a = new Date(`${hireDate}T12:00:00`);
  const b = new Date(`${endDate}T12:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return '—';
  const months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (months >= 12) {
    const yrs = Math.floor(months / 12);
    const rem = months % 12;
    return `${yrs} ${yrs === 1 ? 'año' : 'años'}${rem > 0 ? ` y ${rem} ${rem === 1 ? 'mes' : 'meses'}` : ''}`;
  }
  if (months >= 1) return `${months} ${months === 1 ? 'mes' : 'meses'}`;
  const days = Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000));
  return `${days} días`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const AREA_COLORS: Record<string, { bg: string; color: string }> = {
  CDS: { bg: '#DBEAFE', color: '#1D4ED8' },
  ADM: { bg: '#EDE9FE', color: '#6D28D9' },
  VTAS: { bg: '#D1FAE5', color: '#047857' },
};

const STATUS_LABELS: Record<string, { label: string; bg: string; color: string }> = {
  ACTIVE: { label: 'Activo', bg: '#DCFCE7', color: '#15803D' },
  VACATION: { label: 'Vacaciones', bg: '#FEF3C7', color: '#B45309' },
  LICENSE: { label: 'Licencia', bg: '#DBEAFE', color: '#1D4ED8' },
  INACTIVE: { label: 'Inactivo', bg: '#FEE2E2', color: '#B91C1C' },
};

export function StaffProfileDocumentView({
  data,
  compact = false,
}: {
  data: StaffPublicPayload;
  compact?: boolean;
}) {
  const { user, profile, payments = [], companyName } = data;
  const areaStyle = AREA_COLORS[profile.area] ?? AREA_COLORS.ADM;
  const statusStyle = STATUS_LABELS[profile.accountStatus] ?? STATUS_LABELS.ACTIVE;
  const specialMap = new Map((profile.specialDays ?? []).map((s) => [s.day, s]));
  const workDays = profile.workDays ?? [];

  return (
    <div
      className={`rounded-3xl border overflow-hidden ${compact ? 'text-xs' : 'shadow-xl'}`}
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Hero Banner */}
      <div
        className="p-5 sm:p-6 text-white"
        style={{
          background: 'linear-gradient(135deg, #094F98 0%, #1d4ed8 60%, #0f172a 100%)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center text-xl font-bold shrink-0">
              {getInitials(user.fullName)}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider text-white/75 font-semibold">
                {companyName} · Ficha de Personal
              </div>
              <h1 className="text-lg sm:text-xl font-bold leading-tight truncate">
                {user.fullName}
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                <span className="px-2.5 py-0.5 rounded-full bg-white/20 font-semibold">
                  {profile.position || user.role.name}
                </span>
                <span
                  className="px-2.5 py-0.5 rounded-full font-bold"
                  style={{ backgroundColor: areaStyle.bg, color: areaStyle.color }}
                >
                  {profile.area}
                </span>
                <span
                  className="px-2.5 py-0.5 rounded-full font-semibold"
                  style={{ backgroundColor: statusStyle.bg, color: statusStyle.color }}
                >
                  {statusStyle.label}
                </span>
              </div>
            </div>
          </div>

          <div className="text-right text-[11px] text-white/80 space-y-0.5">
            <div className="font-mono font-semibold text-white">
              DNI: {profile.dni || 'No registrado'}
            </div>
            <div>{profile.workModality}</div>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-5">
        {/* Contact & Personal Info Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div
            className="rounded-2xl border p-3 space-y-1"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Phone className="w-3 h-3" /> Teléfono
            </div>
            <div className="text-xs font-semibold tabular-nums">{profile.phone || '—'}</div>
            {profile.emergencyContact && (
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Emerg: {profile.emergencyContact}
              </div>
            )}
          </div>

          <div
            className="rounded-2xl border p-3 space-y-1"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Mail className="w-3 h-3" /> Correo
            </div>
            <div className="text-xs font-semibold truncate">{user.email || '—'}</div>
          </div>

          <div
            className="rounded-2xl border p-3 space-y-1"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Cake className="w-3 h-3" /> Cumpleaños
            </div>
            <div className="text-xs font-semibold">{fmtDate(profile.birthDate)}</div>
          </div>

          <div
            className="rounded-2xl border p-3 space-y-1"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck className="w-3 h-3" /> Pensión
            </div>
            <div className="text-xs font-semibold leading-snug">{profile.pensionRegime}</div>
          </div>
        </div>

        {/* Salary & Contract Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div
            className="rounded-2xl border p-4 space-y-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--brand-accent)' }}>
              <DollarSign className="w-3.5 h-3.5" /> Remuneración
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                  Sueldo base mensual
                </div>
                <div className="text-xl font-bold tabular-nums">{fmtMoney(profile.baseSalary)}</div>
              </div>
              <div className="text-right">
                <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                  Bono mensual
                </div>
                <div className="text-sm font-bold text-emerald-600 tabular-nums">
                  + {fmtMoney(profile.monthlyBonus)}
                </div>
              </div>
            </div>
            {profile.bonusReason && (
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Motivo del bono: <strong>{profile.bonusReason}</strong>
              </div>
            )}
          </div>

          <div
            className="rounded-2xl border p-4 space-y-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--brand-accent)' }}>
              <Briefcase className="w-3.5 h-3.5" /> Contrato y Vigencia
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Tipo</div>
                <div className="font-semibold">{profile.contractType}</div>
              </div>
              <div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Duración</div>
                <div className="font-semibold">
                  {calcContractDuration(profile.hireDate, profile.contractEndDate)}
                </div>
              </div>
              <div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Fecha de ingreso</div>
                <div className="font-semibold flex items-center gap-1">
                  <Calendar className="w-3 h-3 opacity-60" />
                  {fmtDate(profile.hireDate)}
                </div>
              </div>
              <div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Fin de contrato</div>
                <div className="font-semibold">{fmtDate(profile.contractEndDate)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Schedule Section */}
        <div
          className="rounded-2xl border p-4 space-y-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--brand-accent)' }}>
              <Clock className="w-3.5 h-3.5" /> Horario Laboral
            </div>
            <span className="text-xs font-semibold tabular-nums">
              {profile.shiftLabel || `${profile.entryTime} - ${profile.exitTime}`}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {WEEK_DAYS.map((d) => {
              const special = specialMap.get(d.key);
              const active = workDays.includes(d.key);
              return (
                <div
                  key={d.key}
                  className="rounded-xl p-2 text-center border"
                  style={{
                    borderColor: special
                      ? '#F59E0B'
                      : active
                        ? 'var(--brand-accent)'
                        : 'var(--border-subtle)',
                    backgroundColor: special
                      ? '#FEF3C7'
                      : active
                        ? 'var(--md3-accent-container)'
                        : 'var(--bg-surface)',
                    color: special
                      ? '#B45309'
                      : active
                        ? 'var(--brand-accent)'
                        : 'var(--text-muted)',
                  }}
                >
                  <div className="text-[11px] font-bold">{d.label}</div>
                  <div className="text-[9.5px] mt-0.5 truncate">
                    {special ? special.shift : active ? profile.entryTime : 'Libre'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Payment History & Hours Worked Table */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Historial de pagos y horas trabajadas
          </div>
          <div
            className="rounded-2xl border overflow-x-auto"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <table className="w-full text-xs">
              <thead
                className="border-b text-[10.5px] uppercase tracking-wider"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-muted)',
                }}
              >
                <tr>
                  <th className="text-left px-3 py-2.5 font-semibold">Periodo</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Horas</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Faltas</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Básico</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Extras / Bono</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Dsctos</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Neto</th>
                  <th className="text-center px-3 py-2.5 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {payments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-6 text-center text-xs"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Aún no hay pagos registrados para este colaborador.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2.5 font-semibold whitespace-nowrap">{p.periodLabel}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{p.hoursWorked}h</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{p.absences}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmtMoney(p.baseSalary)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-emerald-600">
                        + {fmtMoney(p.overtime25 + p.overtime35 + p.bonusAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-rose-600">
                        - {fmtMoney(p.pensionDeduction + p.rent5ta + p.advanceAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                        {fmtMoney(p.netPay)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{
                            backgroundColor:
                              p.status === 'PAID' ? '#DCFCE7' : '#FEF3C7',
                            color: p.status === 'PAID' ? '#15803D' : '#B45309',
                          }}
                        >
                          {p.status === 'PAID' ? 'Pagado' : 'Pendiente'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
