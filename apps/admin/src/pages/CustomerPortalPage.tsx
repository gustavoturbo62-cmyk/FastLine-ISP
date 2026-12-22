import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileSignature,
  Home,
  Info,
  Loader2,
  LogOut,
  MapPin,
  Moon,
  Phone,
  Printer,
  Receipt,
  Sun,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import {
  ReceiptDocumentView,
  formatReceiptDate,
  formatReceiptMoney,
  type ReceiptBranding,
  type ReceiptRecord,
} from '../components/ReceiptDocumentView.js';

type CustomerTab = 'home' | 'contract' | 'receipts' | 'installations' | 'profile';

interface PortalInstallation {
  id: string;
  code: string | null;
  status: string;
  installedAt: string;
  address: string | null;
  city?: string | null;
  zone?: string | null;
  routerModel: string | null;
  customerSignature?: string | null;
  technicianSignature?: string | null;
  shareToken: string | null;
  service?: {
    name: string;
    downloadMbps: number | null;
    uploadMbps: number | null;
    priceCents: number;
    currency: string;
  } | null;
}

interface CustomerPortalData {
  id: string;
  code: string | null;
  fullName: string;
  documentType: string;
  documentNumber: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  zone: string | null;
  status: string;
  service: {
    id: string;
    name: string;
    category: string;
    priceCents: number;
    currency: string;
    billingCycle: string;
    downloadMbps: number | null;
    uploadMbps: number | null;
    features: string[];
  } | null;
  installations: PortalInstallation[];
  receipts: ReceiptRecord[];
  branding?: {
    tradeName: string;
    legalName: string;
    supportEmail?: string | null;
    logoLightUrl?: string | null;
    logoDarkUrl?: string | null;
  };
}

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Activo',
  SUSPENDED: 'Suspendido',
  PENDING: 'Pendiente',
  INACTIVE: 'Inactivo',
};

const INST_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Borrador',
  SCHEDULED: 'Programada',
  IN_PROGRESS: 'En progreso',
  INSTALLED: 'Completada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
};

const RECEIPT_STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
  PAID: { label: 'Pagado', color: '#059669', bg: 'color-mix(in srgb, #059669 14%, transparent)' },
  PENDING: { label: 'Pendiente', color: '#d97706', bg: 'color-mix(in srgb, #d97706 14%, transparent)' },
  OVERDUE: { label: 'Vencido', color: '#dc2626', bg: 'color-mix(in srgb, #dc2626 14%, transparent)' },
  VOID: { label: 'Anulado', color: '#6b7280', bg: 'color-mix(in srgb, #6b7280 14%, transparent)' },
};

function getInitials(name?: string | null) {
  if (!name) return 'CL';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function addDays(iso: string, days: number) {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function shortDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function CustomerPortalPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { confirm } = useConfirm();
  const { company, appearance, isDark, toggleTheme } = useSystemConfig();

  const [activeTab, setActiveTab] = useState<CustomerTab>('home');
  const [data, setData] = useState<CustomerPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [showReceiptList, setShowReceiptList] = useState(false);
  const [cycleModalOpen, setCycleModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void apiFetch<CustomerPortalData>('/admin/api/v1/auth/customer/portal').then((res) => {
      if (cancelled) return;
      if (res.ok) setData(res.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const branding = useMemo<ReceiptBranding>(
    () => ({
      tradeName: data?.branding?.tradeName || company.tradeName || 'FASTLINE',
      legalName: data?.branding?.legalName || company.legalName || company.tradeName || 'FASTLINE',
      supportEmail: data?.branding?.supportEmail ?? company.supportEmail ?? null,
      logoLightUrl: data?.branding?.logoLightUrl ?? company.logoLightUrl ?? null,
      logoDarkUrl: data?.branding?.logoDarkUrl ?? company.logoDarkUrl ?? null,
      accentColor: appearance.lightPrimaryColor || '#094F98',
    }),
    [data?.branding, company, appearance.lightPrimaryColor],
  );

  const selectedReceipt = useMemo(() => {
    if (!selectedReceiptId || !data?.receipts) return null;
    const found = data.receipts.find((r) => r.id === selectedReceiptId);
    if (!found) return null;
    return {
      ...found,
      customer: {
        code: data.code,
        fullName: data.fullName,
        documentType: data.documentType,
        documentNumber: data.documentNumber,
        email: data.email,
        phone: data.phone,
        address: data.address,
        city: data.city,
        zone: data.zone,
      },
    };
  }, [selectedReceiptId, data]);

  const latestReceipt = useMemo(() => data?.receipts?.[0] ?? null, [data?.receipts]);

  const pendingReceipts = useMemo(
    () => (data?.receipts ?? []).filter((r) => r.status === 'PENDING' || r.status === 'OVERDUE'),
    [data?.receipts],
  );

  const totalDueCents = useMemo(() => {
    if (pendingReceipts.length > 0) {
      return pendingReceipts.reduce((acc, r) => acc + r.totalCents, 0);
    }
    return latestReceipt?.totalCents ?? data?.service?.priceCents ?? 0;
  }, [pendingReceipts, latestReceipt, data?.service]);

  const chartReceipts = useMemo(() => {
    const list = (data?.receipts ?? []).slice(0, 6).reverse();
    return list;
  }, [data?.receipts]);

  const maxChartCents = useMemo(
    () => Math.max(100, ...chartReceipts.map((r) => r.totalCents)),
    [chartReceipts],
  );

  async function handleLogout() {
    const ok = await confirm({
      title: '¿Cerrar sesión?',
      description: 'Podrás volver a ingresar cuando quieras con tu DNI registrado.',
      confirmLabel: 'Cerrar sesión',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;
    await logout();
    navigate('/login');
  }

  const displayName = data?.fullName || user?.fullName || 'Cliente';
  const firstName = displayName.trim().split(/\s+/)[0] || 'Cliente';
  const downMax = data?.service?.downloadMbps ?? null;
  const downMin = downMax !== null ? Math.round(downMax * 0.7) : null;
  const upMax = data?.service?.uploadMbps ?? null;
  const upMin = upMax !== null ? Math.round(upMax * 0.7) : null;
  const latestActa = data?.installations?.[0] ?? null;
  const activeCurrency = latestReceipt?.currency || data?.service?.currency || 'PEN';
  const cycleStartIso = latestReceipt?.issuedAt ?? new Date().toISOString();
  const cycleDueIso = latestReceipt?.dueDate ?? addDays(cycleStartIso, 15);
  const cycleEndIso = addDays(cycleStartIso, 30);

  return (
    <div
      className="min-h-dvh flex flex-col overflow-x-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Header */}
      {selectedReceipt ? (
        <header className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between gap-3 print:hidden">
          <button
            type="button"
            onClick={() => setSelectedReceiptId(null)}
            aria-label="Volver"
            className="w-10 h-10 rounded-full flex items-center justify-center border cursor-pointer transition-all active:scale-95"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold font-mono">{selectedReceipt.code}</span>
          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Imprimir"
            className="w-10 h-10 rounded-full flex items-center justify-center border cursor-pointer transition-all active:scale-95"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <Printer className="w-4 h-4" />
          </button>
        </header>
      ) : (
        <header className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold shrink-0 border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              {getInitials(displayName)}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight truncate">
                Hola, {firstName}
              </div>
              <div
                className="flex items-center gap-1 text-[11px] truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{data?.zone || data?.city || branding.tradeName}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Modo claro' : 'Modo oscuro'}
            className="w-10 h-10 rounded-full flex items-center justify-center border cursor-pointer transition-all active:scale-95 shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>
      )}

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-2 pb-32 space-y-4">
        {loading ? (
          <div className="py-20 flex items-center justify-center">
            <Loader2 className="w-5 h-5 animate-spin opacity-60" />
          </div>
        ) : !data ? (
          <div
            className="rounded-[1.75rem] border p-8 text-center text-sm"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
            }}
          >
            No se pudo cargar tu información de cliente.
          </div>
        ) : selectedReceipt ? (
          <ReceiptDocumentView receipt={selectedReceipt} branding={branding} showPrintButton />
        ) : activeTab === 'home' ? (
          <>
            {/* Bento Widgets Row */}
            <section className="grid grid-cols-2 gap-3.5">
              <div
                className="rounded-[1.75rem] border p-4 sm:p-5 space-y-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Velocidad
                  </span>
                  <Wifi className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
                </div>
                <div className="text-2xl font-bold tabular-nums leading-none">
                  {downMax ?? '—'}
                  <span className="text-xs font-medium ml-1" style={{ color: 'var(--text-muted)' }}>
                    Mbps
                  </span>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Mín. garant.: {downMin ?? '—'} Mbps (70%)
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('receipts')}
                className="rounded-[1.75rem] p-4 sm:p-5 space-y-2 text-left cursor-pointer transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div
                  className="text-xs"
                  style={{
                    color: 'color-mix(in srgb, var(--brand-primary-foreground) 72%, transparent)',
                  }}
                >
                  Recibos pendientes
                </div>
                <div className="text-2xl font-bold tabular-nums leading-none">
                  {pendingReceipts.length}
                </div>
                <div
                  className="text-[11px] truncate"
                  style={{
                    color: 'color-mix(in srgb, var(--brand-primary-foreground) 72%, transparent)',
                  }}
                >
                  {formatReceiptMoney(totalDueCents, activeCurrency)} c/IGV
                </div>
              </button>
            </section>

            {/* Quick Plan & Service Card */}
            <section
              className="rounded-[1.75rem] border p-5 space-y-3.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Plan contratado
                  </div>
                  <div className="text-base font-bold truncate mt-0.5">
                    {data.service?.name || 'Sin plan asignado'}
                  </div>
                </div>
                <span
                  className="px-3 py-1 rounded-full text-[11px] font-semibold shrink-0"
                  style={{
                    backgroundColor:
                      data.status === 'ACTIVE'
                        ? 'color-mix(in srgb, #059669 14%, transparent)'
                        : 'var(--bg-subtle)',
                    color: data.status === 'ACTIVE' ? '#059669' : 'var(--text-muted)',
                  }}
                >
                  {STATUS_LABEL[data.status] ?? data.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Dirección
                  </div>
                  <div className="font-semibold truncate mt-0.5">
                    {data.address || 'Sin dirección'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Documento
                  </div>
                  <div className="font-semibold font-mono mt-0.5">
                    {data.documentType}: {data.documentNumber || '—'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('contract')}
                  className="h-10 px-2 rounded-full border text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer min-w-0"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <FileSignature className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Contrato</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('receipts')}
                  className="h-10 px-2 rounded-full border text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer min-w-0"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <Receipt className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Recibos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('installations')}
                  className="h-10 px-2 rounded-full border text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer min-w-0"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Actas</span>
                </button>
              </div>
            </section>
          </>
        ) : activeTab === 'receipts' ? (
          /* ENTEL-INSPIRED BILLING HUB */
          <section className="space-y-4">
            {/* Hero Total a Pagar Card */}
            <div
              className="rounded-[1.75rem] border p-5 sm:p-6 space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 min-w-0">
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                    style={{
                      borderColor: pendingReceipts.length > 0 ? 'var(--brand-accent)' : '#059669',
                      backgroundColor:
                        pendingReceipts.length > 0
                          ? 'var(--md3-accent-container)'
                          : 'color-mix(in srgb, #059669 12%, transparent)',
                      color: pendingReceipts.length > 0 ? 'var(--brand-accent)' : '#059669',
                    }}
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>
                      {pendingReceipts.length > 0 ? 'Recibo disponible' : 'Estás al día'}
                    </span>
                  </span>

                  <div>
                    <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                      Total a pagar:
                    </div>
                    <div className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums mt-0.5">
                      {formatReceiptMoney(totalDueCents, activeCurrency)}
                    </div>
                    {latestReceipt && (
                      <div className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        Vence: {shortDate(latestReceipt.dueDate)}
                      </div>
                    )}
                  </div>
                </div>

                <span
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--md3-accent-container)',
                    color: 'var(--brand-accent)',
                  }}
                >
                  <Receipt className="w-6 h-6" />
                </span>
              </div>

              <div className="space-y-2.5 pt-1">
                {latestReceipt && (
                  <button
                    type="button"
                    onClick={() => setSelectedReceiptId(latestReceipt.id)}
                    className="w-full h-12 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    <Download className="w-4 h-4" />
                    <span>Ver recibo</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCycleModalOpen(true)}
                  className="w-full h-11 rounded-full border text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                  style={{
                    borderColor: 'var(--brand-primary)',
                    backgroundColor: 'transparent',
                    color: 'var(--brand-primary)',
                  }}
                >
                  <CalendarDays className="w-4 h-4" />
                  <span>Ciclo de facturación</span>
                </button>
              </div>
            </div>

            {/* 2-Column Quick Actions (matches Entel card) */}
            <div
              className="rounded-[1.75rem] border p-3 grid grid-cols-2 divide-x"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab('contract')}
                className="p-3 flex flex-col items-center text-center gap-2 cursor-pointer rounded-xl hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <FileSignature className="w-5 h-5" style={{ color: 'var(--brand-accent)' }} />
                <span className="text-xs font-medium">Ver mi contrato</span>
              </button>
              <button
                type="button"
                onClick={() => setCycleModalOpen(true)}
                className="p-3 flex flex-col items-center text-center gap-2 cursor-pointer rounded-xl hover:bg-[var(--bg-subtle)] transition-colors"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <CalendarDays className="w-5 h-5" style={{ color: 'var(--brand-accent)' }} />
                <span className="text-xs font-medium">Ciclo de facturación</span>
              </button>
            </div>

            {/* Historial de recibos + Bar Chart (Entel style) */}
            <section className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold">Historial de recibos</h2>
                <button
                  type="button"
                  onClick={() => setShowReceiptList((v) => !v)}
                  className="text-xs font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                  style={{ color: 'var(--brand-accent)' }}
                >
                  <span>{showReceiptList ? 'Ver gráfico' : 'Ir a detalle'}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {data.receipts.length === 0 ? (
                <div
                  className="rounded-[1.75rem] border p-8 text-center text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-muted)',
                  }}
                >
                  Aún no tienes recibos emitidos.
                </div>
              ) : !showReceiptList ? (
                <div
                  className="rounded-[1.75rem] border p-5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--md3-elevation-1)',
                  }}
                >
                  <div className="flex items-end justify-around gap-3 h-40 pt-6">
                    {chartReceipts.map((r, idx) => {
                      const pct = Math.max(24, Math.round((r.totalCents / maxChartCents) * 100));
                      const isLatestPending =
                        r.status === 'PENDING' ||
                        r.status === 'OVERDUE' ||
                        idx === chartReceipts.length - 1;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedReceiptId(r.id)}
                          className="flex-1 max-w-[56px] flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                        >
                          <span className="text-[10px] font-mono tabular-nums font-semibold truncate max-w-full">
                            {formatReceiptMoney(r.totalCents, r.currency)}
                          </span>
                          <div
                            className="w-9 rounded-t-xl transition-all duration-300 group-hover:opacity-85"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: isLatestPending
                                ? 'var(--brand-accent)'
                                : 'var(--brand-primary)',
                            }}
                          />
                          <span
                            className="text-[10px] font-mono truncate max-w-full"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {r.periodLabel.slice(0, 3)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.receipts.map((r) => {
                    const meta = RECEIPT_STATUS_META[r.status] ?? RECEIPT_STATUS_META.PENDING;
                    return (
                      <div
                        key={r.id}
                        onClick={() => setSelectedReceiptId(r.id)}
                        className="rounded-[1.5rem] border p-4 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.99] space-y-2.5"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          boxShadow: 'var(--md3-elevation-1)',
                        }}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-bold font-mono">{r.code}</div>
                            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {r.periodLabel} · Vence {formatReceiptDate(r.dueDate)}
                            </div>
                          </div>
                          <span
                            className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                            style={{ backgroundColor: meta.bg, color: meta.color }}
                          >
                            {meta.label}
                          </span>
                        </div>

                        <div
                          className="flex items-center justify-between pt-2 border-t text-xs"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <span style={{ color: 'var(--text-muted)' }}>Total con IGV</span>
                          <span className="font-bold font-mono tabular-nums">
                            {formatReceiptMoney(r.totalCents, r.currency)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </section>
        ) : activeTab === 'contract' ? (
          <section className="space-y-4">
            <article
              className="rounded-[1.75rem] border bg-white text-zinc-900 p-5 sm:p-7 space-y-5 shadow-sm"
              style={{ borderColor: '#e4e4e7' }}
            >
              <header className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-zinc-200">
                <div className="space-y-1.5">
                  {branding.logoLightUrl || branding.logoDarkUrl ? (
                    <img
                      src={(branding.logoLightUrl || branding.logoDarkUrl)!}
                      alt={branding.tradeName}
                      className="h-8 max-w-[160px] object-contain"
                    />
                  ) : (
                    <h2 className="text-base font-bold" style={{ color: branding.accentColor }}>
                      {branding.tradeName} — Internet Fijo FTTH
                    </h2>
                  )}
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Contrato de prestación del servicio
                  </div>
                  <div className="text-[11px] text-zinc-500">{branding.legalName}</div>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="print:hidden h-9 px-3.5 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: branding.accentColor }}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir</span>
                </button>
              </header>

              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4 space-y-2 text-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: branding.accentColor }}>
                  Datos del abonado
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="text-zinc-500">Nombre / Razón social:</span>{' '}
                    <strong>{data.fullName}</strong>
                  </div>
                  <div>
                    <span className="text-zinc-500">Documento:</span>{' '}
                    <strong className="font-mono">
                      {data.documentType}: {data.documentNumber || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-zinc-500">Correo:</span>{' '}
                    <strong>{data.email || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-zinc-500">Teléfono:</span>{' '}
                    <strong>{data.phone || '—'}</strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-zinc-500">Dirección de instalación:</span>{' '}
                    <strong>
                      {[data.address, data.zone, data.city].filter(Boolean).join(' · ') || '—'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: branding.accentColor }}>
                  Servicio contratado
                </div>
                <p className="text-zinc-700 leading-relaxed">
                  Plan tarifario: <strong>{data.service?.name || 'Internet Fijo FTTH'}</strong> ·
                  Tarifa:{' '}
                  <strong>
                    {data.service
                      ? formatReceiptMoney(data.service.priceCents, data.service.currency)
                      : '—'}
                  </strong>{' '}
                  por 30 días · Tecnología: <strong>FTTH</strong> · Descarga:{' '}
                  <strong>Ilimitada</strong>. <strong>Todos los precios incluyen IGV.</strong>
                </p>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-zinc-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr style={{ backgroundColor: branding.accentColor, color: '#ffffff' }}>
                      <th className="py-2 px-3 text-left font-semibold" colSpan={2}>
                        <span className="inline-flex items-center gap-1">
                          <ArrowDown className="w-3.5 h-3.5" /> Bajada (Descarga) Mbps
                        </span>
                      </th>
                      <th className="py-2 px-3 text-left font-semibold border-l border-white/20" colSpan={2}>
                        <span className="inline-flex items-center gap-1">
                          <ArrowUp className="w-3.5 h-3.5" /> Subida (Carga) Mbps
                        </span>
                      </th>
                    </tr>
                    <tr className="bg-zinc-100 text-zinc-700 border-b border-zinc-200">
                      <th className="py-1.5 px-3 text-left font-medium">Máxima</th>
                      <th className="py-1.5 px-3 text-left font-medium">Mín. garantizada (70%)</th>
                      <th className="py-1.5 px-3 text-left font-medium border-l border-zinc-200">Máxima</th>
                      <th className="py-1.5 px-3 text-left font-medium">Mín. garantizada (70%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="font-mono font-bold text-sm">
                      <td className="py-2.5 px-3">{downMax ?? '—'}</td>
                      <td className="py-2.5 px-3">{downMin ?? '—'}</td>
                      <td className="py-2.5 px-3 border-l border-zinc-200">{upMax ?? '—'}</td>
                      <td className="py-2.5 px-3">{upMin ?? '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="pt-6 grid grid-cols-2 gap-6 text-center text-xs">
                <div>
                  <div className="h-14 flex items-end justify-center">
                    {latestActa?.technicianSignature ? (
                      <img
                        src={latestActa.technicianSignature}
                        alt="Firma empresa"
                        className="h-14 object-contain"
                      />
                    ) : null}
                  </div>
                  <div className="border-t border-zinc-400 pt-1.5 font-semibold">
                    {branding.legalName}
                  </div>
                </div>
                <div>
                  <div className="h-14 flex items-end justify-center">
                    {latestActa?.customerSignature ? (
                      <img
                        src={latestActa.customerSignature}
                        alt="Firma abonado"
                        className="h-14 object-contain"
                      />
                    ) : null}
                  </div>
                  <div className="border-t border-zinc-400 pt-1.5 font-semibold">
                    {data.fullName}
                  </div>
                  <div className="text-[10px] text-zinc-500">Abonado</div>
                </div>
              </div>
            </article>
          </section>
        ) : activeTab === 'installations' ? (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold px-1">
              Actas de instalación ({data.installations.length})
            </h2>

            {data.installations.length === 0 ? (
              <div
                className="rounded-[1.75rem] border p-8 text-center text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-muted)',
                }}
              >
                No hay actas de instalación registradas.
              </div>
            ) : (
              data.installations.map((inst) => (
                <div
                  key={inst.id}
                  className="rounded-[1.5rem] border p-4 space-y-3"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    boxShadow: 'var(--md3-elevation-1)',
                  }}
                >
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        Acta
                      </div>
                      <div className="font-semibold font-mono truncate mt-0.5">
                        {inst.code || 'Sin código'}
                      </div>
                    </div>
                    <div className="min-w-0 text-right">
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        Fecha
                      </div>
                      <div className="font-medium tabular-nums mt-0.5">
                        {formatReceiptDate(inst.installedAt)}
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 pt-2 border-t"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      {INST_STATUS_LABEL[inst.status] ?? inst.status}
                    </span>

                    {inst.shareToken && (
                      <a
                        href={`/admin/actas/${inst.shareToken}`}
                        className="h-8 px-3.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Ver acta</span>
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </section>
        ) : (
          <section className="space-y-4">
            <div
              className="rounded-[1.75rem] p-6 flex flex-col items-center text-center gap-3"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
                boxShadow: 'var(--md3-elevation-2)',
              }}
            >
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center text-lg font-bold"
                style={{
                  backgroundColor:
                    'color-mix(in srgb, var(--brand-primary-foreground) 16%, transparent)',
                }}
              >
                {getInitials(displayName)}
              </div>
              <div>
                <div className="text-lg font-semibold">{displayName}</div>
                <div
                  className="text-xs font-mono mt-0.5"
                  style={{
                    color: 'color-mix(in srgb, var(--brand-primary-foreground) 72%, transparent)',
                  }}
                >
                  {data.documentType}: {data.documentNumber}
                </div>
              </div>
            </div>

            <div
              className="rounded-[1.75rem] border overflow-hidden"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <div
                className="p-4 flex items-center justify-between gap-3 border-b"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-sm font-medium">Proveedor</div>
                <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  {branding.tradeName}
                </div>
              </div>
              {data.phone && (
                <div
                  className="p-4 flex items-center justify-between gap-3 border-b"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="text-sm font-medium">Teléfono</div>
                  <div
                    className="text-xs font-medium inline-flex items-center gap-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{data.phone}</span>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <div className="text-sm font-medium">Apariencia</div>
                <div
                  className="inline-flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {isDark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  <span>{isDark ? 'Oscuro' : 'Claro'}</span>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full h-12 rounded-full border text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
              style={{
                borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
                backgroundColor: 'var(--md3-danger-container)',
                color: 'var(--brand-danger)',
              }}
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión</span>
            </button>
          </section>
        )}
      </main>

      {/* Docked Full-Width Bottom Nav (Customer Portal only) */}
      {!selectedReceipt && (
        <nav
          aria-label="Navegación de cliente"
          className="print:hidden fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur-xl"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          <div className="max-w-2xl mx-auto h-16 px-2 grid grid-cols-5 items-center">
            {(
              [
                { id: 'home', label: 'Inicio', icon: Home },
                { id: 'contract', label: 'Contrato', icon: FileSignature },
                { id: 'receipts', label: 'Recibos', icon: Receipt },
                { id: 'installations', label: 'Actas', icon: ClipboardCheck },
                { id: 'profile', label: 'Perfil', icon: User },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-label={tab.label}
                  title={tab.label}
                  className="h-11 mx-auto w-14 rounded-2xl inline-flex items-center justify-center transition-all duration-150 cursor-pointer active:scale-95"
                  style={{
                    backgroundColor: active ? 'var(--md3-accent-container)' : 'transparent',
                    color: active ? 'var(--brand-primary)' : 'var(--text-muted)',
                  }}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Bottom-Up Billing Cycle Modal (Entel style) */}
      {cycleModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-6 bg-black/55 backdrop-blur-sm animate-md3-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => setCycleModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-[1.75rem] border p-6 space-y-5 animate-md3-sheet-up"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-3)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-center -mt-2" aria-hidden="true">
                <span
                  className="w-10 h-1 rounded-full opacity-25"
                  style={{ backgroundColor: 'var(--text-primary)' }}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold">Tu ciclo de facturación</h3>
                <button
                  type="button"
                  onClick={() => setCycleModalOpen(false)}
                  aria-label="Cerrar"
                  className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 3-Dot Horizontal Timeline */}
              <div
                className="rounded-2xl border p-5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="grid grid-cols-3 text-center text-[11px] font-semibold mb-2">
                  <span>Inicio</span>
                  <span style={{ color: 'var(--brand-accent)' }}>Vence</span>
                  <span>Fin</span>
                </div>
                <div className="grid grid-cols-3 text-center text-[10px] font-mono tabular-nums mb-3" style={{ color: 'var(--text-muted)' }}>
                  <span>{shortDate(cycleStartIso)}</span>
                  <span>{shortDate(cycleDueIso)}</span>
                  <span>{shortDate(cycleEndIso)}</span>
                </div>

                <div className="relative flex items-center justify-between px-4">
                  <div
                    className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-0.5"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                  />
                  <span
                    className="relative z-10 w-6 h-6 rounded-full"
                    style={{ backgroundColor: 'var(--brand-primary)' }}
                  />
                  <span
                    className="relative z-10 w-6 h-6 rounded-full"
                    style={{ backgroundColor: 'var(--brand-accent)' }}
                  />
                  <span
                    className="relative z-10 w-6 h-6 rounded-full"
                    style={{ backgroundColor: 'var(--brand-primary)' }}
                  />
                </div>

                <div className="grid grid-cols-3 text-center text-[10px] mt-3 leading-tight" style={{ color: 'var(--text-muted)' }}>
                  <span>Renovación del plan</span>
                  <span>Último día de pago</span>
                  <span>Fin del ciclo</span>
                </div>
              </div>

              <div
                className="rounded-2xl p-3.5 flex items-start gap-2.5 text-xs leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--brand-accent)' }} />
                <span>
                  <strong style={{ color: 'var(--text-primary)' }}>Recuerda:</strong> Si no pagas a
                  tiempo, tu servicio puede suspenderse hasta regularizar tu recibo.
                </span>
              </div>

              <button
                type="button"
                onClick={() => setCycleModalOpen(false)}
                className="w-full h-11 rounded-full text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                Entendido
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
