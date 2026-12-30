import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Backpack,
  Check,
  ChevronRight,
  ClipboardCheck,
  FileSignature,
  Home,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sun,
  User,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { SignaturePad } from '../components/SignaturePad.js';
import { BackpackPage } from './BackpackPage.js';

type TechTab = 'home' | 'installations' | 'backpack' | 'profile';
type StatusFilter = 'ALL' | 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';
type ActionableStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';

interface InstallationItem {
  id: string;
  code: string | null;
  status: string;
  installedAt: string;
  address: string | null;
  city: string | null;
  zone: string | null;
  routerModel: string | null;
  shareToken: string | null;
  technicianId: string | null;
  customerSignature?: string | null;
  customer?: {
    id?: string;
    fullName: string;
    phone: string | null;
    email?: string | null;
    address?: string | null;
    city?: string | null;
    zone?: string | null;
  } | null;
  service?: {
    id?: string;
    name: string;
    priceCents?: number | null;
    currency?: string | null;
    downloadMbps?: number | null;
    uploadMbps?: number | null;
  } | null;
}

const STATUS_META: Record<string, { label: string; color: string; bg: string; step: number }> = {
  DRAFT: { label: 'Borrador', color: 'var(--text-muted)', bg: 'var(--bg-subtle)', step: 0 },
  SCHEDULED: {
    label: 'Programada',
    color: 'var(--brand-accent)',
    bg: 'var(--md3-accent-container)',
    step: 0,
  },
  IN_PROGRESS: {
    label: 'En progreso',
    color: '#d97706',
    bg: 'color-mix(in srgb, #d97706 14%, transparent)',
    step: 1,
  },
  INSTALLED: {
    label: 'Completada',
    color: '#059669',
    bg: 'color-mix(in srgb, #059669 14%, transparent)',
    step: 2,
  },
  COMPLETED: {
    label: 'Completada',
    color: '#059669',
    bg: 'color-mix(in srgb, #059669 14%, transparent)',
    step: 2,
  },
  CANCELLED: {
    label: 'Cancelada',
    color: 'var(--brand-danger)',
    bg: 'var(--md3-danger-container)',
    step: 0,
  },
};

function getInitials(name?: string | null) {
  if (!name) return 'TC';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatPrice(cents?: number | null, currency?: string | null) {
  if (typeof cents !== 'number') return null;
  const code = currency || 'PEN';
  try {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: code }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}

export function TechnicianAppPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const { company, isDark, toggleTheme } = useSystemConfig();

  const [activeTab, setActiveTab] = useState<TechTab>('home');
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [items, setItems] = useState<InstallationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // WhatsApp (Octuvia) floating bottom modal
  const [waOpen, setWaOpen] = useState(false);
  const [waMessage, setWaMessage] = useState('');
  const [sendingWa, setSendingWa] = useState(false);

  // Contract sign floating modal
  const [contractItem, setContractItem] = useState<InstallationItem | null>(null);
  const [signatureDraft, setSignatureDraft] = useState('');
  const [savingSignature, setSavingSignature] = useState(false);

  const loadInstallations = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<InstallationItem[]>('/admin/api/v1/installations?limit=50');
    setLoading(false);
    if (res.ok && Array.isArray(res.data)) {
      setItems(res.data);
    }
  }, []);

  useEffect(() => {
    void loadInstallations();
  }, [loadInstallations]);

  const myItems = useMemo(() => {
    if (!user) return items;
    const assigned = items.filter((i) => i.technicianId === user.id);
    return assigned.length > 0 ? assigned : items;
  }, [items, user]);

  const selectedItem = useMemo(
    () => (selectedId ? items.find((i) => i.id === selectedId) ?? null : null),
    [items, selectedId],
  );

  const stats = useMemo(() => {
    const completed = myItems.filter(
      (i) => i.status === 'COMPLETED' || i.status === 'INSTALLED',
    ).length;
    const inProgress = myItems.filter((i) => i.status === 'IN_PROGRESS').length;
    const scheduled = myItems.filter(
      (i) => i.status === 'SCHEDULED' || i.status === 'DRAFT',
    ).length;
    const total = myItems.length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { completed, inProgress, scheduled, total, pct };
  }, [myItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myItems.filter((i) => {
      if (filter === 'COMPLETED' && i.status !== 'COMPLETED' && i.status !== 'INSTALLED') {
        return false;
      }
      if (filter === 'SCHEDULED' && i.status !== 'SCHEDULED' && i.status !== 'DRAFT') {
        return false;
      }
      if (filter === 'IN_PROGRESS' && i.status !== 'IN_PROGRESS') {
        return false;
      }
      if (!q) return true;
      return (
        (i.code ?? '').toLowerCase().includes(q) ||
        (i.customer?.fullName ?? '').toLowerCase().includes(q) ||
        (i.address ?? '').toLowerCase().includes(q) ||
        (i.zone ?? '').toLowerCase().includes(q)
      );
    });
  }, [myItems, filter, search]);

  const activeTracking = useMemo(() => {
    return (
      myItems.find((i) => i.status === 'IN_PROGRESS') ??
      myItems.find((i) => i.status === 'SCHEDULED') ??
      myItems[0] ??
      null
    );
  }, [myItems]);

  const firstName = user?.fullName?.trim().split(/\s+/)[0] || 'Técnico';

  async function handleLogout() {
    const ok = await confirm({
      title: '¿Cerrar sesión?',
      description: 'Tendrás que volver a ingresar con tu correo o PIN para acceder a tus actas.',
      confirmLabel: 'Cerrar sesión',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;
    await logout();
    navigate('/login');
  }

  async function handleChangeStatus(item: InstallationItem, nextStatus: ActionableStatus) {
    if (item.status === nextStatus) return;
    const label = STATUS_META[nextStatus]?.label ?? nextStatus;
    const ok = await confirm({
      title: `Cambiar estado a "${label}"`,
      description: `Se actualizará el estado del acta ${item.code || ''} para ${item.customer?.fullName || 'el cliente'}.`,
      confirmLabel: `Marcar ${label}`,
      cancelLabel: 'Cancelar',
    });
    if (!ok) return;

    setUpdatingStatus(true);
    try {
      const res = await apiFetch<InstallationItem>(`/admin/api/v1/installations/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, status: nextStatus } : row)),
        );
        showToast({ variant: 'success', title: `Estado actualizado a ${label}` });
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setUpdatingStatus(false);
    }
  }

  function openWhatsAppModal(item: InstallationItem) {
    const customerName = item.customer?.fullName?.split(/\s+/)[0] || 'cliente';
    setWaMessage(
      `Hola ${customerName}, soy ${firstName} del equipo técnico de ${company.tradeName}. Te escribo sobre tu instalación ${item.code || ''}.`,
    );
    setWaOpen(true);
  }

  async function handleSendWhatsApp(e: FormEvent) {
    e.preventDefault();
    if (!selectedItem || !waMessage.trim()) return;
    setSendingWa(true);
    try {
      const res = await apiFetch<{ sent: boolean; octuvia?: { ok?: boolean; error?: string } }>(
        `/admin/api/v1/installations/${selectedItem.id}/notify-whatsapp`,
        {
          method: 'POST',
          body: JSON.stringify({ message: waMessage.trim() }),
        },
      );
      if (res.ok) {
        showToast({
          variant: 'success',
          title: 'Mensaje enviado por WhatsApp',
          description: res.data.octuvia?.ok === false
            ? 'Guardado en Mensajes (Octuvia no está activo o respondió error).'
            : 'Despachado correctamente vía Octuvia.',
        });
        setWaOpen(false);
      } else {
        showToast({ variant: 'error', title: 'No se pudo enviar', description: res.error.message });
      }
    } finally {
      setSendingWa(false);
    }
  }

  async function handleSaveContractSignature() {
    if (!contractItem) return;
    if (!signatureDraft) {
      showToast({ variant: 'error', title: 'Dibuja la firma del cliente antes de guardar.' });
      return;
    }
    setSavingSignature(true);
    try {
      const res = await apiFetch<InstallationItem>(
        `/admin/api/v1/installations/${contractItem.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            customerSignature: signatureDraft,
            signedByName: contractItem.customer?.fullName ?? null,
          }),
        },
      );
      if (res.ok) {
        setItems((prev) =>
          prev.map((row) =>
            row.id === contractItem.id ? { ...row, customerSignature: signatureDraft } : row,
          ),
        );
        showToast({ variant: 'success', title: 'Firma del contrato guardada' });
        setContractItem(null);
        setSignatureDraft('');
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSavingSignature(false);
    }
  }

  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - stats.pct / 100);

  return (
    <div
      className="min-h-dvh flex flex-col overflow-x-hidden md3-responsive md3-field-app"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Header */}
      {selectedItem ? (
        <header className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            aria-label="Volver"
            className="w-10 h-10 rounded-full flex items-center justify-center border cursor-pointer transition-all active:scale-95 shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <span className="text-sm font-semibold tracking-tight">Detalles</span>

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
      ) : (
        <header className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold shrink-0 border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              {getInitials(user?.fullName)}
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
                <span className="truncate">{company.tradeName} · Técnico</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadInstallations()}
              aria-label="Actualizar actas"
              className="w-10 h-10 rounded-full flex items-center justify-center border cursor-pointer transition-all active:scale-95"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Modo claro' : 'Modo oscuro'}
              className="w-10 h-10 rounded-full flex items-center justify-center border cursor-pointer transition-all active:scale-95"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-2 pb-32 space-y-4">
        {selectedItem ? (
          <InstallationDetailView
            item={selectedItem}
            updatingStatus={updatingStatus}
            onChangeStatus={(s) => void handleChangeStatus(selectedItem, s)}
            onOpenWhatsApp={() => openWhatsAppModal(selectedItem)}
            onEditFull={() => navigate(`/installations/${selectedItem.id}/edit`)}
            onOpenContract={() => {
              setContractItem(selectedItem);
              setSignatureDraft(selectedItem.customerSignature || '');
            }}
          />
        ) : activeTab === 'home' ? (
          <>
            {/* Bento KPI Widgets Row */}
            <section className="grid grid-cols-2 gap-3.5">
              {/* Surface card with vertical mini progress bars */}
              <div
                className="rounded-[1.75rem] border p-4 sm:p-5 flex flex-col justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Resumen
                  </span>
                  <span
                    className="text-lg font-bold tabular-nums leading-none"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {stats.pct}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 items-end h-12">
                  {[
                    {
                      label: 'Pend.',
                      count: stats.scheduled,
                      color: 'var(--brand-accent)',
                    },
                    {
                      label: 'Prog.',
                      count: stats.inProgress,
                      color: '#d97706',
                    },
                    {
                      label: 'Listo',
                      count: stats.completed,
                      color: '#059669',
                    },
                  ].map((b) => {
                    const h =
                      stats.total > 0 ? Math.max(18, Math.round((b.count / stats.total) * 100)) : 18;
                    return (
                      <div key={b.label} className="flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          className="w-full rounded-full overflow-hidden flex items-end"
                          style={{ height: '32px', backgroundColor: 'var(--bg-subtle)' }}
                        >
                          <div
                            className="w-full rounded-full transition-all duration-300"
                            style={{ height: `${h}%`, backgroundColor: b.color }}
                          />
                        </div>
                        <span className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {b.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Brand primary card with SVG progress ring */}
              <div
                className="rounded-[1.75rem] p-4 sm:p-5 flex flex-col justify-between gap-3"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className="text-xs"
                      style={{
                        color: 'color-mix(in srgb, var(--brand-primary-foreground) 72%, transparent)',
                      }}
                    >
                      Pendientes
                    </div>
                    <div className="text-2xl font-bold tabular-nums mt-0.5 leading-none">
                      {stats.scheduled + stats.inProgress}
                    </div>
                  </div>
                  <svg width="52" height="52" viewBox="0 0 56 56" className="shrink-0 -rotate-90">
                    <circle
                      cx="28"
                      cy="28"
                      r={ringRadius}
                      fill="none"
                      stroke="color-mix(in srgb, var(--brand-primary-foreground) 22%, transparent)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r={ringRadius}
                      fill="none"
                      stroke="var(--brand-primary-foreground)"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                </div>
                <div
                  className="text-[11px] truncate"
                  style={{
                    color: 'color-mix(in srgb, var(--brand-primary-foreground) 72%, transparent)',
                  }}
                >
                  {stats.inProgress} en progreso ahora
                </div>
              </div>
            </section>

            {/* Modern Client Card with nested Ver acta & Contrato cards */}
            {activeTracking && (
              <section
                className="rounded-[1.75rem] border p-4 sm:p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div
                  onClick={() => setSelectedId(activeTracking.id)}
                  className="flex items-center justify-between gap-3.5 cursor-pointer transition-opacity hover:opacity-85 active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <User className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {activeTracking.customer?.fullName || 'Cliente'}
                      </div>
                      <div
                        className="text-xs font-medium truncate mt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {activeTracking.service?.name || 'Plan Internet Fijo'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="px-2.5 py-1 rounded-full text-[10px] font-semibold"
                      style={{
                        backgroundColor: (STATUS_META[activeTracking.status] ?? STATUS_META.DRAFT).bg,
                        color: (STATUS_META[activeTracking.status] ?? STATUS_META.DRAFT).color,
                      }}
                    >
                      {(STATUS_META[activeTracking.status] ?? STATUS_META.DRAFT).label}
                    </span>
                    <ChevronRight className="w-4 h-4 opacity-40" />
                  </div>
                </div>

                {/* Action Cards nested inside Client Card */}
                <div
                  className="grid grid-cols-2 gap-3 pt-4 border-t"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/installations/${activeTracking.id}/edit`)}
                    className="rounded-2xl border p-3.5 text-left flex items-center gap-3 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.98]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <ClipboardCheck className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">Ver acta</div>
                      <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                        Abrir y editar
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setContractItem(activeTracking);
                      setSignatureDraft(activeTracking.customerSignature || '');
                    }}
                    className="rounded-2xl border p-3.5 text-left flex items-center gap-3 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.98]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: activeTracking.customerSignature
                          ? 'color-mix(in srgb, #059669 14%, transparent)'
                          : 'var(--md3-accent-container)',
                        color: activeTracking.customerSignature ? '#059669' : 'var(--brand-accent)',
                      }}
                    >
                      <FileSignature className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">Contrato</div>
                      <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {activeTracking.customerSignature ? 'Firmado' : 'Revisar y firmar'}
                      </div>
                    </div>
                  </button>
                </div>
              </section>
            )}
          </>
        ) : activeTab === 'installations' ? (
          <section className="space-y-4">
            {/* Pill Search Bar */}
            <div
              className="h-12 pl-4 pr-1.5 rounded-full border flex items-center gap-2.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por código, cliente o zona..."
                className="flex-1 min-w-0 bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                aria-label="Filtrar actas"
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>

            {showFilters && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
                {(
                  [
                    { id: 'ALL', label: 'Todas' },
                    { id: 'SCHEDULED', label: 'Programadas' },
                    { id: 'IN_PROGRESS', label: 'En progreso' },
                    { id: 'COMPLETED', label: 'Completadas' },
                  ] as const
                ).map((chip) => {
                  const active = filter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilter(chip.id)}
                      className="h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap border transition-all cursor-pointer active:scale-95"
                      style={{
                        backgroundColor: active ? 'var(--brand-primary)' : 'var(--bg-surface)',
                        borderColor: active ? 'transparent' : 'var(--border-subtle)',
                        color: active ? 'var(--brand-primary-foreground)' : 'var(--text-muted)',
                      }}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">Mis actas ({filteredItems.length})</h2>
              <button
                type="button"
                onClick={() => navigate('/installations/new')}
                className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva acta</span>
              </button>
            </div>

            {loading ? (
              <div className="py-12 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin opacity-60" />
              </div>
            ) : filteredItems.length === 0 ? (
              <div
                className="rounded-[1.75rem] border p-8 text-center text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-muted)',
                }}
              >
                Sin actas que coincidan con tu búsqueda.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredItems.map((inst) => (
                  <ActivityCard
                    key={inst.id}
                    item={inst}
                    onSelect={() => setSelectedId(inst.id)}
                  />
                ))}
              </div>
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
                {getInitials(user?.fullName)}
              </div>
              <div>
                <div className="text-lg font-semibold">{user?.fullName}</div>
                <div
                  className="text-xs font-mono mt-0.5"
                  style={{
                    color: 'color-mix(in srgb, var(--brand-primary-foreground) 72%, transparent)',
                  }}
                >
                  {user?.email}
                </div>
              </div>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--brand-primary-foreground)',
                  color: 'var(--brand-primary)',
                }}
              >
                <Lock className="w-3 h-3" />
                <span>{user?.role.name ?? 'Técnico'} · Fijo</span>
              </span>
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
                <div className="text-sm font-medium">Empresa activa</div>
                <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  {user?.activeTenant?.name ?? company.tradeName}
                </div>
              </div>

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

        {activeTab === 'backpack' && (
          <section className="space-y-4">
            <BackpackPage />
          </section>
        )}
      </main>

      {/* Floating Pill Bottom Nav */}
      {!selectedItem && (
        <nav
          aria-label="Navegación de técnico"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 p-1.5 rounded-full border backdrop-blur-xl flex items-center gap-1"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
            boxShadow: 'var(--md3-elevation-3)',
            marginBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          {(
            [
              { id: 'home', label: 'Inicio', icon: Home },
              { id: 'installations', label: 'Actas', icon: ClipboardCheck },
              { id: 'backpack', label: 'Mochila', icon: Backpack },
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
                className="w-12 h-11 rounded-full inline-flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-95"
                style={{
                  backgroundColor: active ? 'var(--brand-primary)' : 'transparent',
                  color: active ? 'var(--brand-primary-foreground)' : 'var(--text-muted)',
                }}
              >
                <Icon className="w-5 h-5 shrink-0" />
              </button>
            );
          })}
        </nav>
      )}

      {/* Floating Bottom-Up Contract Sign Modal */}
      {contractItem &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-6 bg-black/55 backdrop-blur-sm animate-md3-backdrop overflow-y-auto"
            role="dialog"
            aria-modal="true"
            onClick={() => !savingSignature && setContractItem(null)}
          >
            <div
              className="w-full max-w-lg max-h-[90dvh] rounded-[1.75rem] border overflow-hidden flex flex-col animate-md3-sheet-up"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-3)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-center pt-3 pb-1 shrink-0" aria-hidden="true">
                <span
                  className="w-10 h-1 rounded-full opacity-25"
                  style={{ backgroundColor: 'var(--text-primary)' }}
                />
              </div>

              <div
                className="px-5 py-3 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <h3 className="text-sm font-semibold">Contrato de servicio</h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {contractItem.customer?.fullName}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingSignature}
                  onClick={() => setContractItem(null)}
                  className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-5 space-y-4">
                <div className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200">
                    {company.logoLightUrl || company.logoDarkUrl ? (
                      <img
                        src={(company.logoLightUrl || company.logoDarkUrl)!}
                        alt={company.tradeName}
                        className="h-7 max-w-[130px] object-contain"
                      />
                    ) : (
                      <span className="font-bold text-sm">{company.tradeName}</span>
                    )}
                    <span className="text-[10px] font-mono text-zinc-500">v1.0</span>
                  </div>

                  <div className="space-y-1">
                    <div>
                      <span className="text-zinc-500">Cliente:</span>{' '}
                      <strong>{contractItem.customer?.fullName || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">Plan:</span>{' '}
                      <strong>{contractItem.service?.name || 'Internet Fijo FTTH'}</strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">Dirección:</span>{' '}
                      <strong>
                        {[contractItem.address, contractItem.zone, contractItem.city]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </strong>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-zinc-200">
                    <table className="w-full text-[10px]">
                      <thead>
                        <tr style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}>
                          <th className="py-1.5 px-2 text-left" colSpan={2}>
                            <span className="inline-flex items-center gap-0.5">
                              <ArrowDown className="w-3 h-3" /> Bajada Mbps
                            </span>
                          </th>
                          <th className="py-1.5 px-2 text-left border-l border-white/20" colSpan={2}>
                            <span className="inline-flex items-center gap-0.5">
                              <ArrowUp className="w-3 h-3" /> Subida Mbps
                            </span>
                          </th>
                        </tr>
                        <tr className="bg-zinc-100 text-zinc-600 border-b border-zinc-200">
                          <th className="py-1 px-2 text-left font-medium">Máx</th>
                          <th className="py-1 px-2 text-left font-medium">Mín 70%</th>
                          <th className="py-1 px-2 text-left font-medium border-l border-zinc-200">Máx</th>
                          <th className="py-1 px-2 text-left font-medium">Mín 70%</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono font-bold">
                        <tr>
                          <td className="py-1.5 px-2">{contractItem.service?.downloadMbps ?? '—'}</td>
                          <td className="py-1.5 px-2">
                            {contractItem.service?.downloadMbps != null
                              ? Math.round(contractItem.service.downloadMbps * 0.7)
                              : '—'}
                          </td>
                          <td className="py-1.5 px-2 border-l border-zinc-200">
                            {contractItem.service?.uploadMbps ?? '—'}
                          </td>
                          <td className="py-1.5 px-2">
                            {contractItem.service?.uploadMbps != null
                              ? Math.round(contractItem.service.uploadMbps * 0.7)
                              : '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <SignaturePad
                  label="Firma del abonado"
                  value={signatureDraft}
                  onChange={setSignatureDraft}
                  disabled={savingSignature}
                />
              </div>

              <div
                className="px-5 py-3.5 border-t grid grid-cols-2 gap-2.5 shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  disabled={savingSignature}
                  onClick={() => setContractItem(null)}
                  className="h-10 rounded-full border text-xs font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingSignature}
                  onClick={() => void handleSaveContractSignature()}
                  className="h-10 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  {savingSignature && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{savingSignature ? 'Guardando...' : 'Guardar firma'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Floating Bottom-Up WhatsApp (Octuvia) Modal */}
      {waOpen &&
        selectedItem &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-6 bg-black/50 backdrop-blur-sm animate-md3-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => !sendingWa && setWaOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-[1.75rem] border p-6 space-y-4 animate-md3-sheet-up"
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

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold">Enviar WhatsApp</h3>
                  <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                    {selectedItem.customer?.fullName} · {selectedItem.customer?.phone || 'Sin teléfono'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWaOpen(false)}
                  className="p-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSendWhatsApp} className="space-y-3">
                <textarea
                  rows={4}
                  value={waMessage}
                  onChange={(e) => setWaMessage(e.target.value)}
                  placeholder="Escribe tu mensaje para el cliente..."
                  className="w-full p-3.5 text-sm rounded-2xl border outline-none resize-none transition-colors focus:border-[var(--brand-accent)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={sendingWa}
                    onClick={() => setWaOpen(false)}
                    className="h-11 rounded-full border text-xs font-semibold cursor-pointer"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={sendingWa || !waMessage.trim()}
                    className="h-11 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    {sendingWa ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>{sendingWa ? 'Enviando...' : 'Enviar'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function InstallationDetailView({
  item,
  updatingStatus,
  onChangeStatus,
  onOpenWhatsApp,
  onEditFull,
  onOpenContract,
}: {
  item: InstallationItem;
  updatingStatus: boolean;
  onChangeStatus: (status: ActionableStatus) => void;
  onOpenWhatsApp: () => void;
  onEditFull: () => void;
  onOpenContract: () => void;
}) {
  const meta = STATUS_META[item.status] ?? STATUS_META.DRAFT;
  const steps = ['Programada', 'En progreso', 'Completada'];
  const phone = item.customer?.phone?.trim() || '';
  const priceLabel = formatPrice(item.service?.priceCents, item.service?.currency);

  return (
    <div className="space-y-4">
      {/* Code + Progress Card */}
      <section
        className="rounded-[1.75rem] border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Código de acta
            </div>
            <div className="text-lg font-bold font-mono tracking-tight mt-0.5 truncate">
              {item.code || item.id.slice(0, 10).toUpperCase()}
            </div>
          </div>
          <span
            className="px-3 py-1 rounded-full text-xs font-semibold shrink-0"
            style={{ backgroundColor: meta.bg, color: meta.color }}
          >
            {meta.label}
          </span>
        </div>

        <ProgressTrack steps={steps} step={meta.step} />
      </section>

      {/* Customer & Plan Details Card */}
      <section
        className="rounded-[1.75rem] border p-5 space-y-3.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
          <Package className="w-4 h-4" />
          <span>Detalles del cliente y plan</span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span style={{ color: 'var(--text-muted)' }}>Cliente</span>
            <span className="font-semibold text-right">{item.customer?.fullName || '—'}</span>
          </div>

          <div className="flex items-start justify-between gap-3">
            <span style={{ color: 'var(--text-muted)' }}>Plan contratado</span>
            <span className="font-semibold text-right">
              {item.service?.name || 'Sin plan asignado'}
            </span>
          </div>

          {(item.service?.downloadMbps || item.service?.uploadMbps) && (
            <div className="flex items-center justify-between gap-3">
              <span style={{ color: 'var(--text-muted)' }}>Velocidad</span>
              <span className="font-semibold tabular-nums">
                {item.service.downloadMbps ?? '—'} / {item.service.uploadMbps ?? '—'} Mbps
              </span>
            </div>
          )}

          {priceLabel && (
            <div className="flex items-center justify-between gap-3">
              <span style={{ color: 'var(--text-muted)' }}>Precio</span>
              <span className="font-semibold tabular-nums">{priceLabel}</span>
            </div>
          )}

          <div className="flex items-start justify-between gap-3">
            <span style={{ color: 'var(--text-muted)' }}>Dirección</span>
            <span className="font-semibold text-right">
              {item.address || item.customer?.address || 'Sin dirección'}
            </span>
          </div>

          {(item.zone || item.city || item.customer?.zone || item.customer?.city) && (
            <div className="flex items-center justify-between gap-3">
              <span style={{ color: 'var(--text-muted)' }}>Ubicación</span>
              <span className="font-semibold text-right">
                {[item.zone || item.customer?.zone, item.city || item.customer?.city]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <span style={{ color: 'var(--text-muted)' }}>Teléfono</span>
            <span className="font-semibold font-mono tabular-nums">
              {phone || 'No registrado'}
            </span>
          </div>

          {item.routerModel && (
            <div className="flex items-center justify-between gap-3">
              <span style={{ color: 'var(--text-muted)' }}>Router</span>
              <span className="font-semibold">{item.routerModel}</span>
            </div>
          )}
        </div>
      </section>

      {/* Direct Contact Actions: WhatsApp (Octuvia) & Call */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={!phone}
          onClick={onOpenWhatsApp}
          className="h-12 px-4 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
            boxShadow: 'var(--md3-elevation-1)',
          }}
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">WhatsApp</span>
        </button>

        {phone ? (
          <a
            href={`tel:${phone.replace(/\s+/g, '')}`}
            className="h-12 px-4 rounded-full border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <Phone className="w-4 h-4 shrink-0" />
            <span className="truncate">Llamar</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            className="h-12 px-4 rounded-full border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 opacity-50"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Phone className="w-4 h-4 shrink-0" />
            <span>Sin número</span>
          </button>
        )}
      </section>

      {/* Change Status Card */}
      <section
        className="rounded-[1.75rem] border p-5 space-y-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Cambiar estado del acta
          </span>
          {updatingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin opacity-60" />}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { status: 'SCHEDULED', label: 'Programada' },
              { status: 'IN_PROGRESS', label: 'En progreso' },
              { status: 'COMPLETED', label: 'Completada' },
            ] as const
          ).map((opt) => {
            const active =
              item.status === opt.status ||
              (opt.status === 'COMPLETED' && item.status === 'INSTALLED');
            return (
              <button
                key={opt.status}
                type="button"
                disabled={updatingStatus || active}
                onClick={() => onChangeStatus(opt.status)}
                className="h-10 px-2 rounded-full text-[11px] font-semibold border transition-all cursor-pointer active:scale-95 disabled:opacity-90 truncate"
                style={{
                  backgroundColor: active ? 'var(--brand-primary)' : 'var(--bg-canvas)',
                  borderColor: active ? 'transparent' : 'var(--border-subtle)',
                  color: active ? 'var(--brand-primary-foreground)' : 'var(--text-primary)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* In-app editable cards: Ver acta & Ver contrato */}
      <section className="grid grid-cols-2 gap-3.5 pt-1">
        <button
          type="button"
          onClick={onEditFull}
          className="rounded-[1.5rem] border p-4 text-left flex flex-col gap-3 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.98]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--md3-elevation-1)',
          }}
        >
          <span
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            <ClipboardCheck className="w-4 h-4" />
          </span>
          <div>
            <div className="text-sm font-semibold">Ver acta</div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Abrir y editar
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenContract}
          className="rounded-[1.5rem] border p-4 text-left flex flex-col gap-3 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.98]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--md3-elevation-1)',
          }}
        >
          <span
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: item.customerSignature
                ? 'color-mix(in srgb, #059669 14%, transparent)'
                : 'var(--md3-accent-container)',
              color: item.customerSignature ? '#059669' : 'var(--brand-accent)',
            }}
          >
            <FileSignature className="w-4 h-4" />
          </span>
          <div>
            <div className="text-sm font-semibold">Ver contrato</div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {item.customerSignature ? 'Firmado' : 'Revisar y firmar'}
            </div>
          </div>
        </button>
      </section>
    </div>
  );
}

function ProgressTrack({ steps, step }: { steps: string[]; step: number }) {
  return (
    <div className="pt-1">
      <div className="relative flex items-center justify-between">
        <div
          className="absolute left-2.5 right-2.5 top-2.5 h-0.5"
          style={{ backgroundColor: 'var(--border-subtle)' }}
        />
        <div
          className="absolute left-2.5 top-2.5 h-0.5 transition-all duration-300"
          style={{
            width: step === 0 ? '0%' : step === 1 ? '48%' : '94%',
            backgroundColor: 'var(--brand-primary)',
          }}
        />
        {steps.map((label, idx) => {
          const done = idx <= step;
          return (
            <div key={label} className="relative z-10 flex flex-col items-center gap-1.5">
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center border-2 transition-colors"
                style={{
                  backgroundColor: done ? 'var(--brand-primary)' : 'var(--bg-surface)',
                  borderColor: done ? 'var(--brand-primary)' : 'var(--border-strong)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                {done && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <span
                className="text-[10px] font-medium"
                style={{ color: done ? 'var(--text-primary)' : 'var(--text-muted)' }}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TrackingCard({ item, onSelect }: { item: InstallationItem; onSelect: () => void }) {
  const meta = STATUS_META[item.status] ?? STATUS_META.DRAFT;
  const steps = ['Programada', 'En progreso', 'Completada'];

  return (
    <div
      onClick={onSelect}
      className="rounded-[1.75rem] border p-5 space-y-4 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.99]"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--md3-elevation-1)',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Código de acta
          </div>
          <div className="text-sm font-bold font-mono mt-0.5 truncate">
            {item.code || item.id.slice(0, 10).toUpperCase()}
          </div>
        </div>
        <span
          className="px-3 py-1 rounded-full text-[11px] font-semibold shrink-0"
          style={{ backgroundColor: meta.bg, color: meta.color }}
        >
          {meta.label}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="min-w-0">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Cliente
          </div>
          <div className="font-semibold truncate mt-0.5">
            {item.customer?.fullName || 'Cliente'}
          </div>
        </div>
        <div className="min-w-0 text-right">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Ubicación
          </div>
          <div className="font-semibold truncate mt-0.5">
            {item.zone || item.city || item.address || 'Sin dirección'}
          </div>
        </div>
      </div>

      <ProgressTrack steps={steps} step={meta.step} />
    </div>
  );
}

function ActivityCard({ item, onSelect }: { item: InstallationItem; onSelect: () => void }) {
  const meta = STATUS_META[item.status] ?? STATUS_META.DRAFT;
  return (
    <div
      onClick={onSelect}
      className="rounded-[1.5rem] border p-4 space-y-3 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.99]"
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
            {item.code || 'Sin código'}
          </div>
        </div>
        <div className="min-w-0 text-right">
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            Cliente
          </div>
          <div className="font-semibold truncate mt-0.5">
            {item.customer?.fullName || 'Cliente'}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            Estado
          </div>
          <span
            className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold"
            style={{ backgroundColor: meta.bg, color: meta.color }}
          >
            {meta.label}
          </span>
        </div>
        <div className="min-w-0 text-right">
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            Fecha
          </div>
          <div className="font-medium tabular-nums mt-0.5">
            {new Date(item.installedAt).toLocaleDateString('es-PE')}
          </div>
        </div>
      </div>
    </div>
  );
}
