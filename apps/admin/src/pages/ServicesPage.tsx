import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  FileSignature,
  Layers,
  Package,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import type {
  BillingCycle,
  CableServiceType,
  ServiceCategory,
  ServiceItem,
  ServiceQosMode,
  ServiceStatus,
  ServiceSummaryStats,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { GlobalNumberField } from '../components/GlobalNumberField.js';
import { GlobalOffCanvas } from '../components/GlobalOffCanvas.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { Md3Switch } from '../components/Md3Switch.js';
import { ContractBuilderSection } from '../components/ContractBuilderSection.js';

type CategoryFilter = 'ALL' | ServiceCategory;
type StatusFilter = 'ALL' | ServiceStatus;

interface ServiceFormState {
  code: string;
  name: string;
  description: string;
  categories: ServiceCategory[];
  priceAmount: number;
  taxPercent: number;
  currency: string;
  billingCycle: BillingCycle;
  downloadMbps: number;
  uploadMbps: number;
  qosMode: ServiceQosMode;
  burstLimitDownKbps: number;
  burstLimitUpKbps: number;
  burstThresholdDownKbps: number;
  burstThresholdUpKbps: number;
  burstTimeDownSec: number;
  burstTimeUpSec: number;
  speedtestControlEnabled: boolean;
  speedtestDownKbps: number;
  speedtestUpKbps: number;
  smartoltDownProfile: string;
  smartoltUpProfile: string;
  cableType: CableServiceType;
  channelCount: number;
  mikrotikProfileName: string;
  applyToAllRouters: boolean;
  features: string[];
  isFeatured: boolean;
  status: ServiceStatus;
}

const EMPTY_FORM: ServiceFormState = {
  code: '',
  name: '',
  description: '',
  categories: ['INTERNET'],
  priceAmount: 0,
  taxPercent: 0,
  currency: 'PEN',
  billingCycle: 'MONTHLY',
  downloadMbps: 0,
  uploadMbps: 0,
  qosMode: 'NONE',
  burstLimitDownKbps: 0,
  burstLimitUpKbps: 0,
  burstThresholdDownKbps: 0,
  burstThresholdUpKbps: 0,
  burstTimeDownSec: 8,
  burstTimeUpSec: 8,
  speedtestControlEnabled: false,
  speedtestDownKbps: 0,
  speedtestUpKbps: 0,
  smartoltDownProfile: '',
  smartoltUpProfile: '',
  cableType: 'CATV',
  channelCount: 0,
  mikrotikProfileName: '',
  applyToAllRouters: false,
  features: [],
  isFeatured: false,
  status: 'ACTIVE',
};

function generateRandomServiceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `SRV-${suffix}`;
}

function getServiceCategories(service: ServiceItem): ServiceCategory[] {
  if (service.categories && service.categories.length > 0) {
    return service.categories;
  }
  return [service.category];
}

const EMPTY_STATS: ServiceSummaryStats = {
  total: 0,
  active: 0,
  inactive: 0,
  draft: 0,
  featured: 0,
  avgPriceCents: 0,
  byCategory: {
    INTERNET: 0,
    TV: 0,
    BUNDLE: 0,
    ADDON: 0,
    OTHER: 0,
  },
};

const CATEGORY_META: Record<
  ServiceCategory,
  { label: string; icon: typeof Wifi }
> = {
  INTERNET: { label: 'Internet', icon: Wifi },
  TV: { label: 'TV', icon: Tv },
  BUNDLE: { label: 'Combo', icon: Layers },
  ADDON: { label: 'Adicional', icon: Sparkles },
  OTHER: { label: 'Otro', icon: Package },
};

const BILLING_LABELS: Record<BillingCycle, string> = {
  MONTHLY: '/mes',
  QUARTERLY: '/trim.',
  SEMIANNUAL: '/sem.',
  ANNUAL: '/año',
  ONE_TIME: 'pago único',
};

const STATUS_META: Record<
  ServiceStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  ACTIVE: {
    label: 'Activo',
    bg: 'color-mix(in srgb, var(--brand-accent) 14%, transparent)',
    color: 'var(--brand-accent)',
    border: 'color-mix(in srgb, var(--brand-accent) 28%, transparent)',
  },
  DRAFT: {
    label: 'Borrador',
    bg: 'var(--bg-subtle)',
    color: 'var(--text-primary)',
    border: 'var(--border-strong)',
  },
  INACTIVE: {
    label: 'Inactivo',
    bg: 'var(--bg-subtle)',
    color: 'var(--text-muted)',
    border: 'var(--border-subtle)',
  },
};

const CURRENCY_OPTIONS = ['PEN', 'USD', 'COP', 'MXN', 'ARS', 'CLP', 'EUR'] as const;

function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: currency || 'PEN',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

export function ServicesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const activeTenantId = user?.activeTenant?.id ?? null;
  const perms = user?.role.permissions ?? [];
  const isSuperadmin = user?.role.slug === 'superadmin';
  const canCreate = isSuperadmin || perms.includes('services.create');
  const canUpdate = isSuperadmin || perms.includes('services.update');
  const canDelete = isSuperadmin || perms.includes('services.delete');

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [stats, setStats] = useState<ServiceSummaryStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);

  const [activeSection, setActiveSection] = useState<'services' | 'contracts'>('services');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [query, setQuery] = useState('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [form, setForm] = useState<ServiceFormState>(EMPTY_FORM);
  const [featureDraft, setFeatureDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, statsRes] = await Promise.all([
        apiFetch<ServiceItem[]>('/admin/api/v1/services'),
        apiFetch<ServiceSummaryStats>('/admin/api/v1/services/stats'),
      ]);
      if (listRes.ok) {
        setServices(listRes.data);
      } else if (listRes.error.code !== 'ABORTED') {
        showToast({
          variant: 'error',
          title: 'No se pudieron cargar los servicios',
          description: listRes.error.message,
        });
      }
      if (statsRes.ok) {
        setStats(statsRes.data);
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData, activeTenantId]);

  const filteredServices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      if (categoryFilter !== 'ALL' && !getServiceCategories(s).includes(categoryFilter)) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.code ?? '').toLowerCase().includes(q) ||
        (s.description ?? '').toLowerCase().includes(q) ||
        s.features.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [services, categoryFilter, statusFilter, query]);

  const tabs = useMemo<ReadonlyArray<GlobalTabItem<CategoryFilter>>>(
    () => [
      { id: 'ALL', label: 'Todos', icon: Package, badge: stats.total },
      { id: 'INTERNET', label: 'Internet', icon: Wifi, badge: stats.byCategory.INTERNET },
      { id: 'TV', label: 'TV', icon: Tv, badge: stats.byCategory.TV },
      { id: 'BUNDLE', label: 'Combos', icon: Layers, badge: stats.byCategory.BUNDLE },
      { id: 'ADDON', label: 'Adicionales', icon: Sparkles, badge: stats.byCategory.ADDON },
    ],
    [stats],
  );

  const avgCurrency = services[0]?.currency ?? 'PEN';

  function openCreateDrawer() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFeatureDraft('');
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(service: ServiceItem) {
    setEditing(service);
    setForm({
      code: service.code ?? '',
      name: service.name,
      description: service.description ?? '',
      categories: getServiceCategories(service),
      priceAmount: Number((service.priceCents / 100).toFixed(2)),
      taxPercent: service.taxPercent ?? 0,
      currency: service.currency || 'PEN',
      billingCycle: service.billingCycle,
      downloadMbps: service.downloadMbps ?? 0,
      uploadMbps: service.uploadMbps ?? 0,
      qosMode: service.qosMode ?? 'NONE',
      burstLimitDownKbps: service.burstLimitDownKbps ?? 0,
      burstLimitUpKbps: service.burstLimitUpKbps ?? 0,
      burstThresholdDownKbps: service.burstThresholdDownKbps ?? 0,
      burstThresholdUpKbps: service.burstThresholdUpKbps ?? 0,
      burstTimeDownSec: service.burstTimeDownSec ?? 8,
      burstTimeUpSec: service.burstTimeUpSec ?? 8,
      speedtestControlEnabled: Boolean(service.speedtestControlEnabled),
      speedtestDownKbps: service.speedtestDownKbps ?? 0,
      speedtestUpKbps: service.speedtestUpKbps ?? 0,
      smartoltDownProfile: service.smartoltDownProfile ?? '',
      smartoltUpProfile: service.smartoltUpProfile ?? '',
      cableType: service.cableType ?? 'CATV',
      channelCount: service.channelCount ?? 0,
      mikrotikProfileName: service.mikrotikProfileName ?? '',
      applyToAllRouters: Boolean(service.applyToAllRouters),
      features: service.features ?? [],
      isFeatured: service.isFeatured,
      status: service.status,
    });
    setFeatureDraft('');
    setFormError(null);
    setDrawerOpen(true);
  }

  function addFeature() {
    const clean = featureDraft.trim();
    if (!clean) return;
    if (form.features.length >= 20) {
      setFormError('Máximo 20 características por servicio.');
      return;
    }
    setForm((p) => ({ ...p, features: [...p.features, clean] }));
    setFeatureDraft('');
  }

  function removeFeature(index: number) {
    setForm((p) => ({
      ...p,
      features: p.features.filter((_, i) => i !== index),
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (form.name.trim().length < 2) {
      setFormError('Ingresa un nombre válido para el servicio.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        code: form.code.trim() || null,
        name: form.name.trim(),
        description: form.description.trim() || null,
        category: form.categories[0] ?? 'INTERNET',
        categories: form.categories.length > 0 ? form.categories : ['INTERNET'],
        priceCents: Math.max(0, Math.round(form.priceAmount * 100)),
        taxPercent: form.taxPercent > 0 ? form.taxPercent : null,
        currency: form.currency || 'PEN',
        billingCycle: form.billingCycle,
        downloadMbps: form.downloadMbps > 0 ? Math.round(form.downloadMbps) : null,
        uploadMbps: form.uploadMbps > 0 ? Math.round(form.uploadMbps) : null,
        qosMode: form.qosMode,
        downloadKbps: form.downloadMbps > 0 ? Math.round(form.downloadMbps * 1000) : null,
        uploadKbps: form.uploadMbps > 0 ? Math.round(form.uploadMbps * 1000) : null,
        burstLimitDownKbps: form.burstLimitDownKbps > 0 ? Math.round(form.burstLimitDownKbps) : null,
        burstLimitUpKbps: form.burstLimitUpKbps > 0 ? Math.round(form.burstLimitUpKbps) : null,
        burstThresholdDownKbps:
          form.burstThresholdDownKbps > 0 ? Math.round(form.burstThresholdDownKbps) : null,
        burstThresholdUpKbps:
          form.burstThresholdUpKbps > 0 ? Math.round(form.burstThresholdUpKbps) : null,
        burstTimeDownSec: form.burstTimeDownSec > 0 ? Math.round(form.burstTimeDownSec) : null,
        burstTimeUpSec: form.burstTimeUpSec > 0 ? Math.round(form.burstTimeUpSec) : null,
        speedtestControlEnabled: form.speedtestControlEnabled,
        speedtestDownKbps: form.speedtestDownKbps > 0 ? Math.round(form.speedtestDownKbps) : null,
        speedtestUpKbps: form.speedtestUpKbps > 0 ? Math.round(form.speedtestUpKbps) : null,
        smartoltDownProfile: form.smartoltDownProfile.trim() || null,
        smartoltUpProfile: form.smartoltUpProfile.trim() || null,
        cableType: form.categories.some((c) => c === 'TV' || c === 'BUNDLE') ? form.cableType : null,
        channelCount:
          form.categories.some((c) => c === 'TV' || c === 'BUNDLE') && form.channelCount > 0
            ? Math.round(form.channelCount)
            : null,
        mikrotikProfileName: form.mikrotikProfileName.trim() || null,
        applyToAllRouters: form.applyToAllRouters,
        features: form.features,
        isFeatured: form.isFeatured,
        status: form.status,
      };

      const res = editing
        ? await apiFetch<ServiceItem>(`/admin/api/v1/services/${editing.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<ServiceItem>('/admin/api/v1/services', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (res.ok) {
        showToast({
          variant: 'success',
          title: editing ? 'Servicio actualizado' : 'Servicio creado correctamente',
          description: res.data.name,
        });
        setDrawerOpen(false);
        setEditing(null);
        await loadData();
      } else {
        setFormError(res.error.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(service: ServiceItem) {
    const nextStatus: ServiceStatus = service.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await apiFetch<ServiceItem>(`/admin/api/v1/services/${service.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      showToast({
        variant: 'success',
        title: nextStatus === 'ACTIVE' ? 'Servicio activado' : 'Servicio desactivado',
        description: service.name,
      });
      await loadData();
    } else {
      showToast({
        variant: 'error',
        title: 'No se pudo actualizar el estado',
        description: res.error.message,
      });
    }
  }

  async function handleDelete(service: ServiceItem) {
    const ok = await confirm({
      title: 'Eliminar servicio',
      description: `Se eliminará permanentemente "${service.name}"${service.code ? ` (${service.code})` : ''}.`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;

    const res = await apiFetch(`/admin/api/v1/services/${service.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast({
        variant: 'success',
        title: 'Servicio eliminado',
        description: service.name,
      });
      await loadData();
    } else {
      showToast({
        variant: 'error',
        title: 'Error al eliminar',
        description: res.error.message,
      });
    }
  }

  const summaryCards = [
    {
      label: 'Total servicios',
      value: String(stats.total),
      meta: `${stats.draft} en borrador`,
      icon: Package,
      tone: 'accent' as const,
    },
    {
      label: 'Activos',
      value: String(stats.active),
      meta: stats.total > 0 ? `${Math.round((stats.active / stats.total) * 100)}% publicados` : 'Sin servicios',
      icon: CheckCircle2,
      tone: 'accent' as const,
    },
    {
      label: 'Destacados',
      value: String(stats.featured),
      meta: 'Planes recomendados',
      icon: Star,
      tone: 'neutral' as const,
    },
    {
      label: 'Precio promedio',
      value: formatMoney(stats.avgPriceCents, avgCurrency),
      meta: 'Entre servicios activos',
      icon: Wifi,
      tone: 'neutral' as const,
    },
  ];

  const formId = 'service-drawer-form';
  const showSpeedFields =
    form.categories.includes('INTERNET') || form.categories.includes('BUNDLE');

  function toggleCategory(cat: ServiceCategory) {
    setForm((p) => {
      const exists = p.categories.includes(cat);
      if (exists) {
        if (p.categories.length === 1) return p; // mantener al menos 1 categoría
        return { ...p, categories: p.categories.filter((c) => c !== cat) };
      }
      return { ...p, categories: [...p.categories, cat] };
    });
  }

  return (
    <div className="space-y-6 pb-24 md:pb-6 min-w-0">
      {/* Category Tabs + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0 flex-1">
          <GlobalTabs
            tabs={tabs}
            activeTab={categoryFilter}
            onChange={setCategoryFilter}
            ariaLabel="Filtrar servicios por categoría"
          />
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateDrawer}
            className="min-h-[2.75rem] md:min-h-0 md:h-10 px-5 rounded-full inline-flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer transition-all active:scale-[0.98] shrink-0"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nuevo servicio</span>
          </button>
        )}
      </div>

      {/* Search & Status Filter Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="relative flex-1 min-w-0 sm:max-w-sm">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={query}
            {...NO_AUTOFILL_INPUT_PROPS}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar servicio, código o característica..."
            className="w-full min-w-0 h-10 pl-10 pr-4 text-xs rounded-full border outline-none transition-all focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: 'Todos' },
              { id: 'ACTIVE', label: 'Activos' },
              { id: 'DRAFT', label: 'Borradores' },
              { id: 'INACTIVE', label: 'Inactivos' },
            ] as const
          ).map((st) => {
            const active = statusFilter === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-all"
                style={{
                  backgroundColor: active ? 'var(--md3-accent-container)' : 'var(--bg-surface)',
                  color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                  borderColor: active
                    ? 'color-mix(in srgb, var(--brand-accent) 30%, transparent)'
                    : 'var(--border-subtle)',
                }}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Modern Service Cards Grid (4 columns on PC) */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 min-w-0">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-64 rounded-3xl border animate-pulse"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            />
          ))}
        </div>
      ) : filteredServices.length === 0 ? (
        <div
          className="rounded-3xl border py-16 px-6 text-center space-y-3"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <span
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            <Package className="w-6 h-6" />
          </span>
          <div className="text-sm font-semibold">
            {services.length === 0
              ? 'Aún no tienes servicios registrados'
              : 'No hay servicios que coincidan con los filtros'}
          </div>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            {services.length === 0
              ? 'Crea planes de internet, TV, combos o servicios adicionales para verlos aquí en tarjetas modernas.'
              : 'Prueba cambiando la categoría, el estado o el texto de búsqueda.'}
          </p>
          {services.length === 0 && canCreate && (
            <div className="pt-2">
              <button
                type="button"
                onClick={openCreateDrawer}
                className="min-h-[2.75rem] md:min-h-0 md:h-10 px-5 rounded-full inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-all active:scale-[0.98]"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Plus className="w-4 h-4" />
                <span>Crear primer servicio</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 min-w-0">
          {filteredServices.map((service) => {
            const serviceCats = getServiceCategories(service);
            const statusMeta = STATUS_META[service.status];
            const hasSpeed = Boolean(service.downloadMbps || service.uploadMbps);

            return (
              <article
                key={service.id}
                className="group rounded-3xl border flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] min-w-0"
                style={{
                  borderColor: service.isFeatured
                    ? 'color-mix(in srgb, var(--brand-accent) 45%, var(--border-subtle))'
                    : 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: service.isFeatured
                    ? 'var(--md3-elevation-2)'
                    : 'var(--md3-elevation-1)',
                }}
              >
                {/* Tonal Header Band */}
                <div
                  className="p-4 border-b space-y-3 min-w-0"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: service.isFeatured
                      ? 'color-mix(in srgb, var(--brand-accent) 11%, var(--bg-canvas))'
                      : 'var(--bg-canvas)',
                  }}
                >
                  {/* Top Line: Category Badges + Status Dot */}
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      {serviceCats.map((cat) => {
                        const meta = CATEGORY_META[cat];
                        const Icon = meta.icon;
                        return (
                          <span
                            key={cat}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <Icon
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--brand-accent)' }}
                            />
                            {meta.label}
                          </span>
                        );
                      })}
                      {service.isFeatured && (
                        <span
                          title="Servicio destacado"
                          className="inline-flex items-center justify-center w-5 h-5 rounded-full"
                          style={{
                            backgroundColor: 'var(--brand-accent)',
                            color: '#FFFFFF',
                          }}
                        >
                          <Star className="w-2.5 h-2.5 fill-current" />
                        </span>
                      )}
                    </div>

                    <span
                      className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 whitespace-nowrap"
                      style={{
                        backgroundColor: statusMeta.bg,
                        color: statusMeta.color,
                        borderColor: statusMeta.border,
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            service.status === 'ACTIVE'
                              ? 'var(--brand-accent)'
                              : 'var(--text-muted)',
                        }}
                      />
                      {statusMeta.label}
                    </span>
                  </div>

                  {/* Name & Code */}
                  <div className="min-w-0">
                    <h3
                      className="text-[15px] font-semibold tracking-tight leading-snug truncate"
                      title={service.name}
                    >
                      {service.name}
                    </h3>
                    <span
                      className="text-[10.5px] font-mono tabular-nums block truncate mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {service.code ?? 'Sin código'}
                    </span>
                  </div>

                  {/* Price Row */}
                  <div className="flex items-baseline gap-1 pt-0.5 min-w-0">
                    <span className="text-2xl font-bold tracking-tight tabular-nums truncate">
                      {formatMoney(service.priceCents, service.currency)}
                    </span>
                    <span
                      className="text-[11px] font-medium shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {BILLING_LABELS[service.billingCycle]}
                    </span>
                  </div>
                </div>

                {/* Body */}
                <div className="p-4 flex-1 flex flex-col gap-3 min-w-0">
                  {/* Compact Speed Pill Strip */}
                  {hasSpeed && (
                    <div className="grid grid-cols-2 gap-1.5 min-w-0">
                      <div
                        className="px-2.5 py-2 rounded-2xl border flex items-center gap-1.5 min-w-0"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <ArrowDown
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--brand-accent)' }}
                        />
                        <div className="min-w-0 leading-none">
                          <div className="text-xs font-semibold tabular-nums truncate">
                            {service.downloadMbps ?? 0}
                            <span
                              className="text-[10px] font-normal ml-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              Mbps
                            </span>
                          </div>
                        </div>
                      </div>
                      <div
                        className="px-2.5 py-2 rounded-2xl border flex items-center gap-1.5 min-w-0"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <ArrowUp
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        />
                        <div className="min-w-0 leading-none">
                          <div className="text-xs font-semibold tabular-nums truncate">
                            {service.uploadMbps ?? 0}
                            <span
                              className="text-[10px] font-normal ml-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              Mbps
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {service.description && (
                    <p
                      className="text-xs leading-relaxed line-clamp-2"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {service.description}
                    </p>
                  )}

                  {service.features.length > 0 ? (
                    <ul className="space-y-1.5 mt-auto">
                      {service.features.slice(0, 3).map((feat, idx) => (
                        <li
                          key={`${feat}-${idx}`}
                          className="flex items-start gap-1.5 text-[11.5px] min-w-0"
                        >
                          <Check
                            className="w-3.5 h-3.5 shrink-0 mt-0.5"
                            style={{ color: 'var(--brand-accent)' }}
                          />
                          <span className="min-w-0 truncate" title={feat}>
                            {feat}
                          </span>
                        </li>
                      ))}
                      {service.features.length > 3 && (
                        <li className="text-[10.5px] pl-5" style={{ color: 'var(--text-muted)' }}>
                          +{service.features.length - 3} más
                        </li>
                      )}
                    </ul>
                  ) : (
                    !hasSpeed &&
                    !service.description && (
                      <div
                        className="text-[11px] italic mt-auto"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Sin características adicionales
                      </div>
                    )
                  )}
                </div>

                {/* Minimal Footer */}
                <div
                  className="px-3.5 py-2.5 border-t flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {canUpdate ? (
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(service)}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        color:
                          service.status === 'ACTIVE'
                            ? 'var(--text-muted)'
                            : 'var(--brand-accent)',
                      }}
                    >
                      {service.status === 'ACTIVE' ? 'Desactivar' : 'Activar'}
                    </button>
                  ) : (
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {statusMeta.label}
                    </span>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={() => openEditDrawer(service)}
                        title="Editar servicio"
                        aria-label={`Editar ${service.name}`}
                        className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.95]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(service)}
                        title="Eliminar servicio"
                        aria-label={`Eliminar ${service.name}`}
                        className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all hover:border-[var(--brand-danger)] active:scale-[0.95]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                          color: 'var(--brand-danger)',
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Right-Side Off-Canvas Drawer */}
      <GlobalOffCanvas
        open={drawerOpen}
        onClose={() => {
          if (!submitting) setDrawerOpen(false);
        }}
        title={editing ? `Editar servicio · ${editing.code ?? editing.name}` : 'Nuevo servicio'}
        wide
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setDrawerOpen(false)}
              className="min-h-[2.75rem] md:min-h-0 md:h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              form={formId}
              disabled={submitting}
              className="min-h-[2.75rem] md:min-h-0 md:h-9 px-5 rounded-full text-xs font-semibold cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {submitting ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear servicio'}
            </button>
          </div>
        }
      >
        <form
          id={formId}
          autoComplete="off"
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 min-w-0"
        >
          {formError && (
            <div
              className="px-3.5 py-2.5 rounded-2xl text-xs font-medium border"
              style={{
                backgroundColor: 'var(--md3-danger-container)',
                color: 'var(--brand-danger)',
                borderColor: 'color-mix(in srgb, var(--brand-danger) 28%, transparent)',
              }}
            >
              {formError}
            </div>
          )}

          <div className="space-y-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Categorías (puedes elegir varias)
                </label>
                <span className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {form.categories.length} seleccionada{form.categories.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(CATEGORY_META) as ServiceCategory[]).map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const Icon = meta.icon;
                  const active = form.categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleCategory(cat)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-all active:scale-[0.97]"
                      style={{
                        backgroundColor: active
                          ? 'var(--md3-accent-container)'
                          : 'var(--bg-canvas)',
                        color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                        borderColor: active
                          ? 'color-mix(in srgb, var(--brand-accent) 36%, transparent)'
                          : 'var(--border-subtle)',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Estado
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as ServiceStatus }))
                }
                className="ui-select w-full min-w-0 h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="ACTIVE">Activo</option>
                <option value="DRAFT">Borrador</option>
                <option value="INACTIVE">Inactivo</option>
              </select>
            </div>
          </div>

          <GlobalInputField
            label="Nombre del servicio o plan"
            placeholder="Ej. Fibra Hogar 300 Mbps"
            value={form.name}
            onChange={(v) => setForm((p) => ({ ...p, name: v }))}
            required
          />

          <div className="space-y-1.5 min-w-0">
            <div className="flex items-end gap-2 min-w-0">
              <div className="flex-1 min-w-0">
                <GlobalInputField
                  label="Código interno"
                  placeholder="Automático (ej. SRV-0001)"
                  value={form.code}
                  onChange={(v) => setForm((p) => ({ ...p, code: v }))}
                />
              </div>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, code: generateRandomServiceCode() }))}
                title="Generar código aleatorio"
                className="h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.97] shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                <Shuffle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                <span>Aleatorio</span>
              </button>
            </div>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Opcional. Usa "Aleatorio" o déjalo vacío para autogenerarlo al guardar.
            </p>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Descripción breve
            </label>
            <textarea
              rows={2}
              value={form.description}
              {...NO_AUTOFILL_INPUT_PROPS}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Ej. Conexión simétrica por fibra óptica ideal para streaming y teletrabajo."
              className="w-full min-w-0 px-3 py-2.5 text-sm rounded-xl border outline-none transition-all focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)] resize-none"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <GlobalNumberField
              label="Precio"
              value={form.priceAmount}
              onChange={(v) => setForm((p) => ({ ...p, priceAmount: v }))}
              min={0}
              step={1}
              unit={form.currency}
            />

            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Moneda y ciclo
              </label>
              <div className="grid grid-cols-2 gap-2 min-w-0">
                <select
                  value={form.currency}
                  onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                  className="ui-select w-full min-w-0 h-10 px-2.5 text-xs rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={form.billingCycle}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, billingCycle: e.target.value as BillingCycle }))
                  }
                  className="ui-select w-full min-w-0 h-10 px-2.5 text-xs rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="MONTHLY">Mensual</option>
                  <option value="QUARTERLY">Trimestral</option>
                  <option value="SEMIANNUAL">Semestral</option>
                  <option value="ANNUAL">Anual</option>
                  <option value="ONE_TIME">Único</option>
                </select>
              </div>
            </div>
          </div>

          {showSpeedFields && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                <GlobalNumberField
                  label="Bajada"
                  value={form.downloadMbps}
                  onChange={(v) => setForm((p) => ({ ...p, downloadMbps: v }))}
                  min={0}
                  step={10}
                  unit="Mbps"
                />
                <GlobalNumberField
                  label="Subida"
                  value={form.uploadMbps}
                  onChange={(v) => setForm((p) => ({ ...p, uploadMbps: v }))}
                  min={0}
                  step={10}
                  unit="Mbps"
                />
                <GlobalNumberField
                  label="Impuesto (IGV)"
                  value={form.taxPercent}
                  onChange={(v) => setForm((p) => ({ ...p, taxPercent: v }))}
                  min={0}
                  max={100}
                  unit="%"
                />
              </div>

              {/* QoS / MikroTik / SmartOLT */}
              <div
                className="rounded-2xl border p-3.5 space-y-3"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <div className="text-xs font-semibold">Control de velocidad (QoS / MikroTik / OLT)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'NONE', label: 'Ninguno' },
                      { id: 'SIMPLE_QUEUE', label: 'Cola Simple' },
                      { id: 'QUEUE_TREE', label: 'Árbol Cola' },
                      { id: 'OLT_PROFILE', label: 'SmartOLT' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, qosMode: m.id }))}
                      className="py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer"
                      style={{
                        borderColor: form.qosMode === m.id ? 'var(--brand-accent)' : 'var(--border-subtle)',
                        backgroundColor:
                          form.qosMode === m.id ? 'var(--md3-accent-container)' : 'transparent',
                        color: form.qosMode === m.id ? 'var(--brand-accent)' : 'var(--text-muted)',
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {form.qosMode === 'SIMPLE_QUEUE' && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <GlobalNumberField label="Burst Bajada (Kbps)" value={form.burstLimitDownKbps} min={0} onChange={(v) => setForm((p) => ({ ...p, burstLimitDownKbps: v }))} />
                    <GlobalNumberField label="Burst Subida (Kbps)" value={form.burstLimitUpKbps} min={0} onChange={(v) => setForm((p) => ({ ...p, burstLimitUpKbps: v }))} />
                    <GlobalNumberField label="Burst Time (s)" value={form.burstTimeDownSec} min={0} onChange={(v) => setForm((p) => ({ ...p, burstTimeDownSec: v, burstTimeUpSec: v }))} />
                    <GlobalNumberField label="Threshold Baj. (Kbps)" value={form.burstThresholdDownKbps} min={0} onChange={(v) => setForm((p) => ({ ...p, burstThresholdDownKbps: v }))} />
                    <GlobalNumberField label="Threshold Sub. (Kbps)" value={form.burstThresholdUpKbps} min={0} onChange={(v) => setForm((p) => ({ ...p, burstThresholdUpKbps: v }))} />
                  </div>
                )}

                {form.qosMode === 'QUEUE_TREE' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span>Controlar pruebas de velocidad (Speedtest/nPerf/Fast)</span>
                      <Md3Switch
                        label="Controlar speedtests"
                        checked={form.speedtestControlEnabled}
                        onChange={(v) => setForm((p) => ({ ...p, speedtestControlEnabled: v }))}
                      />
                    </div>
                    {form.speedtestControlEnabled && (
                      <div className="grid grid-cols-2 gap-2">
                        <GlobalNumberField label="Speedtest Bajada (Kbps)" value={form.speedtestDownKbps} min={0} onChange={(v) => setForm((p) => ({ ...p, speedtestDownKbps: v }))} />
                        <GlobalNumberField label="Speedtest Subida (Kbps)" value={form.speedtestUpKbps} min={0} onChange={(v) => setForm((p) => ({ ...p, speedtestUpKbps: v }))} />
                      </div>
                    )}
                  </div>
                )}

                {form.qosMode === 'OLT_PROFILE' && (
                  <div className="grid grid-cols-2 gap-2">
                    <GlobalInputField label="Perfil Bajada SmartOLT" value={form.smartoltDownProfile} onChange={(v) => setForm((p) => ({ ...p, smartoltDownProfile: v }))} placeholder="ej. 100M_DOWN" />
                    <GlobalInputField label="Perfil Subida SmartOLT" value={form.smartoltUpProfile} onChange={(v) => setForm((p) => ({ ...p, smartoltUpProfile: v }))} placeholder="ej. 50M_UP" />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center pt-1">
                  <GlobalInputField
                    label="Nombre Perfil MikroTik"
                    value={form.mikrotikProfileName}
                    onChange={(v) => setForm((p) => ({ ...p, mikrotikProfileName: v }))}
                    placeholder="ej. PLAN_100M"
                  />
                  <div className="flex items-center justify-between gap-2 pt-4">
                    <span className="text-[11px] font-medium">Aplicar en todos los routers</span>
                    <Md3Switch
                      label="Aplicar en todos los routers"
                      checked={form.applyToAllRouters}
                      onChange={(v) => setForm((p) => ({ ...p, applyToAllRouters: v }))}
                    />
                  </div>
                </div>

                {editing && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch<{ profileName: string; results: Array<{ routerName: string; success: boolean; message: string }> }>(
                        `/admin/api/v1/services/${editing.id}/sync-mikrotik`,
                        { method: 'POST', body: JSON.stringify({}) },
                      );
                      if (res.ok) {
                        const okCount = res.data.results.filter((r) => r.success).length;
                        showToast({
                          variant: okCount > 0 ? 'success' : 'error',
                          title: `Perfil ${res.data.profileName}: ${okCount}/${res.data.results.length} routers`,
                          description: res.data.results.map((r) => `${r.routerName}: ${r.message}`).join(' · '),
                        });
                      } else {
                        showToast({ variant: 'error', title: 'Error sync MikroTik', description: res.error.message });
                      }
                    }}
                    className="h-9 px-3.5 rounded-full border text-xs font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--brand-accent)', color: 'var(--brand-accent)' }}
                  >
                    Sincronizar perfil en MikroTik
                  </button>
                )}
              </div>
            </div>
          )}

          {form.categories.some((c) => c === 'TV' || c === 'BUNDLE') && (
            <div
              className="rounded-2xl border p-3.5 grid grid-cols-2 gap-3"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div>
                <label className="block text-xs font-medium mb-1">Tipo de Cable</label>
                <select
                  value={form.cableType}
                  onChange={(e) => setForm((p) => ({ ...p, cableType: e.target.value as CableServiceType }))}
                  className="ui-select h-10 w-full px-3 rounded-xl border text-xs"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <option value="CATV">CATV (Coaxial / Fibra RF)</option>
                  <option value="IPTV">IPTV (Streaming)</option>
                </select>
              </div>
              <GlobalNumberField
                label="N° de canales"
                value={form.channelCount}
                min={0}
                onChange={(v) => setForm((p) => ({ ...p, channelCount: v }))}
              />
            </div>
          )}

          {/* Features Builder */}
          <div className="space-y-2 min-w-0">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Características incluidas
            </label>
            <div className="flex items-center gap-2 min-w-0">
              <input
                type="text"
                value={featureDraft}
                {...NO_AUTOFILL_INPUT_PROPS}
                onChange={(e) => setFeatureDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addFeature();
                  }
                }}
                placeholder="Ej. Router WiFi 6 incluido"
                className="flex-1 min-w-0 h-10 px-3 text-sm rounded-xl border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={addFeature}
                className="h-10 px-4 rounded-xl border text-xs font-semibold cursor-pointer hover:border-[var(--border-strong)] shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                Agregar
              </button>
            </div>
            {form.features.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {form.features.map((feat, idx) => (
                  <span
                    key={`${feat}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border"
                    style={{
                      backgroundColor: 'var(--md3-accent-container)',
                      borderColor: 'color-mix(in srgb, var(--brand-accent) 28%, transparent)',
                    }}
                  >
                    <span>{feat}</span>
                    <button
                      type="button"
                      onClick={() => removeFeature(idx)}
                      aria-label={`Quitar ${feat}`}
                      className="cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <Md3Switch
            checked={form.isFeatured}
            onChange={(next) => setForm((p) => ({ ...p, isFeatured: next }))}
            label="Marcar como servicio destacado"
            description="Resalta la tarjeta con borde e insignia de recomendación."
          />
        </form>
      </GlobalOffCanvas>
    </div>
  );
}
