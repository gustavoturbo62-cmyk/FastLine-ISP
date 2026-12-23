import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Loader2,
  QrCode,
  Search,
  UsersRound,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import {
  StaffProfileDocumentView,
  type StaffHrProfileView,
  type StaffPaymentView,
  type StaffPublicPayload,
} from '../components/StaffProfileDocumentView.js';

interface HrStaffRow {
  user: {
    id: string;
    fullName: string;
    email: string;
    isActive: boolean;
    avatarUrl?: string | null;
    role: { id: string; slug: string; name: string };
  };
  tenantName: string;
  profile: StaffHrProfileView;
  currentPeriodPayment: StaffPaymentView | null;
  paymentsCount: number;
}

type HrTabId = 'attendance' | 'payroll';

const HR_TABS: ReadonlyArray<GlobalTabItem<HrTabId>> = [
  { id: 'attendance', label: 'Asistencia', icon: CalendarClock },
  { id: 'payroll', label: 'Planilla', icon: FileSpreadsheet },
];

const AREA_META: Record<string, { bg: string; color: string }> = {
  CDS: { bg: '#DBEAFE', color: '#1D4ED8' },
  ADM: { bg: '#EDE9FE', color: '#6D28D9' },
  VTAS: { bg: '#D1FAE5', color: '#047857' },
};

function fmtPeriodLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1, 1);
  const label = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(d);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function shiftPeriod(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y || 2026, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function calcPensionRate(regime: string): number {
  if (/onp/i.test(regime)) return 0.13;
  if (/flujo/i.test(regime)) return 0.129;
  return 0.1137;
}

function fmtMoney(n: number, hidden = false): string {
  if (hidden) return 'S/ ****';
  return `S/ ${(Number(n) || 0).toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function HrAttendancePage() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<HrTabId>('payroll');
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState<'ALL' | 'CDS' | 'ADM' | 'VTAS'>('ALL');
  const [hideAmounts, setHideAmounts] = useState(false);

  const [rows, setRows] = useState<HrStaffRow[]>([]);
  const [loading, setLoading] = useState(true);

  // WebView + QR Modal state
  const [selectedRow, setSelectedRow] = useState<HrStaffRow | null>(null);
  const [publicData, setPublicData] = useState<StaffPublicPayload | null>(null);
  const [loadingPublic, setLoadingPublic] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const loadStaff = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<{ period: string; staff: HrStaffRow[] }>(
      `/admin/api/v1/hr/staff?period=${encodeURIComponent(period)}`,
    );
    setLoading(false);
    if (res.ok && Array.isArray(res.data?.staff)) {
      setRows(res.data.staff);
    }
  }, [period]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  async function openProfileModal(row: HrStaffRow) {
    setSelectedRow(row);
    setPublicData(null);
    setQrDataUrl('');
    setLoadingPublic(true);

    const token = row.profile.shareToken;
    const publicUrl = `${window.location.origin}/admin/personal/${token}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=8&data=${encodeURIComponent(publicUrl)}`;
    setQrDataUrl(qrUrl);

    try {
      const res = await apiFetch<StaffPublicPayload>(
        `/admin/api/v1/public/staff/${encodeURIComponent(token)}`,
      );
      if (res.ok) setPublicData(res.data);
    } finally {
      setLoadingPublic(false);
    }
  }

  async function downloadQr() {
    if (!qrDataUrl || !selectedRow) return;
    const filename = `qr-${selectedRow.profile.dni || selectedRow.user.fullName.replace(/\s+/g, '-')}.png`;
    try {
      const resp = await fetch(qrDataUrl);
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(objUrl);
    } catch {
      window.open(qrDataUrl, '_blank', 'noopener,noreferrer');
    }
  }

  const areaCounts = useMemo(() => {
    const counts = { ALL: rows.length, CDS: 0, ADM: 0, VTAS: 0 };
    for (const r of rows) {
      counts[r.profile.area] = (counts[r.profile.area] || 0) + 1;
    }
    return counts;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (areaFilter !== 'ALL' && r.profile.area !== areaFilter) return false;
      if (!q) return true;
      return (
        r.user.fullName.toLowerCase().includes(q) ||
        r.profile.dni.toLowerCase().includes(q) ||
        r.profile.position.toLowerCase().includes(q)
      );
    });
  }, [rows, areaFilter, search]);

  const computed = useMemo(() => {
    return filtered.map((r) => {
      const pay = r.currentPeriodPayment;
      const base = pay ? pay.baseSalary : r.profile.baseSalary || 0;
      const hours = pay ? pay.hoursWorked : 208;
      const absences = pay ? pay.absences : 0;
      const overtime = pay ? pay.overtime25 + pay.overtime35 : 0;
      const bonus = pay ? pay.bonusAmount : r.profile.monthlyBonus || 0;
      const pensionRate = calcPensionRate(r.profile.pensionRegime);
      const pension = pay ? pay.pensionDeduction : Number(((base + overtime + bonus) * pensionRate).toFixed(2));
      const esSalud = pay ? pay.esSaludAmount : Number(((base + overtime + bonus) * 0.09).toFixed(2));
      const advance = pay ? pay.advanceAmount : 0;
      const net = pay ? pay.netPay : Number(Math.max(0, base + overtime + bonus - pension - advance).toFixed(2));
      const status = pay?.status ?? 'PENDING';
      return { row: r, base, hours, absences, overtime, bonus, pension, esSalud, advance, net, status };
    });
  }, [filtered]);

  const totals = useMemo(() => {
    return computed.reduce(
      (acc, c) => ({
        base: acc.base + c.base,
        overtime: acc.overtime + c.overtime,
        bonus: acc.bonus + c.bonus,
        pension: acc.pension + c.pension,
        esSalud: acc.esSalud + c.esSalud,
        net: acc.net + c.net,
      }),
      { base: 0, overtime: 0, bonus: 0, pension: 0, esSalud: 0, net: 0 },
    );
  }, [computed]);

  return (
    <div className="space-y-4 pb-24 md:pb-8 min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
          >
            <UsersRound className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold leading-tight">RRHH y Asistencias</h1>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Planilla mensual, fichas públicas con QR y control del personal.
            </p>
          </div>
        </div>

        <GlobalTabs
          tabs={HR_TABS}
          activeTab={activeTab}
          onChange={setActiveTab}
          ariaLabel="Secciones de RRHH"
        />
      </div>

      {activeTab === 'attendance' ? (
        <div
          className="rounded-3xl border p-12 text-center space-y-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <span
            className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
          >
            <CalendarClock className="w-6 h-6" />
          </span>
          <h2 className="text-sm font-bold">Módulo de Asistencias — Próximamente</h2>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            Aquí podrás visualizar marcaciones diarias con GPS, tardanzas, permisos y cálculo
            automático de horas extras conectadas al horario de cada colaborador.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Toolbar: Period + Search + Hide amounts */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              className="h-10 px-2 rounded-full border inline-flex items-center gap-1"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <button
                type="button"
                onClick={() => setPeriod((p) => shiftPeriod(p, -1))}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Mes anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold px-2 min-w-[140px] text-center">
                {fmtPeriodLabel(period)}
              </span>
              <button
                type="button"
                onClick={() => setPeriod((p) => shiftPeriod(p, 1))}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Mes siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-w-[220px] max-w-md relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar colaborador, DNI o cargo..."
                className="w-full h-10 pl-9 pr-4 rounded-full border text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              />
            </div>

            <button
              type="button"
              onClick={() => setHideAmounts((v) => !v)}
              className="h-10 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)]"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              {hideAmounts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{hideAmounts ? 'Mostrar montos' : 'Ocultar montos'}</span>
            </button>
          </div>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {[
              { label: 'Personal activo', val: `${filtered.length} colab.`, sub: `${areaCounts.CDS} CDS · ${areaCounts.ADM} ADM · ${areaCounts.VTAS} VTAS`, accent: 'var(--text-primary)' },
              { label: 'Básicos contratados', val: fmtMoney(totals.base, hideAmounts), sub: 'Remun. fija planilla', accent: 'var(--text-primary)' },
              { label: '+ Horas extras', val: fmtMoney(totals.overtime, hideAmounts), sub: 'Adicionales del mes', accent: '#4f46e5' },
              { label: 'EsSalud 9%', val: fmtMoney(totals.esSalud, hideAmounts), sub: 'Aporte empleador', accent: '#0284c7' },
              { label: '- AFP / ONP', val: fmtMoney(totals.pension, hideAmounts), sub: 'Retención previsional', accent: '#d97706' },
              { label: 'Neto a pagar', val: fmtMoney(totals.net, hideAmounts), sub: 'Total líquido', accent: '#059669' },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-2xl border p-3.5 space-y-1"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="text-[10.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {k.label}
                </div>
                <div className="text-sm font-bold tabular-nums" style={{ color: k.accent }}>
                  {k.val}
                </div>
                <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                  {k.sub}
                </div>
              </div>
            ))}
          </div>

          {/* Area Filters */}
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {(
              [
                { id: 'ALL', label: `Todos (${areaCounts.ALL})` },
                { id: 'CDS', label: `CDS (${areaCounts.CDS})` },
                { id: 'ADM', label: `ADM (${areaCounts.ADM})` },
                { id: 'VTAS', label: `VTAS (${areaCounts.VTAS})` },
              ] as const
            ).map((f) => {
              const active = areaFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAreaFilter(f.id)}
                  className="h-8 px-3 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors"
                  style={{
                    borderColor: active ? 'var(--brand-primary)' : 'var(--border-subtle)',
                    backgroundColor: active ? 'var(--brand-primary)' : 'var(--bg-surface)',
                    color: active ? 'var(--brand-primary-foreground)' : 'var(--text-muted)',
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Payroll Table */}
          <div
            className="rounded-3xl border overflow-hidden"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            {loading ? (
              <div className="py-16 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin opacity-60" />
              </div>
            ) : (
              <div className="overflow-x-auto">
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
                      <th className="text-left px-4 py-3 font-semibold">Colaborador / DNI</th>
                      <th className="text-center px-3 py-3 font-semibold">Área</th>
                      <th className="text-left px-3 py-3 font-semibold">Sist. Pensión</th>
                      <th className="text-right px-3 py-3 font-semibold">Básico</th>
                      <th className="text-center px-3 py-3 font-semibold">Jornada</th>
                      <th className="text-right px-3 py-3 font-semibold">H. Extras</th>
                      <th className="text-right px-3 py-3 font-semibold">Bono</th>
                      <th className="text-right px-3 py-3 font-semibold">Dscto AFP/ONP</th>
                      <th className="text-right px-3 py-3 font-semibold">Neto</th>
                      <th className="text-right px-3 py-3 font-semibold">EsSalud 9%</th>
                      <th className="text-center px-3 py-3 font-semibold">Estado</th>
                      <th className="text-center px-3 py-3 font-semibold">Ficha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {computed.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="px-4 py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                          No se encontraron colaboradores para este filtro.
                        </td>
                      </tr>
                    ) : (
                      computed.map(({ row, base, hours, absences, overtime, bonus, pension, esSalud, net, status }) => {
                        const am = AREA_META[row.profile.area] ?? AREA_META.ADM;
                        return (
                          <tr key={row.user.id} className="hover:bg-[var(--bg-canvas)] transition-colors">
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => void openProfileModal(row)}
                                className="text-left cursor-pointer group"
                              >
                                <div
                                  className="font-bold group-hover:underline"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {row.user.fullName}
                                </div>
                                <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                                  DNI: {row.profile.dni || '—'} · {row.profile.position || row.user.role.name}
                                </div>
                              </button>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-bold"
                                style={{ backgroundColor: am.bg, color: am.color }}
                              >
                                {row.profile.area}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap"
                                style={{
                                  backgroundColor: /onp/i.test(row.profile.pensionRegime)
                                    ? '#D1FAE5'
                                    : '#FEF3C7',
                                  color: /onp/i.test(row.profile.pensionRegime)
                                    ? '#047857'
                                    : '#B45309',
                                }}
                              >
                                {row.profile.pensionRegime.split('(')[0].trim()}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                              {fmtMoney(base, hideAmounts)}
                            </td>
                            <td className="px-3 py-3 text-center tabular-nums">
                              <div className="font-semibold">{hours}h</div>
                              <div className={`text-[10px] ${absences > 0 ? 'text-rose-600 font-semibold' : ''}`} style={absences === 0 ? { color: 'var(--text-muted)' } : undefined}>
                                {absences > 0 ? `${absences} faltas` : 'Sin faltas'}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-indigo-600 whitespace-nowrap">
                              +{fmtMoney(overtime, hideAmounts)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-emerald-600 whitespace-nowrap">
                              +{fmtMoney(bonus, hideAmounts)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-rose-600 whitespace-nowrap">
                              -{fmtMoney(pension, hideAmounts)}
                            </td>
                            <td className="px-3 py-3 text-right font-bold tabular-nums whitespace-nowrap">
                              {fmtMoney(net, hideAmounts)}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-sky-700 whitespace-nowrap">
                              {fmtMoney(esSalud, hideAmounts)}
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                                style={{
                                  backgroundColor: status === 'PAID' ? '#DCFCE7' : '#FEF3C7',
                                  color: status === 'PAID' ? '#15803D' : '#B45309',
                                }}
                              >
                                {status === 'PAID' ? 'Pagado' : 'Pendiente'}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <button
                                type="button"
                                onClick={() => void openProfileModal(row)}
                                className="h-7 px-2.5 rounded-full border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:border-[var(--brand-accent)]"
                                style={{
                                  borderColor: 'var(--border-subtle)',
                                  backgroundColor: 'var(--md3-accent-container)',
                                  color: 'var(--brand-accent)',
                                }}
                              >
                                <QrCode className="w-3 h-3" />
                                <span>Ficha / QR</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {computed.length > 0 && (
                    <tfoot
                      className="border-t font-bold text-xs"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    >
                      <tr>
                        <td colSpan={3} className="px-4 py-3">
                          TOTALES ({computed.length} colaboradores)
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {fmtMoney(totals.base, hideAmounts)}
                        </td>
                        <td className="px-3 py-3 text-center">—</td>
                        <td className="px-3 py-3 text-right tabular-nums text-indigo-600">
                          +{fmtMoney(totals.overtime, hideAmounts)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-emerald-600">
                          +{fmtMoney(totals.bonus, hideAmounts)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-rose-600">
                          -{fmtMoney(totals.pension, hideAmounts)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-emerald-700">
                          {fmtMoney(totals.net, hideAmounts)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-sky-700">
                          {fmtMoney(totals.esSalud, hideAmounts)}
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Public Staff Profile WebView + QR Modal */}
      {selectedRow &&
        createPortal(
          <div
            className="fixed inset-0 z-[1100] flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm overflow-y-auto"
            onClick={() => setSelectedRow(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-6xl rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              {/* Modal Header */}
              <div
                className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    Ficha pública · {selectedRow.user.fullName}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    Vista previa y código QR descargable del colaborador
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRow(null)}
                  className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* WebView Preview (Left) */}
                <div className="lg:col-span-9 min-w-0">
                  {loadingPublic ? (
                    <div className="py-20 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin opacity-60" />
                    </div>
                  ) : publicData ? (
                    <StaffProfileDocumentView data={publicData} compact />
                  ) : (
                    <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                      No se pudo cargar la ficha pública.
                    </div>
                  )}
                </div>

                {/* Downloadable QR Panel (Right) */}
                <div className="lg:col-span-3 space-y-3">
                  <div
                    className="rounded-3xl border p-4 text-center space-y-3 sticky top-0"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="text-xs font-bold">Código QR del colaborador</div>
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QR de ${selectedRow.user.fullName}`}
                        className="w-48 h-48 mx-auto rounded-2xl border bg-white p-2"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                    ) : (
                      <div className="w-48 h-48 mx-auto rounded-2xl border flex items-center justify-center">
                        <Loader2 className="w-5 h-5 animate-spin opacity-50" />
                      </div>
                    )}
                    <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                      Escanea para abrir la ficha pública con horario, contrato, sueldo e historial
                      de pagos.
                    </p>
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => void downloadQr()}
                        disabled={!qrDataUrl}
                        className="w-full h-9 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar QR (PNG)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/admin/personal/${selectedRow.profile.shareToken}`;
                          void navigator.clipboard.writeText(url);
                          showToast({ variant: 'success', title: 'Enlace de ficha copiado' });
                        }}
                        className="w-full h-9 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                        }}
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar enlace</span>
                      </button>
                      <a
                        href={`/admin/personal/${selectedRow.profile.shareToken}`}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full h-9 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                        }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir vista pública</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
