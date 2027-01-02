import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Backpack,
  Banknote,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileSignature,
  Home,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sun,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { isNativeApp, openNativeSettings, triggerNativeHaptic } from '../lib/nativeBridge.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { SignaturePad } from '../components/SignaturePad.js';
import { ContractDocumentView } from '../components/ContractDocumentView.js';
import { TechnicianBackpackView } from '../components/TechnicianBackpackView.js';

type TechTab = 'home' | 'installations' | 'backpack' | 'profile';
type AssignmentTab = 'ASSIGNED' | 'UNASSIGNED';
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
  coordinates?: string | null;
  routerModel: string | null;
  shareToken: string | null;
  technicianId: string | null;
  customerSignature?: string | null;
  technicianSignature?: string | null;
  signedByName?: string | null;
  signedByDocument?: string | null;
  customer?: {
    id?: string;
    code?: string | null;
    fullName: string;
    documentType?: string | null;
    documentNumber?: string | null;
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

interface HrMeProfile {
  position: string;
  area: string;
  baseSalary: number;
  monthlyBonus: number;
  bonusReason: string;
  workModality: string;
  entryTime: string;
  exitTime: string;
  shiftLabel: string;
  workDays: string[];
  specialDays: Array<{ day: string; shift: string; entryTime: string }>;
  contractType: string;
  hireDate: string;
  accountStatus: 'ACTIVE' | 'VACATION' | 'LICENSE' | 'INACTIVE';
  vacationDays: number;
}

const WEEK_DAYS = ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM'] as const;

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
  const { user, logout, switchTenant } = useAuth();
  const [tenantMenuOpen, setTenantMenuOpen] = useState(false);
  const [switchingTenantId, setSwitchingTenantId] = useState<string | null>(null);
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const { company, isDark, toggleTheme } = useSystemConfig();

  const [activeTab, setActiveTab] = useState<TechTab>('home');
  const [assignmentTab, setAssignmentTab] = useState<AssignmentTab>('ASSIGNED');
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

  // Map / Location WebView floating modal
  const [locationItem, setLocationItem] = useState<InstallationItem | null>(null);

  // Technician HR profile (salary & schedule)
  const [hrProfile, setHrProfile] = useState<HrMeProfile | null>(null);
  const [hrLoading, setHrLoading] = useState(false);
  const [showSalary, setShowSalary] = useState(false);

  const loadInstallations = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<InstallationItem[]>('/admin/api/v1/installations?limit=200');
    setLoading(false);
    if (res.ok && Array.isArray(res.data)) {
      setItems(res.data);
      const hasAssigned = user ? res.data.some((i) => i.technicianId === user.id) : false;
      const hasUnassigned = res.data.some((i) => !i.technicianId);
      if (!hasAssigned && hasUnassigned) {
        setAssignmentTab('UNASSIGNED');
      }
    } else if (!res.ok && res.error.code !== 'ABORTED') {
      showToast({
        variant: 'error',
        title: 'No se pudieron cargar las actas',
        description: res.error.message,
      });
    }
  }, [showToast, user]);

  const loadHrProfile = useCallback(async () => {
    setHrLoading(true);
    const res = await apiFetch<{ tenantName: string; profile: HrMeProfile }>('/admin/api/v1/hr/me');
    setHrLoading(false);
    if (res.ok && res.data?.profile) {
      setHrProfile(res.data.profile);
    }
  }, []);

  useEffect(() => {
    void loadInstallations();
    void loadHrProfile();
  }, [loadInstallations, loadHrProfile]);

  const assignedItems = useMemo(() => {
    if (!user) return items;
    return items.filter((i) => i.technicianId === user.id);
  }, [items, user]);

  const unassignedItems = useMemo(() => {
    return items.filter((i) => !i.technicianId);
  }, [items]);

  const myItems = useMemo(() => {
    return assignedItems.length > 0 ? assignedItems : unassignedItems;
  }, [assignedItems, unassignedItems]);

  const selectedItem = useMemo(
    () => (selectedId ? items.find((i) => i.id === selectedId) ?? null : null),
    [items, selectedId],
  );

  const stats = useMemo(() => {
    const completed = assignedItems.filter(
      (i) => i.status === 'COMPLETED' || i.status === 'INSTALLED',
    ).length;
    const inProgress = assignedItems.filter((i) => i.status === 'IN_PROGRESS').length;
    const scheduled = assignedItems.filter(
      (i) => i.status === 'SCHEDULED' || i.status === 'DRAFT',
    ).length;
    const total = assignedItems.length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return {
      completed,
      inProgress,
      scheduled,
      total,
      pct,
      unassigned: unassignedItems.length,
    };
  }, [assignedItems, unassignedItems]);

  const filteredItems = useMemo(() => {
    const source = assignmentTab === 'ASSIGNED' ? assignedItems : unassignedItems;
    const q = search.trim().toLowerCase();
    return source.filter((i) => {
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
  }, [assignmentTab, assignedItems, unassignedItems, filter, search]);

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
        if (res.data.octuvia?.ok) {
          showToast({
            variant: 'success',
            title: 'Enviado por WhatsApp',
            description: 'El mensaje llegó a la cola de Octuvia para entrega al cliente.',
          });
        } else {
          showToast({
            variant: 'error',
            title: 'Guardado en Mensajes, pero Octuvia falló',
            description:
              res.data.octuvia?.error ||
              'Verifica la conexión de Octuvia en Configuración → Conexiones API.',
          });
        }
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
      {/* Header (Material Design 3 Small Top App Bar) */}
      {selectedItem ? (
        <header className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-4 pb-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            aria-label="Volver"
            className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95 shrink-0"
            style={{
              backgroundColor: 'var(--md3-surface-high)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <span className="text-[17px] font-semibold tracking-tight">Detalles</span>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Modo claro' : 'Modo oscuro'}
            className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95 shrink-0"
            style={{
              backgroundColor: 'var(--md3-surface-high)',
              color: 'var(--text-primary)',
            }}
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </header>
      ) : (
        <header className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-4 pb-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center text-sm font-bold shrink-0 tracking-tight"
                style={{
                  backgroundColor: 'var(--md3-primary-container)',
                  color: 'var(--md3-on-primary-container)',
                }}
              >
                {getInitials(user?.fullName)}
              </div>
              <div className="min-w-0">
                <div className="text-[17px] font-semibold tracking-tight truncate leading-tight">
                  Hola, {firstName}
                </div>
                <div
                  className="flex items-center gap-1 text-xs truncate mt-0.5"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {user?.activeTenant?.name ?? company.tradeName} · Técnico
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadInstallations()}
                aria-label="Actualizar actas"
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95"
                style={{
                  backgroundColor: 'var(--md3-surface-high)',
                  color: 'var(--text-primary)',
                }}
              >
                <RefreshCw className={`w-[17px] h-[17px] ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Modo claro' : 'Modo oscuro'}
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95"
                style={{
                  backgroundColor: 'var(--md3-surface-high)',
                  color: 'var(--text-primary)',
                }}
              >
                {isDark ? <Sun className="w-[17px] h-[17px]" /> : <Moon className="w-[17px] h-[17px]" />}
              </button>
            </div>
          </div>

          {/* Multi-tenant switcher card when technician is assigned to 2+ companies */}
          {user && user.tenants.length > 1 && (
            <div
              className="rounded-2xl border overflow-hidden transition-all"
              style={{
                backgroundColor: 'var(--md3-surface-low)',
                borderColor: tenantMenuOpen
                  ? 'var(--brand-accent)'
                  : 'var(--md3-outline-variant)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <button
                type="button"
                onClick={() => setTenantMenuOpen((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                      color: '#ffffff',
                    }}
                  >
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div
                      className="text-[10.5px] font-medium leading-tight"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Empresa activa ({user.tenants.length} asignadas)
                    </div>
                    <div className="text-xs font-bold truncate leading-snug">
                      {user.activeTenant?.name ?? company.tradeName}
                    </div>
                  </div>
                </div>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold shrink-0"
                  style={{
                    backgroundColor: 'var(--md3-primary-container)',
                    color: 'var(--md3-on-primary-container)',
                  }}
                >
                  Cambiar
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      tenantMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              {tenantMenuOpen && (
                <div
                  className="border-t px-2 py-2 space-y-1"
                  style={{
                    borderColor: 'var(--md3-outline-variant)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {user.tenants.map((t) => {
                    const isActive = t.id === user.activeTenant?.id;
                    const isSwitching = switchingTenantId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={Boolean(switchingTenantId)}
                        onClick={async () => {
                          if (isActive) {
                            setTenantMenuOpen(false);
                            return;
                          }
                          setSwitchingTenantId(t.id);
                          try {
                            await switchTenant(t.id);
                            setTenantMenuOpen(false);
                            void loadInstallations();
                          } finally {
                            setSwitchingTenantId(null);
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer transition-colors disabled:opacity-60"
                        style={{
                          backgroundColor: isActive
                            ? 'color-mix(in srgb, var(--brand-accent) 12%, transparent)'
                            : 'transparent',
                          color: isActive ? 'var(--brand-accent)' : 'var(--text-primary)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{t.name}</div>
                          <div
                            className="text-[10px] truncate uppercase"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {t.roleSlug} · Plan {t.planCode}
                          </div>
                        </div>
                        {isSwitching ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : isActive ? (
                          <Check className="w-4 h-4 shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </header>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-2 pb-32 space-y-5">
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
            onOpenLocation={() => setLocationItem(selectedItem)}
          />
        ) : activeTab === 'home' ? (
          <>
            {/* Modern KPI Bento Row */}
            <section className="grid grid-cols-2 gap-3">
              {/* Redesigned Resumen card with segmented horizontal progress & compact metric rows */}
              <div
                className="rounded-3xl border p-4 flex flex-col justify-between gap-3 min-w-0"
                style={{
                  backgroundColor: 'var(--md3-surface-low)',
                  borderColor: 'var(--md3-outline-variant)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Resumen
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums"
                      style={{
                        backgroundColor: 'color-mix(in srgb, #10b981 15%, transparent)',
                        color: '#059669',
                      }}
                    >
                      {stats.pct}%
                    </span>
                  </div>

                  {/* Thin horizontal multi-segment progress bar */}
                  <div
                    className="h-2 w-full rounded-full overflow-hidden flex gap-0.5"
                    style={{ backgroundColor: 'var(--md3-surface-high)' }}
                  >
                    {stats.total > 0 && (
                      <>
                        {stats.scheduled > 0 && (
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${(stats.scheduled / stats.total) * 100}%`,
                              backgroundColor: '#2563eb',
                            }}
                          />
                        )}
                        {stats.inProgress > 0 && (
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${(stats.inProgress / stats.total) * 100}%`,
                              backgroundColor: '#f59e0b',
                            }}
                          />
                        )}
                        {stats.completed > 0 && (
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${(stats.completed / stats.total) * 100}%`,
                              backgroundColor: '#10b981',
                            }}
                          />
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  {[
                    { label: 'Pendientes', count: stats.scheduled, color: '#2563eb' },
                    { label: 'En progreso', count: stats.inProgress, color: '#f59e0b' },
                    { label: 'Completadas', count: stats.completed, color: '#10b981' },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className="inline-flex items-center gap-1.5 truncate"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span
                        className="font-bold tabular-nums shrink-0"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {row.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Redesigned vivid Sin asignar / Pendientes hero card */}
              <button
                type="button"
                onClick={() => {
                  setAssignmentTab(stats.total > 0 ? 'ASSIGNED' : 'UNASSIGNED');
                  setActiveTab('installations');
                }}
                className="group relative rounded-3xl p-4 flex flex-col justify-between gap-3 text-left text-white overflow-hidden cursor-pointer transition-all active:scale-[0.98] min-w-0"
                style={{
                  background:
                    stats.total > 0
                      ? 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)'
                      : stats.unassigned > 0
                        ? 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)'
                        : 'linear-gradient(135deg, #0f172a 0%, #334155 100%)',
                  boxShadow:
                    stats.total > 0
                      ? '0 10px 24px -10px rgba(37, 99, 235, 0.55)'
                      : stats.unassigned > 0
                        ? '0 10px 24px -10px rgba(217, 119, 6, 0.55)'
                        : '0 10px 24px -10px rgba(15, 23, 42, 0.45)',
                }}
              >
                <ClipboardCheck
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-2 -bottom-2 w-20 h-20 text-white/[0.13] transition-transform duration-300 group-hover:scale-110"
                  strokeWidth={1.6}
                />

                <div className="relative z-10 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-white/80">
                      {stats.total > 0 ? 'Pendientes' : 'Sin asignar'}
                    </div>
                    <div className="text-4xl font-extrabold tabular-nums mt-1.5 leading-none tracking-tight">
                      {stats.total > 0 ? stats.scheduled + stats.inProgress : stats.unassigned}
                    </div>
                  </div>
                  <span className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                    <ChevronRight className="w-4 h-4 text-white transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>

                <div className="relative z-10 inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/15 backdrop-blur-sm max-w-full">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {stats.total > 0
                      ? `${stats.inProgress} en progreso`
                      : stats.unassigned > 0
                        ? `${stats.unassigned} disponibles`
                        : 'Sin actas en cola'}
                  </span>
                </div>
              </button>
            </section>

            {/* Active Installation Card OR MD3 Empty State */}
            {activeTracking ? (
              <section
                className="rounded-[28px] border p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--md3-surface-low)',
                  borderColor: 'var(--md3-outline-variant)',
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
                        backgroundColor: 'var(--md3-secondary-container)',
                        color: 'var(--md3-on-secondary-container)',
                      }}
                    >
                      <User className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold truncate">
                        {activeTracking.customer?.fullName || 'Cliente'}
                      </div>
                      <div
                        className="text-xs font-medium truncate mt-0.5 flex items-center gap-1"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Wifi className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {activeTracking.service?.name || 'Plan Internet Fijo'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="px-3 py-1 rounded-full text-[11px] font-semibold"
                      style={{
                        backgroundColor: (STATUS_META[activeTracking.status] ?? STATUS_META.DRAFT).bg,
                        color: (STATUS_META[activeTracking.status] ?? STATUS_META.DRAFT).color,
                      }}
                    >
                      {(STATUS_META[activeTracking.status] ?? STATUS_META.DRAFT).label}
                    </span>
                    <ChevronRight className="w-4 h-4 opacity-45" />
                  </div>
                </div>

                <ProgressTrack
                  steps={['Programada', 'En progreso', 'Completada']}
                  step={(STATUS_META[activeTracking.status] ?? STATUS_META.DRAFT).step}
                />

                {/* Tonal Action Cards nested inside Active Installation Card */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate(`/installations/${activeTracking.id}/edit`)}
                    className="rounded-2xl p-3.5 text-left flex items-center gap-3 cursor-pointer transition-all active:scale-[0.98]"
                    style={{
                      backgroundColor: 'var(--md3-surface-high)',
                    }}
                  >
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--md3-secondary-container)',
                        color: 'var(--md3-on-secondary-container)',
                      }}
                    >
                      <ClipboardCheck className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">Ver acta</div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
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
                    className="rounded-2xl p-3.5 text-left flex items-center gap-3 cursor-pointer transition-all active:scale-[0.98]"
                    style={{
                      backgroundColor: 'var(--md3-surface-high)',
                    }}
                  >
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: activeTracking.customerSignature
                          ? 'color-mix(in srgb, #059669 16%, transparent)'
                          : 'var(--md3-secondary-container)',
                        color: activeTracking.customerSignature
                          ? '#059669'
                          : 'var(--md3-on-secondary-container)',
                      }}
                    >
                      <FileSignature className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">Contrato</div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {activeTracking.customerSignature ? 'Firmado' : 'Firmar'}
                      </div>
                    </div>
                  </button>
                </div>
              </section>
            ) : (
              <section
                className="rounded-[28px] border p-6 sm:p-7 flex flex-col items-center text-center gap-3.5"
                style={{
                  backgroundColor: 'var(--md3-surface-low)',
                  borderColor: 'var(--md3-outline-variant)',
                }}
              >
                <div
                  className="w-14 h-14 rounded-[20px] flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--md3-primary-container)',
                    color: 'var(--md3-on-primary-container)',
                  }}
                >
                  <ClipboardCheck className="w-6 h-6" />
                </div>
                <div className="space-y-1 max-w-xs">
                  <div className="text-base font-semibold tracking-tight">
                    Sin actas pendientes
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Cuando tengas instalaciones asignadas aparecerán aquí con acceso rápido a firma y seguimiento.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate('/installations/new')}
                    className="h-11 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                    style={{
                      backgroundColor: 'var(--brand-primary)',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nueva acta</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('installations')}
                    className="h-11 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                    style={{
                      backgroundColor: 'var(--md3-secondary-container)',
                      color: 'var(--md3-on-secondary-container)',
                    }}
                  >
                    <span>Ver actas</span>
                  </button>
                </div>
              </section>
            )}

            {/* Modern Quick Actions App Grid */}
            <section className="space-y-2.5">
              <div className="px-1 flex items-center justify-between">
                <h2 className="text-sm font-semibold tracking-tight">Accesos rápidos</h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  {
                    title: 'Nueva acta',
                    subtitle: 'Crear registro',
                    icon: Plus,
                    gradient: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                    shadow: 'rgba(37, 99, 235, 0.3)',
                    onClick: () => navigate('/installations/new'),
                  },
                  {
                    title: 'Actas',
                    subtitle: 'Ver órdenes',
                    icon: ClipboardCheck,
                    gradient: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                    shadow: 'rgba(124, 58, 237, 0.3)',
                    onClick: () => setActiveTab('installations'),
                  },
                  {
                    title: 'Mochila',
                    subtitle: 'Stock técnico',
                    icon: Backpack,
                    gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                    shadow: 'rgba(217, 119, 6, 0.3)',
                    onClick: () => setActiveTab('backpack'),
                  },
                  {
                    title: 'Perfil',
                    subtitle: 'Mi cuenta',
                    icon: User,
                    gradient: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)',
                    shadow: 'rgba(5, 150, 105, 0.3)',
                    onClick: () => setActiveTab('profile'),
                  },
                ].map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.title}
                      type="button"
                      onClick={action.onClick}
                      className="group rounded-2xl border p-3 flex items-center sm:flex-col sm:items-center sm:text-center gap-3 sm:gap-2 cursor-pointer transition-all duration-150 active:scale-[0.97] hover:border-[var(--border-strong)] min-w-0 text-left"
                      style={{
                        backgroundColor: 'var(--md3-surface-low)',
                        borderColor: 'var(--md3-outline-variant)',
                        boxShadow: 'var(--md3-elevation-1)',
                      }}
                    >
                      <span
                        className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-white transition-transform duration-200 group-hover:scale-105"
                        style={{
                          background: action.gradient,
                          boxShadow: `0 6px 14px -6px ${action.shadow}`,
                        }}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div
                          className="text-xs font-bold truncate leading-tight"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {action.title}
                        </div>
                        <div
                          className="text-[10.5px] truncate leading-tight mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {action.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : activeTab === 'installations' ? (
          <section className="space-y-4">
            {/* MD3 Search Bar */}
            <div
              className="h-[52px] pl-4 pr-1.5 rounded-full flex items-center gap-2.5"
              style={{
                backgroundColor: 'var(--md3-surface-high)',
              }}
            >
              <Search className="w-5 h-5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por código, cliente o zona..."
                className="flex-1 min-w-0 bg-transparent text-sm outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                aria-label="Alternar filtros"
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95"
                style={{
                  backgroundColor:
                    filter !== 'ALL' || showFilters
                      ? 'var(--md3-primary-container)'
                      : 'var(--md3-surface-low)',
                  color:
                    filter !== 'ALL' || showFilters
                      ? 'var(--md3-on-primary-container)'
                      : 'var(--text-primary)',
                }}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>

            {/* MD3 Connected Segmented Control: Asignadas / Sin asignar */}
            <div
              className="grid grid-cols-2 rounded-full border overflow-hidden divide-x"
              style={{
                borderColor: 'var(--md3-outline-variant)',
                backgroundColor: 'var(--md3-surface-low)',
              }}
            >
              {(
                [
                  { id: 'ASSIGNED', label: 'Asignadas', count: assignedItems.length },
                  { id: 'UNASSIGNED', label: 'Sin asignar', count: unassignedItems.length },
                ] as const
              ).map((seg) => {
                const active = assignmentTab === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => setAssignmentTab(seg.id)}
                    className="h-11 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                    style={{
                      borderColor: 'var(--md3-outline-variant)',
                      backgroundColor: active ? 'var(--md3-secondary-container)' : 'transparent',
                      color: active ? 'var(--md3-on-secondary-container)' : 'var(--text-muted)',
                    }}
                  >
                    {active && <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />}
                    <span className="truncate">{seg.label}</span>
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none"
                      style={{
                        backgroundColor: active
                          ? 'color-mix(in srgb, var(--md3-on-secondary-container) 15%, transparent)'
                          : 'var(--md3-surface-high)',
                        color: active ? 'var(--md3-on-secondary-container)' : 'var(--text-muted)',
                      }}
                    >
                      {seg.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* MD3 Filter Chips */}
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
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
                    className="h-9 px-4 rounded-xl text-xs font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shrink-0"
                    style={{
                      backgroundColor: active
                        ? 'var(--md3-secondary-container)'
                        : 'var(--md3-surface-low)',
                      borderColor: active ? 'transparent' : 'var(--md3-outline-variant)',
                      color: active ? 'var(--md3-on-secondary-container)' : 'var(--text-muted)',
                    }}
                  >
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    <span>{chip.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold tracking-tight">
                  {assignmentTab === 'ASSIGNED' ? 'Actas asignadas' : 'Actas sin asignar'}
                </h2>
                <span
                  className="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums"
                  style={{
                    backgroundColor: 'var(--md3-surface-high)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {filteredItems.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/installations/new')}
                className="h-10 px-4 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                style={{
                  backgroundColor: 'var(--md3-primary-container)',
                  color: 'var(--md3-on-primary-container)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <Plus className="w-4 h-4" />
                <span>Nueva acta</span>
              </button>
            </div>

            {loading ? (
              <div className="py-12 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin opacity-60" />
              </div>
            ) : filteredItems.length === 0 ? (
              <div
                className="rounded-[28px] border p-8 flex flex-col items-center text-center gap-3"
                style={{
                  borderColor: 'var(--md3-outline-variant)',
                  backgroundColor: 'var(--md3-surface-low)',
                  color: 'var(--text-muted)',
                }}
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--md3-surface-high)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Sin actas que coincidan
                  </div>
                  <p className="text-xs">Prueba otro filtro o registra una nueva instalación.</p>
                </div>
                {(search || filter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setFilter('ALL');
                    }}
                    className="h-9 px-4 rounded-full text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--md3-secondary-container)',
                      color: 'var(--md3-on-secondary-container)',
                    }}
                  >
                    Limpiar filtros
                  </button>
                )}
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
        ) : activeTab === 'backpack' ? (
          <section className="space-y-4">
            <TechnicianBackpackView />
          </section>
        ) : (
          <section className="space-y-4">
            {/* MD3 Redesigned Profile Hero Card */}
            <div
              className="rounded-[28px] p-5 flex items-center gap-4"
              style={{
                backgroundColor: 'var(--md3-primary-container)',
                color: 'var(--md3-on-primary-container)',
              }}
            >
              <div
                className="w-16 h-16 rounded-[22px] flex items-center justify-center text-xl font-bold tracking-tight shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--md3-on-primary-container) 14%, transparent)',
                }}
              >
                {getInitials(user?.fullName)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-base font-bold tracking-tight truncate">{user?.fullName}</div>
                <div className="text-xs font-mono opacity-80 truncate mt-0.5">{user?.email}</div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Lock className="w-3 h-3" />
                    <span>{hrProfile?.position || user?.role.name || 'Técnico'}</span>
                  </span>
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--md3-on-primary-container) 12%, transparent)',
                    }}
                  >
                    <Building2 className="w-3 h-3" />
                    <span>{user?.activeTenant?.name ?? company.tradeName}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Salary & Compensation Card */}
            <div
              className="rounded-[28px] border p-5 space-y-3.5"
              style={{
                borderColor: 'var(--md3-outline-variant)',
                backgroundColor: 'var(--md3-surface-low)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'color-mix(in srgb, #059669 14%, transparent)',
                      color: '#059669',
                    }}
                  >
                    <Banknote className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold leading-tight">Salario</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {hrProfile?.contractType || 'Contrato laboral'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSalary((v) => !v)}
                  aria-label={showSalary ? 'Ocultar salario' : 'Mostrar salario'}
                  className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                  style={{ backgroundColor: 'var(--md3-surface-high)', color: 'var(--text-primary)' }}
                >
                  {showSalary ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {hrLoading ? (
                <div className="py-3 flex justify-center">
                  <Loader2 className="w-4 h-4 animate-spin opacity-60" />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div
                    className="rounded-2xl p-3.5"
                    style={{ backgroundColor: 'var(--md3-surface-container)' }}
                  >
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Sueldo base
                    </div>
                    <div className="text-lg font-bold tabular-nums mt-0.5 leading-tight">
                      {showSalary
                        ? `S/ ${(Number(hrProfile?.baseSalary ?? 0)).toLocaleString('es-PE', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : 'S/ •••••'}
                    </div>
                  </div>

                  <div
                    className="rounded-2xl p-3.5"
                    style={{ backgroundColor: 'var(--md3-surface-container)' }}
                  >
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Bono mensual
                    </div>
                    <div className="text-lg font-bold tabular-nums mt-0.5 leading-tight">
                      {showSalary
                        ? `S/ ${(Number(hrProfile?.monthlyBonus ?? 0)).toLocaleString('es-PE', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : 'S/ •••••'}
                    </div>
                  </div>
                </div>
              )}

              {hrProfile?.bonusReason && showSalary && Number(hrProfile.monthlyBonus) > 0 && (
                <div className="text-[11px] px-1" style={{ color: 'var(--text-muted)' }}>
                  Motivo de bono: <span className="font-medium">{hrProfile.bonusReason}</span>
                </div>
              )}
            </div>

            {/* Work Schedule Card */}
            <div
              className="rounded-[28px] border p-5 space-y-3.5"
              style={{
                borderColor: 'var(--md3-outline-variant)',
                backgroundColor: 'var(--md3-surface-low)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'var(--md3-secondary-container)',
                      color: 'var(--md3-on-secondary-container)',
                    }}
                  >
                    <CalendarDays className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold leading-tight">Horario laboral</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {hrProfile?.workModality || 'Presencial / Campo'}
                    </div>
                  </div>
                </div>
                {hrProfile?.vacationDays != null && (
                  <span
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums"
                    style={{
                      backgroundColor: 'var(--md3-surface-high)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {hrProfile.vacationDays} días vac.
                  </span>
                )}
              </div>

              <div
                className="rounded-2xl p-3.5 flex items-center justify-between gap-3"
                style={{ backgroundColor: 'var(--md3-surface-container)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                  <span className="text-sm font-bold tabular-nums">
                    {hrProfile?.entryTime || '08:00'} – {hrProfile?.exitTime || '17:00'}
                  </span>
                </div>
                <span className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                  {hrProfile?.shiftLabel || 'Turno regular'}
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {WEEK_DAYS.map((day) => {
                  const active = (hrProfile?.workDays ?? ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']).includes(day);
                  return (
                    <div
                      key={day}
                      className="h-9 rounded-xl flex items-center justify-center text-[10px] font-bold"
                      style={{
                        backgroundColor: active
                          ? 'var(--md3-secondary-container)'
                          : 'var(--md3-surface-high)',
                        color: active ? 'var(--md3-on-secondary-container)' : 'var(--text-muted)',
                        opacity: active ? 1 : 0.55,
                      }}
                    >
                      {day}
                    </div>
                  );
                })}
              </div>

              {hrProfile?.hireDate && (
                <div
                  className="text-[11px] flex items-center justify-between pt-1 border-t"
                  style={{ borderColor: 'var(--md3-outline-variant)', color: 'var(--text-muted)' }}
                >
                  <span>Fecha de ingreso</span>
                  <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {hrProfile.hireDate}
                  </span>
                </div>
              )}
            </div>

            {isNativeApp() && (
              <button
                type="button"
                onClick={() => {
                  triggerNativeHaptic('light');
                  openNativeSettings();
                }}
                className="w-full h-12 rounded-full border text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                style={{
                  borderColor: 'var(--md3-outline-variant)',
                  backgroundColor: 'var(--md3-surface-low)',
                  color: 'var(--text-primary)',
                }}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>App nativa · Notificaciones y SSE</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full h-12 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
              style={{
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

      {/* Fixed Edge-to-Edge Bottom Navigation Bar (portaled to body per UI rules) */}
      {!selectedItem &&
        createPortal(
          <nav
            aria-label="Navegación de técnico"
            className="md3-field-app border-t"
            style={{
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: 40,
              paddingBottom: 'calc(0.4rem + env(safe-area-inset-bottom, 0px))',
              borderColor: 'var(--md3-outline-variant)',
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
              backdropFilter: 'blur(20px) saturate(160%)',
              WebkitBackdropFilter: 'blur(20px) saturate(160%)',
              boxShadow: '0 -4px 20px -8px rgba(0, 0, 0, 0.08)',
            }}
          >
            <div className="w-full max-w-2xl mx-auto grid grid-cols-4 gap-1 px-2 pt-1.5">
              {(
                [
                  { id: 'home', label: 'Inicio', icon: Home, badge: 0 },
                  {
                    id: 'installations',
                    label: 'Actas',
                    icon: ClipboardCheck,
                    badge: stats.scheduled + stats.inProgress + stats.unassigned,
                  },
                  { id: 'backpack', label: 'Mochila', icon: Backpack, badge: 0 },
                  { id: 'profile', label: 'Perfil', icon: User, badge: 0 },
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
                    aria-current={active ? 'page' : undefined}
                    className="relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors duration-150 cursor-pointer active:scale-95 min-w-0"
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 w-8 h-0.5 rounded-full"
                        style={{ backgroundColor: 'var(--brand-accent)' }}
                      />
                    )}
                    <span
                      className="relative w-12 h-7 rounded-full flex items-center justify-center transition-colors duration-150"
                      style={{
                        backgroundColor: active
                          ? 'color-mix(in srgb, var(--brand-accent) 14%, transparent)'
                          : 'transparent',
                        color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                      }}
                    >
                      <Icon className={`w-5 h-5 shrink-0 ${active ? 'stroke-[2.25]' : ''}`} />
                      {tab.badge > 0 && (
                        <span
                          className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums"
                          style={{
                            backgroundColor: 'var(--brand-primary)',
                            color: 'var(--brand-primary-foreground)',
                          }}
                        >
                          {tab.badge > 99 ? '99+' : tab.badge}
                        </span>
                      )}
                    </span>
                    <span
                      className={`text-[10.5px] leading-none truncate max-w-full ${
                        active ? 'font-bold' : 'font-medium'
                      }`}
                      style={{
                        color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                      }}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>,
          document.body,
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
              className="w-full max-w-2xl max-h-[92dvh] rounded-[28px] border overflow-hidden flex flex-col animate-md3-sheet-up"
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
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">Contrato de servicio</h3>
                  <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {contractItem.customer?.fullName}
                    {contractItem.customerSignature ? ' · Firmado en acta' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingSignature}
                  onClick={() => setContractItem(null)}
                  className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer shrink-0"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
                <div className="rounded-2xl border border-zinc-200 bg-white overflow-x-auto">
                  <ContractDocumentView
                    compact
                    branding={{
                      tradeName: company.tradeName,
                      legalName: company.legalName || company.tradeName,
                      supportEmail: company.supportEmail,
                      logoLightUrl: company.logoLightUrl,
                      logoDarkUrl: company.logoDarkUrl,
                      faviconUrl: company.faviconUrl,
                    }}
                    customer={{
                      code: contractItem.customer?.code,
                      fullName: contractItem.customer?.fullName || 'Cliente',
                      documentType: contractItem.customer?.documentType,
                      documentNumber: contractItem.customer?.documentNumber,
                      email: contractItem.customer?.email,
                      phone: contractItem.customer?.phone,
                      address: contractItem.address || contractItem.customer?.address,
                      city: contractItem.city || contractItem.customer?.city,
                      zone: contractItem.zone || contractItem.customer?.zone,
                    }}
                    service={
                      contractItem.service
                        ? {
                            name: contractItem.service.name,
                            priceCents: contractItem.service.priceCents ?? 0,
                            currency: contractItem.service.currency,
                            downloadMbps: contractItem.service.downloadMbps,
                            uploadMbps: contractItem.service.uploadMbps,
                          }
                        : null
                    }
                    meta={{
                      versionLabel: 'v1.0',
                      signedAt: contractItem.installedAt,
                      customerSignature: signatureDraft || contractItem.customerSignature || null,
                    }}
                  />
                </div>

                <SignaturePad
                  label={
                    contractItem.customerSignature
                      ? 'Firma del abonado (registrada en el acta)'
                      : 'Firma del abonado'
                  }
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

      {/* Floating Bottom-Up Map WebView Modal */}
      {locationItem &&
        createPortal(
          (() => {
            const coords = locationItem.coordinates?.trim() || '';
            const fallbackAddress = [
              locationItem.address || locationItem.customer?.address,
              locationItem.zone || locationItem.customer?.zone,
              locationItem.city || locationItem.customer?.city,
            ]
              .filter(Boolean)
              .join(', ');
            const query = coords || fallbackAddress;
            const embedUrl = query
              ? `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`
              : '';
            const externalUrl = query
              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
              : '';
            return (
              <div
                className="md3-field-app fixed inset-0 z-[1000] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:pb-6 bg-black/55 backdrop-blur-sm animate-md3-backdrop"
                role="dialog"
                aria-modal="true"
                onClick={() => setLocationItem(null)}
              >
                <div
                  className="w-full max-w-lg h-[82dvh] max-h-[680px] rounded-[28px] border overflow-hidden flex flex-col animate-md3-sheet-up"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--md3-outline-variant)',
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
                    style={{ borderColor: 'var(--md3-outline-variant)' }}
                  >
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold">Ubicación fijada</h3>
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {locationItem.customer?.fullName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLocationItem(null)}
                      className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                      style={{ backgroundColor: 'var(--md3-surface-high)' }}
                      aria-label="Cerrar"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 relative bg-zinc-100 dark:bg-zinc-900">
                    {embedUrl ? (
                      <iframe
                        title="Ubicación de instalación"
                        src={embedUrl}
                        className="w-full h-full border-0"
                        loading="lazy"
                        referrerPolicy="no-referrer-when-downgrade"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-2 text-xs"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <MapPin className="w-6 h-6 opacity-60" />
                        <span>Esta acta no tiene coordenadas ni dirección registrada.</span>
                      </div>
                    )}
                  </div>

                  <div
                    className="px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0"
                    style={{ borderColor: 'var(--md3-outline-variant)' }}
                  >
                    <div className="min-w-0 text-[11px]">
                      <div className="font-mono font-semibold truncate">
                        {coords || 'Sin coordenadas GPS'}
                      </div>
                      <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                        {fallbackAddress || '—'}
                      </div>
                    </div>
                    {externalUrl && (
                      <a
                        href={externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                        style={{
                          backgroundColor: 'var(--md3-secondary-container)',
                          color: 'var(--md3-on-secondary-container)',
                        }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir mapa</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })(),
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
  onOpenLocation,
}: {
  item: InstallationItem;
  updatingStatus: boolean;
  onChangeStatus: (status: ActionableStatus) => void;
  onOpenWhatsApp: () => void;
  onEditFull: () => void;
  onOpenContract: () => void;
  onOpenLocation: () => void;
}) {
  const meta = STATUS_META[item.status] ?? STATUS_META.DRAFT;
  const steps = ['Programada', 'En progreso', 'Completada'];
  const phone = item.customer?.phone?.trim() || '';
  const hasLocation = Boolean(
    item.coordinates?.trim() || item.address?.trim() || item.customer?.address?.trim(),
  );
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

      {/* Direct Contact Actions: WhatsApp (Octuvia), Call & Ver ubicación */}
      <section className="space-y-2.5">
        <div className="grid grid-cols-2 gap-3">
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
        </div>

        <button
          type="button"
          disabled={!hasLocation}
          onClick={onOpenLocation}
          className="w-full h-12 px-4 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
          style={{
            backgroundColor: 'var(--md3-secondary-container)',
            color: 'var(--md3-on-secondary-container)',
          }}
        >
          <Navigation className="w-4 h-4 shrink-0" />
          <span>Ver ubicación</span>
        </button>
      </section>

      {/* Change Status Card (MD3 Connected Segmented Button) */}
      <section
        className="rounded-[28px] border p-5 space-y-3"
        style={{
          backgroundColor: 'var(--md3-surface-low)',
          borderColor: 'var(--md3-outline-variant)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Cambiar estado del acta
          </span>
          {updatingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin opacity-60" />}
        </div>

        <div
          className="grid grid-cols-3 rounded-full border overflow-hidden divide-x"
          style={{
            borderColor: 'var(--md3-outline-variant)',
            backgroundColor: 'var(--md3-surface-container)',
          }}
        >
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
                className="h-11 px-2 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer active:scale-95 disabled:opacity-95 truncate"
                style={{
                  borderColor: 'var(--md3-outline-variant)',
                  backgroundColor: active ? 'var(--md3-secondary-container)' : 'transparent',
                  color: active ? 'var(--md3-on-secondary-container)' : 'var(--text-muted)',
                }}
              >
                {active && <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />}
                <span className="truncate">{opt.label}</span>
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
      className="rounded-3xl border p-4 flex items-center justify-between gap-3 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.99]"
      style={{
        backgroundColor: 'var(--md3-surface-low)',
        borderColor: 'var(--md3-outline-variant)',
      }}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span
          className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: meta.bg, color: meta.color }}
        >
          <ClipboardCheck className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold truncate">
              {item.customer?.fullName || 'Cliente'}
            </span>
          </div>
          <div
            className="text-xs truncate mt-0.5 flex items-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="font-mono font-medium shrink-0">
              {item.code || 'Sin código'}
            </span>
            <span>·</span>
            <span className="truncate tabular-nums">
              {new Date(item.installedAt).toLocaleDateString('es-PE')}
            </span>
            {!item.technicianId && (
              <span
                className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, #d97706 14%, transparent)',
                  color: '#d97706',
                }}
              >
                Sin asignar
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
          style={{ backgroundColor: meta.bg, color: meta.color }}
        >
          {meta.label}
        </span>
        <ChevronRight className="w-4 h-4 opacity-40" />
      </div>
    </div>
  );
}
