import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  CALENDAR_STYLES,
  CONTENT_MODAL_STYLES,
  DATE_STYLES,
  INPUT_STYLES,
  MODAL_POSITIONS,
  MODAL_STYLES,
  NUMBER_INPUT_STYLES,
  OFFCANVAS_STYLES,
  TABLE_STYLES,
  TOAST_POSITIONS,
  TOAST_STYLES,
  type CalendarStyle,
  type ContentModalStyle,
  type DateStyle,
  type InputStyle,
  type ModalPosition,
  type ModalStyle,
  type NumberInputStyle,
  type OffCanvasStyle,
  type SystemAppearanceConfig,
  type TableStyle,
  type ToastPosition,
  type ToastStyle,
  DEFAULT_APPEARANCE_VERCEL,
  getAccessibleForeground,
} from '@fastline/shared';
import {
  RotateCcw,
  Save,
  Plus,
  Building2,
  Palette,
  Users,
  Plug,
  RefreshCw,
  Type,
  Check,
  Star,
  FileSignature,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { GlobalDataTable, type TableColumn } from '../components/GlobalDataTable.js';
import { GlobalTabs } from '../components/GlobalTabs.js';
import { GlobalCalendar } from '../components/GlobalCalendar.js';
import { GlobalDateField } from '../components/GlobalDateField.js';
import { GlobalNumberField } from '../components/GlobalNumberField.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { GlobalColorField } from '../components/GlobalColorField.js';
import { BrandAssetCard } from '../components/BrandAssetCard.js';
import { CreateTenantModal } from '../components/CreateTenantModal.js';
import { GlobalContentModal } from '../components/GlobalContentModal.js';
import { GlobalOffCanvas } from '../components/GlobalOffCanvas.js';
import { UsersRolesSection } from '../components/UsersRolesSection.js';
import { ApiConnectionsSection } from '../components/ApiConnectionsSection.js';
import { ChatStylesSection } from '../components/ChatStylesSection.js';
import { UpdatesSection } from '../components/UpdatesSection.js';
import { SeoSettingsSection } from '../components/SeoSettingsSection.js';
import { BuildersSettingsSection } from '../components/BuildersSettingsSection.js';
import { CompanyExtraCards } from '../components/CompanyExtraCards.js';

const TABS = [
  { id: 'company', label: 'Empresa', icon: Building2 },
  { id: 'appearance', label: 'Personalización', icon: Palette },
  { id: 'builders', label: 'Constructores', icon: FileSignature },
  { id: 'users', label: 'Usuarios y Roles', icon: Users },
  { id: 'apis', label: 'Conexiones API', icon: Plug },
  { id: 'updates', label: 'Actualizaciones', icon: RefreshCw },
] as const;

type TabId = (typeof TABS)[number]['id'];

const PREVIEW_ROWS = [
  { id: '1', isp: 'FASTLINE Norte', plan: 'Enterprise', estado: 'Activo' },
  { id: '2', isp: 'Fibra Sur', plan: 'Pro', estado: 'Activo' },
  { id: '3', isp: 'Red Valle', plan: 'Starter', estado: 'Prueba' },
];

const CURRENCY_OPTIONS = [
  { code: 'USD', label: 'USD — Dólar estadounidense ($)' },
  { code: 'COP', label: 'COP — Peso colombiano ($)' },
  { code: 'PEN', label: 'PEN — Sol peruano (S/)' },
  { code: 'MXN', label: 'MXN — Peso mexicano ($)' },
  { code: 'ARS', label: 'ARS — Peso argentino ($)' },
  { code: 'CLP', label: 'CLP — Peso chileno ($)' },
  { code: 'BRL', label: 'BRL — Real brasileño (R$)' },
  { code: 'BOB', label: 'BOB — Boliviano (Bs)' },
  { code: 'UYU', label: 'UYU — Peso uruguayo ($U)' },
  { code: 'PYG', label: 'PYG — Guaraní paraguayo (₲)' },
  { code: 'CRC', label: 'CRC — Colón costarricense (₡)' },
  { code: 'GTQ', label: 'GTQ — Quetzal guatemalteco (Q)' },
  { code: 'DOP', label: 'DOP — Peso dominicano (RD$)' },
  { code: 'VES', label: 'VES — Bolívar venezolano (Bs.D)' },
  { code: 'EUR', label: 'EUR — Euro (€)' },
] as const;

const FONT_OPTIONS = [
  { value: 'Geist', label: 'Geist', desc: 'Minimalista (Vercel)' },
  { value: 'Inter', label: 'Inter', desc: 'Neutral de interfaz' },
  { value: 'Space Grotesk', label: 'Space Grotesk', desc: 'Geométrica tech' },
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', desc: 'Geométrica moderna' },
  { value: 'DM Sans', label: 'DM Sans', desc: 'Limpia y balanceada' },
  { value: 'Manrope', label: 'Manrope', desc: 'Alta legibilidad' },
  { value: 'Outfit', label: 'Outfit', desc: 'Redondeada sutil' },
  { value: 'IBM Plex Sans', label: 'IBM Plex Sans', desc: 'Técnica corporativa' },
  { value: 'System UI', label: 'System UI', desc: 'Nativa del dispositivo' },
] as const;

const FONT_SCALE_OPTIONS = [
  { value: 'compact', label: 'Compacto', size: '13px', sampleClass: 'text-xs' },
  { value: 'normal', label: 'Normal', size: '14px', sampleClass: 'text-sm' },
  { value: 'comfortable', label: 'Amplio', size: '15.5px', sampleClass: 'text-base' },
] as const;

const RADIUS_OPTIONS = [
  { value: '0rem', label: 'Recto', preview: 'rounded-none' },
  { value: '0.375rem', label: 'Sutil', preview: 'rounded-md' },
  { value: '0.5rem', label: 'Estándar', preview: 'rounded-lg' },
  { value: '0.75rem', label: 'Suave', preview: 'rounded-xl' },
  { value: '1rem', label: 'Amplio', preview: 'rounded-2xl' },
] as const;

const MODAL_POSITION_LABELS: Record<ModalPosition, string> = {
  CENTER: 'Centro',
  TOP_CENTER: 'Arriba centro',
  BOTTOM_CENTER: 'Abajo centro',
  TOP_RIGHT: 'Arriba derecha',
  BOTTOM_RIGHT: 'Abajo derecha',
};

interface PresetDefinition {
  id: string;
  name: string;
  tagline: string;
  config: Partial<SystemAppearanceConfig>;
}

const PRESETS: readonly PresetDefinition[] = [
  {
    id: 'vercel-minimal',
    name: 'Vercel Minimal',
    tagline: 'Geist · Monocromo puro',
    config: {
      presetName: 'vercel-minimal',
      fontFamily: 'Geist',
      borderRadius: '0.5rem',
      inputStyle: 'OUTLINED_CLEAN',
      tableStyle: 'MINIMAL_CLEAN',
      lightPrimaryColor: '#000000',
      lightAccentColor: '#0070F3',
      lightDangerColor: '#EE0000',
      lightBackgroundColor: '#FAFAFA',
      lightSurfaceColor: '#FFFFFF',
      darkPrimaryColor: '#FFFFFF',
      darkAccentColor: '#3291FF',
      darkDangerColor: '#FF4545',
      darkBackgroundColor: '#000000',
      darkSurfaceColor: '#0A0A0A',
    },
  },
  {
    id: 'ocean-corporate',
    name: 'Ocean Corporate',
    tagline: 'Inter · Azul ejecutivo',
    config: {
      presetName: 'ocean-corporate',
      fontFamily: 'Inter',
      borderRadius: '0.5rem',
      inputStyle: 'SHADOW_CARD',
      tableStyle: 'ELEVATED_MODERN',
      lightPrimaryColor: '#1D4ED8',
      lightAccentColor: '#0EA5E9',
      lightDangerColor: '#DC2626',
      lightBackgroundColor: '#F1F5F9',
      lightSurfaceColor: '#FFFFFF',
      darkPrimaryColor: '#60A5FA',
      darkAccentColor: '#38BDF8',
      darkDangerColor: '#F87171',
      darkBackgroundColor: '#020617',
      darkSurfaceColor: '#0F172A',
    },
  },
  {
    id: 'emerald-fintech',
    name: 'Emerald Fintech',
    tagline: 'Plus Jakarta Sans · Orgánico',
    config: {
      presetName: 'emerald-fintech',
      fontFamily: 'Plus Jakarta Sans',
      borderRadius: '0.75rem',
      inputStyle: 'PILL_SOFT',
      tableStyle: 'SOFT_ROUNDED',
      lightPrimaryColor: '#059669',
      lightAccentColor: '#0D9488',
      lightDangerColor: '#E11D48',
      lightBackgroundColor: '#F4F9F6',
      lightSurfaceColor: '#FFFFFF',
      darkPrimaryColor: '#34D399',
      darkAccentColor: '#2DD4BF',
      darkDangerColor: '#FB7185',
      darkBackgroundColor: '#06110D',
      darkSurfaceColor: '#0D1B15',
    },
  },
  {
    id: 'violet-studio',
    name: 'Violet Studio',
    tagline: 'Space Grotesk · Neo-tech',
    config: {
      presetName: 'violet-studio',
      fontFamily: 'Space Grotesk',
      borderRadius: '0.75rem',
      inputStyle: 'FILLED_TONAL',
      tableStyle: 'MODERN_GLASS',
      lightPrimaryColor: '#6D28D9',
      lightAccentColor: '#8B5CF6',
      lightDangerColor: '#DC2626',
      lightBackgroundColor: '#F8F6FF',
      lightSurfaceColor: '#FFFFFF',
      darkPrimaryColor: '#A78BFA',
      darkAccentColor: '#C4B5FD',
      darkDangerColor: '#F87171',
      darkBackgroundColor: '#0B0814',
      darkSurfaceColor: '#151024',
    },
  },
  {
    id: 'amber-industrial',
    name: 'Amber Industrial',
    tagline: 'IBM Plex Sans · Técnico',
    config: {
      presetName: 'amber-industrial',
      fontFamily: 'IBM Plex Sans',
      borderRadius: '0.375rem',
      inputStyle: 'UNDERLINE_MINIMAL',
      tableStyle: 'BORDERED_GRID',
      lightPrimaryColor: '#B45309',
      lightAccentColor: '#D97706',
      lightDangerColor: '#B91C1C',
      lightBackgroundColor: '#FAF8F3',
      lightSurfaceColor: '#FFFFFF',
      darkPrimaryColor: '#FBBF24',
      darkAccentColor: '#F59E0B',
      darkDangerColor: '#F87171',
      darkBackgroundColor: '#0D0C09',
      darkSurfaceColor: '#171510',
    },
  },
  {
    id: 'rose-editorial',
    name: 'Rose Editorial',
    tagline: 'DM Sans · Suave editorial',
    config: {
      presetName: 'rose-editorial',
      fontFamily: 'DM Sans',
      borderRadius: '1rem',
      inputStyle: 'FLOATING_LABEL',
      tableStyle: 'STRIPED_SOFT',
      lightPrimaryColor: '#BE123C',
      lightAccentColor: '#E11D48',
      lightDangerColor: '#9F1239',
      lightBackgroundColor: '#FFF7F8',
      lightSurfaceColor: '#FFFFFF',
      darkPrimaryColor: '#FB7185',
      darkAccentColor: '#F43F5E',
      darkDangerColor: '#FDA4AF',
      darkBackgroundColor: '#13090C',
      darkSurfaceColor: '#1E1014',
    },
  },
];

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabId>('appearance');
  const { user, hasPermission, updateActiveTenantName } = useAuth();
  const { appearance, company, updateAppearanceLocal, updateCompanyLocal } = useSystemConfig();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const activeTenant = user?.activeTenant ?? null;
  const canCreateTenant = hasPermission('tenants.manage');
  const [createTenantOpen, setCreateTenantOpen] = useState(false);
  const [isPrimaryTenant, setIsPrimaryTenant] = useState(false);
  const [settingPrimary, setSettingPrimary] = useState(false);

  useEffect(() => {
    if (!activeTenant?.id) {
      setIsPrimaryTenant(false);
      return;
    }
    let cancelled = false;
    void apiFetch<{ id: string; isPrimary: boolean }>(
      `/admin/api/v1/tenants/${activeTenant.id}/primary-status`,
    ).then((res) => {
      if (!cancelled && res.ok && res.data) {
        setIsPrimaryTenant(Boolean(res.data.isPrimary));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  async function handleSetPrimaryTenant() {
    if (!activeTenant?.id || settingPrimary) return;
    setSettingPrimary(true);
    const res = await apiFetch<{ isPrimary: boolean }>(
      `/admin/api/v1/tenants/${activeTenant.id}/set-primary`,
      { method: 'POST' },
    );
    setSettingPrimary(false);
    if (res.ok) {
      setIsPrimaryTenant(true);
      showToast({
        title: 'Tenant principal actualizado',
        description: `"${activeTenant.name}" ahora define los colores y datos del sitio público.`,
        variant: 'success',
      });
    } else {
      showToast({
        title: 'No se pudo actualizar',
        description: res.error?.message || 'Verifica tus permisos.',
        variant: 'error',
      });
    }
  }

  // Company form (scoped to active multi-tenant)
  const [companyForm, setCompanyForm] = useState({
    legalName: company.legalName,
    tradeName: company.tradeName,
    supportEmail: company.supportEmail ?? '',
    taxId: '',
    phone: '',
    website: '',
    address: '',
    country: 'CO',
    timezone: 'America/Bogota',
    currency: 'USD',
    locale: company.locale ?? 'es',
    logoLightUrl: company.logoLightUrl ?? '',
    logoDarkUrl: company.logoDarkUrl ?? '',
    faviconUrl: company.faviconUrl ?? '',
  });
  const [loadingCompany, setLoadingCompany] = useState(false);

  // Appearance draft + dirty tracking
  const [draft, setDraft] = useState<SystemAppearanceConfig>(appearance);
  const [savedAppearance, setSavedAppearance] = useState<SystemAppearanceConfig>(appearance);
  const [previewDate, setPreviewDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [previewNumber, setPreviewNumber] = useState<number>(120);
  const [previewText, setPreviewText] = useState<string>('Fibra Hogar 300 Mbps');
  const [contentModalOpen, setContentModalOpen] = useState(false);
  const [offCanvasOpen, setOffCanvasOpen] = useState(false);
  const [checkboxStyle, setCheckboxStyle] = useState<string>(() => {
    try {
      return localStorage.getItem('fastline.checkbox_style') || 'ROUNDED_CLASSIC';
    } catch {
      return 'ROUNDED_CLASSIC';
    }
  });
  function handleSelectCheckboxStyle(style: string) {
    setCheckboxStyle(style);
    try {
      localStorage.setItem('fastline.checkbox_style', style);
    } catch {
      // ignore storage errors
    }
    document.documentElement.dataset.checkboxStyle = style;
    showToast({
      title: 'Estilo de checkbox actualizado',
      description: `Se aplicó "${style}" de forma global.`,
      variant: 'success',
    });
  }
  const [badgeStyle, setBadgeStyle] = useState<string>(() => {
    try {
      return localStorage.getItem('fastline.badge_style') || 'SOFT_PILL';
    } catch {
      return 'SOFT_PILL';
    }
  });
  function handleSelectBadgeStyle(style: string) {
    setBadgeStyle(style);
    try {
      localStorage.setItem('fastline.badge_style', style);
    } catch {
      // ignore storage errors
    }
    document.documentElement.dataset.badgeStyle = style;
    showToast({
      title: 'Estilo de badge actualizado',
      description: `Se aplicó "${style}" de forma global.`,
      variant: 'success',
    });
  }
  const appearanceDirty = JSON.stringify(draft) !== JSON.stringify(savedAppearance);
  useEffect(() => setDraft(appearance), [appearance]);

  useEffect(() => {
    let cancelled = false;
    setLoadingCompany(true);
    void Promise.all([
      apiFetch<{
        legalName?: string;
        tradeName?: string;
        supportEmail?: string | null;
        taxId?: string | null;
        phone?: string | null;
        website?: string | null;
        address?: string | null;
        country?: string;
        timezone?: string;
        currency?: string;
        locale?: string;
        logoLightUrl?: string | null;
        logoDarkUrl?: string | null;
        faviconUrl?: string | null;
      }>('/admin/api/v1/settings/company'),
      apiFetch<SystemAppearanceConfig>('/admin/api/v1/settings/appearance'),
    ]).then(([r, aRes]) => {
      if (cancelled) return;
      setLoadingCompany(false);
      if (r.ok && r.data) {
        const d = r.data;
        setCompanyForm({
          legalName: d.legalName ?? '',
          tradeName: d.tradeName ?? '',
          supportEmail: d.supportEmail ?? '',
          taxId: d.taxId ?? '',
          phone: d.phone ?? '',
          website: d.website ?? '',
          address: d.address ?? '',
          country: d.country ?? 'CO',
          timezone: d.timezone ?? 'America/Bogota',
          currency: d.currency ?? 'USD',
          locale: d.locale ?? 'es',
          logoLightUrl: d.logoLightUrl ?? '',
          logoDarkUrl: d.logoDarkUrl ?? '',
          faviconUrl: d.faviconUrl ?? '',
        });
        updateCompanyLocal({
          legalName: d.legalName ?? company.legalName,
          tradeName: d.tradeName ?? company.tradeName,
          supportEmail: d.supportEmail ?? null,
          logoLightUrl: d.logoLightUrl ?? null,
          logoDarkUrl: d.logoDarkUrl ?? null,
          faviconUrl: d.faviconUrl ?? null,
          locale: d.locale ?? 'es',
        });
      }
      if (aRes.ok && aRes.data) {
        setDraft(aRes.data);
        setSavedAppearance(aRes.data);
        updateAppearanceLocal(aRes.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  async function saveCompany(e: FormEvent) {
    e.preventDefault();
    const res = await apiFetch('/admin/api/v1/settings/company', {
      method: 'PUT',
      body: JSON.stringify(companyForm),
    });
    if (res.ok) {
      updateCompanyLocal({
        legalName: companyForm.legalName,
        tradeName: companyForm.tradeName,
        supportEmail: companyForm.supportEmail || null,
        logoLightUrl: companyForm.logoLightUrl || null,
        logoDarkUrl: companyForm.logoDarkUrl || null,
        faviconUrl: companyForm.faviconUrl || null,
        locale: companyForm.locale,
      });
      if (activeTenant && companyForm.tradeName.trim()) {
        updateActiveTenantName(companyForm.tradeName.trim());
      }
      showToast({
        variant: 'success',
        title: activeTenant
          ? `Datos y marca guardados para ${companyForm.tradeName.trim() || activeTenant.name}`
          : 'Datos de empresa guardados',
      });
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  function patchDraft(patch: Partial<SystemAppearanceConfig>) {
    const next = { ...draft, ...patch };
    next.lightPrimaryForeground = getAccessibleForeground(next.lightPrimaryColor);
    next.darkPrimaryForeground = getAccessibleForeground(next.darkPrimaryColor);
    setDraft(next);
    updateAppearanceLocal(next);
  }

  async function saveAppearance() {
    const res = await apiFetch<SystemAppearanceConfig>('/admin/api/v1/settings/appearance', {
      method: 'PUT',
      body: JSON.stringify(draft),
    });
    if (res.ok) {
      setDraft(res.data);
      setSavedAppearance(res.data);
      updateAppearanceLocal(res.data);
      showToast({
        variant: 'success',
        title: activeTenant
          ? `Personalización guardada para ${activeTenant.name}`
          : 'Personalización global guardada',
      });
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  async function resetAppearance() {
    const ok = await confirm({
      title: '¿Restaurar apariencia por defecto?',
      description: 'Se aplicarán nuevamente los valores minimalistas estilo Vercel.',
      confirmLabel: 'Restaurar',
      destructive: true,
    });
    if (!ok) return;
    const res = await apiFetch<SystemAppearanceConfig>('/admin/api/v1/settings/appearance/reset', {
      method: 'POST',
    });
    if (res.ok) {
      setDraft(res.data);
      setSavedAppearance(res.data);
      updateAppearanceLocal(res.data);
    } else {
      setDraft(DEFAULT_APPEARANCE_VERCEL);
      setSavedAppearance(DEFAULT_APPEARANCE_VERCEL);
      updateAppearanceLocal(DEFAULT_APPEARANCE_VERCEL);
    }
    showToast({ variant: 'info', title: 'Valores por defecto restaurados' });
  }

  const previewColumns: TableColumn<(typeof PREVIEW_ROWS)[number]>[] = [
    { key: 'isp', label: 'ISP', sortable: true },
    { key: 'plan', label: 'Plan', sortable: true },
    { key: 'estado', label: 'Estado' },
  ];

  return (
    <div className="space-y-6">
      <GlobalTabs
        tabs={TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Secciones de configuración"
      />

      {/* TAB 1: EMPRESA (Multi-Tenant + Logos Claro/Oscuro + Favicon/PWA) */}
      {activeTab === 'company' && (
        <div className="space-y-5">
        <form onSubmit={saveCompany} autoComplete="off" className="space-y-5">
          {/* Active Tenant Scope Header */}
          <div
            className="rounded-xl border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-semibold text-xs overflow-hidden border"
                style={{
                  backgroundColor: (companyForm.faviconUrl || company.faviconUrl)
                    ? 'var(--bg-canvas)'
                    : 'var(--brand-primary)',
                  borderColor: (companyForm.faviconUrl || company.faviconUrl)
                    ? 'var(--border-subtle)'
                    : 'transparent',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                {(companyForm.faviconUrl || company.faviconUrl) ? (
                  <img
                    src={companyForm.faviconUrl || company.faviconUrl || ''}
                    alt={activeTenant ? activeTenant.name : companyForm.tradeName}
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <Building2 className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold truncate">
                    {activeTenant ? activeTenant.name : companyForm.tradeName || 'Empresa principal'}
                  </span>
                  {activeTenant && (
                    <span
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded-md border"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {activeTenant.slug}
                    </span>
                  )}
                  {activeTenant && isPrimaryTenant && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <Star className="w-3 h-3 fill-current" />
                      Principal (sitio web)
                    </span>
                  )}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {loadingCompany
                    ? 'Cargando configuración del tenant...'
                    : 'Los datos, logos y favicon se actualizan según el tenant activo en el menú lateral.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {canCreateTenant && activeTenant && !isPrimaryTenant && (
                <button
                  type="button"
                  onClick={handleSetPrimaryTenant}
                  disabled={settingPrimary}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-medium cursor-pointer hover:border-[var(--brand-accent)] transition-colors disabled:opacity-50"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Star className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                  {settingPrimary ? 'Guardando...' : 'Definir como principal'}
                </button>
              )}
              {canCreateTenant && (
                <button
                  type="button"
                  onClick={() => setCreateTenantOpen(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-medium cursor-pointer hover:border-[var(--border-strong)] transition-colors"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nuevo tenant
                </button>
              )}
              <button
                type="submit"
                disabled={loadingCompany}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Save className="w-3.5 h-3.5" />
                Guardar empresa
              </button>
            </div>
          </div>

          {/* Brand Asset Cards (Logo Light, Logo Dark, Favicon + PWA) */}
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div>
              <h3 className="text-sm font-semibold">Identidad Visual y PWA</h3>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Sube el logo para modo claro, modo oscuro y el favicon que también se usará como icono de la app PWA.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
              <BrandAssetCard
                variant="logo-light"
                title="Logo (Modo Claro)"
                description="Para fondos claros y reportes"
                value={companyForm.logoLightUrl}
                onChange={(val) => setCompanyForm((p) => ({ ...p, logoLightUrl: val }))}
                brandName={companyForm.tradeName || 'FASTLINE'}
              />
              <BrandAssetCard
                variant="logo-dark"
                title="Logo (Modo Oscuro)"
                description="Para fondos oscuros y login"
                value={companyForm.logoDarkUrl}
                onChange={(val) => setCompanyForm((p) => ({ ...p, logoDarkUrl: val }))}
                brandName={companyForm.tradeName || 'FASTLINE'}
              />
              <BrandAssetCard
                variant="favicon-pwa"
                title="Favicon e Icono PWA"
                description="Misma imagen para navegador y app"
                value={companyForm.faviconUrl}
                onChange={(val) => setCompanyForm((p) => ({ ...p, faviconUrl: val }))}
                brandName={companyForm.tradeName || 'FASTLINE'}
              />
            </div>
          </div>

          {/* Company Data Fields */}
          <div
            className="rounded-xl border p-6 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div>
              <h3 className="text-sm font-semibold">Datos Fiscales y de Contacto</h3>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Se aplican al tenant activo para facturación, correos y encabezado del sistema.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { key: 'legalName', label: 'Razón social', placeholder: 'Ej. FASTLINE Telecomunicaciones S.A.' },
                { key: 'tradeName', label: 'Nombre comercial', placeholder: 'Ej. FASTLINE' },
                { key: 'taxId', label: 'NIT / RUC / RFC', placeholder: 'Ej. 900.123.456-7' },
                { key: 'supportEmail', label: 'Correo de soporte', placeholder: 'soporte@empresa.com', type: 'email' },
                { key: 'phone', label: 'Teléfono', placeholder: '+57 300 000 0000', type: 'tel' },
                { key: 'website', label: 'Sitio web', placeholder: 'https://tuempresa.com', type: 'url' },
                { key: 'address', label: 'Dirección', placeholder: 'Calle principal #123' },
              ].map((f) => (
                <GlobalInputField
                  key={f.key}
                  label={f.label}
                  type={f.type ?? 'text'}
                  placeholder={f.placeholder}
                  value={(companyForm as Record<string, string>)[f.key]}
                  onChange={(val) =>
                    setCompanyForm((p) => ({ ...p, [f.key]: val }))
                  }
                  styleOverride={draft.inputStyle}
                />
              ))}

              <div className="space-y-1.5">
                <label htmlFor="company-currency-select" className="block text-xs font-medium">
                  Moneda
                </label>
                <select
                  id="company-currency-select"
                  value={companyForm.currency || 'USD'}
                  onChange={(e) =>
                    setCompanyForm((p) => ({ ...p, currency: e.target.value }))
                  }
                  className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none transition-all duration-150 hover:border-[var(--border-strong)] focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          </form>

          <CompanyExtraCards
            tenantId={activeTenant?.id}
            tenantName={activeTenant?.name || companyForm.tradeName}
            inputStyle={draft.inputStyle}
          />

          <SeoSettingsSection key={activeTenant?.id ?? 'default'} />
        </div>
      )}

      <CreateTenantModal
        open={createTenantOpen}
        onClose={() => setCreateTenantOpen(false)}
      />

      {/* TAB 2: PERSONALIZACIÓN GLOBAL */}
      {activeTab === 'appearance' && (
        <div className="space-y-6">
          {/* Presets */}
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold">Presets rápidos</h2>
                {activeTenant && (
                  <span
                    className="text-[10px] font-mono px-2 py-0.5 rounded-md border"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Tenant: {activeTenant.name}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void resetAppearance()}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar por defecto
                </button>
                <button
                  type="button"
                  onClick={() => void saveAppearance()}
                  className="inline-flex items-center gap-1.5 h-8 px-4 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar cambios
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 min-w-0">
              {PRESETS.map((preset) => {
                const c = preset.config;
                const active = draft.presetName === preset.id;
                const radius = c.borderRadius ?? '0.5rem';
                const lightFg = getAccessibleForeground(c.lightPrimaryColor ?? '#000000');
                const darkFg = getAccessibleForeground(c.darkPrimaryColor ?? '#FFFFFF');

                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => patchDraft(c)}
                    className="group min-w-0 rounded-xl border p-2.5 text-left cursor-pointer transition-all duration-150 hover:border-[var(--border-strong)] hover:-translate-y-0.5 flex flex-col gap-2.5 overflow-hidden"
                    style={{
                      borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      backgroundColor: active
                        ? 'color-mix(in srgb, var(--brand-accent) 6%, var(--bg-canvas))'
                        : 'var(--bg-canvas)',
                      boxShadow: active
                        ? '0 0 0 1px var(--brand-accent)'
                        : undefined,
                    }}
                  >
                    {/* Modern Split Light / Dark Miniature UI Thumbnail */}
                    <div
                      className="relative w-full h-24 rounded-lg border overflow-hidden grid grid-cols-2"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        borderRadius: radius,
                      }}
                    >
                      {/* Light half */}
                      <div
                        className="p-2 flex flex-col justify-between relative"
                        style={{ backgroundColor: c.lightBackgroundColor }}
                      >
                        <div className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-black/15" />
                          <span className="w-1.5 h-1.5 rounded-full bg-black/10" />
                          <span
                            className="ml-auto text-[7px] font-mono uppercase opacity-45"
                            style={{ color: '#09090B' }}
                          >
                            Light
                          </span>
                        </div>
                        <div
                          className="p-1.5 border space-y-1.5 shadow-xs"
                          style={{
                            backgroundColor: c.lightSurfaceColor,
                            borderColor: 'rgba(0,0,0,0.08)',
                            borderRadius: radius,
                          }}
                        >
                          <div className="h-1.5 w-10 rounded-full bg-black/15" />
                          <div className="h-1 w-14 rounded-full bg-black/10" />
                          <div className="flex items-center gap-1 pt-0.5">
                            <span
                              className="h-3 px-1.5 inline-flex items-center text-[6px] font-semibold"
                              style={{
                                backgroundColor: c.lightPrimaryColor,
                                color: lightFg,
                                borderRadius: radius,
                              }}
                            >
                              OK
                            </span>
                            <span
                              className="w-3 h-3 rounded-full opacity-90"
                              style={{ backgroundColor: c.lightAccentColor }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Dark half */}
                      <div
                        className="p-2 flex flex-col justify-between relative border-l"
                        style={{
                          backgroundColor: c.darkBackgroundColor,
                          borderColor: 'rgba(255,255,255,0.08)',
                        }}
                      >
                        <div className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
                          <span className="w-1.5 h-1.5 rounded-full bg-white/10" />
                          <span
                            className="ml-auto text-[7px] font-mono uppercase opacity-50"
                            style={{ color: '#EDEDED' }}
                          >
                            Dark
                          </span>
                        </div>
                        <div
                          className="p-1.5 border space-y-1.5"
                          style={{
                            backgroundColor: c.darkSurfaceColor,
                            borderColor: 'rgba(255,255,255,0.1)',
                            borderRadius: radius,
                          }}
                        >
                          <div className="h-1.5 w-10 rounded-full bg-white/20" />
                          <div className="h-1 w-14 rounded-full bg-white/10" />
                          <div className="flex items-center gap-1 pt-0.5">
                            <span
                              className="h-3 px-1.5 inline-flex items-center text-[6px] font-semibold"
                              style={{
                                backgroundColor: c.darkPrimaryColor,
                                color: darkFg,
                                borderRadius: radius,
                              }}
                            >
                              OK
                            </span>
                            <span
                              className="w-3 h-3 rounded-full opacity-90"
                              style={{ backgroundColor: c.darkAccentColor }}
                            />
                          </div>
                        </div>
                      </div>

                      {active && (
                        <span
                          className="absolute top-1.5 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center shadow-md"
                          style={{
                            backgroundColor: 'var(--brand-accent)',
                            color: '#FFFFFF',
                          }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    {/* Card Footer Info */}
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{preset.name}</div>
                        <div
                          className="text-[10px] truncate mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {preset.tagline}
                        </div>
                      </div>
                      <div className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                        {[
                          c.lightPrimaryColor,
                          c.lightAccentColor,
                          c.darkPrimaryColor,
                          c.darkAccentColor,
                        ].map((hex, i) => (
                          <span
                            key={`${preset.id}-${i}`}
                            className="w-3.5 h-3.5 rounded-full border"
                            style={{
                              backgroundColor: hex,
                              borderColor: 'var(--bg-surface)',
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Independent Light / Dark Colors & Backgrounds */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              {
                title: 'Modo Claro (Colores y Fondos)',
                subtitle: 'Selector táctil y paleta WCAG para tema claro',
                surface: draft.lightSurfaceColor,
                fields: [
                  { k: 'lightPrimaryColor', l: 'Primario', checkContrast: true },
                  { k: 'lightAccentColor', l: 'Acento', checkContrast: true },
                  { k: 'lightDangerColor', l: 'Peligro', checkContrast: true },
                  { k: 'lightBackgroundColor', l: 'Fondo (canvas)', checkContrast: false },
                  { k: 'lightSurfaceColor', l: 'Superficie (tarjetas)', checkContrast: false },
                ] as const,
              },
              {
                title: 'Modo Oscuro (Colores y Fondos)',
                subtitle: 'Selector táctil y paleta WCAG para tema oscuro',
                surface: draft.darkSurfaceColor,
                fields: [
                  { k: 'darkPrimaryColor', l: 'Primario', checkContrast: true },
                  { k: 'darkAccentColor', l: 'Acento', checkContrast: true },
                  { k: 'darkDangerColor', l: 'Peligro', checkContrast: true },
                  { k: 'darkBackgroundColor', l: 'Fondo (canvas)', checkContrast: false },
                  { k: 'darkSurfaceColor', l: 'Superficie (tarjetas)', checkContrast: false },
                ] as const,
              },
            ].map((group) => (
              <div
                key={group.title}
                className="min-w-0 rounded-xl border p-5 space-y-4"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div>
                  <h3 className="text-sm font-semibold">{group.title}</h3>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {group.subtitle}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {group.fields.map((f) => (
                    <GlobalColorField
                      key={f.k}
                      label={f.l}
                      value={draft[f.k]}
                      contrastAgainst={f.checkContrast ? group.surface : undefined}
                      onChange={(hex) => patchDraft({ [f.k]: hex })}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Typography, Font Scale & Border Radius */}
          <div
            className="rounded-xl border p-5 space-y-5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Type className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
                <div>
                  <h3 className="text-sm font-semibold">Tipografía, Tamaño y Geometría</h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Las fuentes se cargan dinámicamente en PC y móvil
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Font family */}
              <div className="space-y-2 lg:col-span-2">
                <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Familia tipográfica
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {FONT_OPTIONS.map((opt) => {
                    const active = draft.fontFamily === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => patchDraft({ fontFamily: opt.value })}
                        className="p-2.5 rounded-lg border text-left cursor-pointer transition-all duration-150 hover:border-[var(--border-strong)]"
                        style={{
                          borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                          backgroundColor: active
                            ? 'color-mix(in srgb, var(--brand-accent) 8%, var(--bg-canvas))'
                            : 'var(--bg-canvas)',
                        }}
                      >
                        <div className="text-xs font-semibold truncate">{opt.label}</div>
                        <div
                          className="text-[10px] truncate mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font scale + Radius */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Tamaño de tipografía
                  </label>
                  <div
                    className="grid grid-cols-3 gap-1 p-1 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {FONT_SCALE_OPTIONS.map((sc) => {
                      const active = draft.fontScale === sc.value;
                      return (
                        <button
                          key={sc.value}
                          type="button"
                          onClick={() => patchDraft({ fontScale: sc.value })}
                          className="py-2 px-1.5 rounded-md text-center cursor-pointer transition-all duration-150 border"
                          style={{
                            borderColor: active ? 'var(--border-subtle)' : 'transparent',
                            backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                            color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                          }}
                        >
                          <div className={`${sc.sampleClass} font-semibold leading-none`}>Aa</div>
                          <div className="text-[10px] mt-1 font-medium">{sc.label}</div>
                          <div className="text-[9px] font-mono opacity-70">{sc.size}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Radio de bordes
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {RADIUS_OPTIONS.map((r) => {
                      const active = (draft.borderRadius || '0.5rem') === r.value;
                      return (
                        <button
                          key={r.value}
                          type="button"
                          onClick={() => patchDraft({ borderRadius: r.value })}
                          className="flex flex-col items-center gap-1 py-2 px-1 rounded-lg border cursor-pointer transition-all duration-150 hover:border-[var(--border-strong)]"
                          style={{
                            borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                            backgroundColor: active
                              ? 'color-mix(in srgb, var(--brand-accent) 8%, var(--bg-canvas))'
                              : 'var(--bg-canvas)',
                          }}
                          title={`${r.label} (${r.value})`}
                        >
                          <span
                            className={`w-5 h-5 border-2 ${r.preview}`}
                            style={{ borderColor: active ? 'var(--brand-accent)' : 'var(--text-muted)' }}
                          />
                          <span className="text-[10px] leading-none">{r.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Live Typography Specimen */}
            <div
              className="rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                borderRadius: 'var(--radius-base)',
              }}
            >
              <div className="space-y-0.5 min-w-0">
                <h4 className="text-base font-semibold tracking-tight truncate">
                  Panel de control {company.tradeName} — Vista previa en vivo
                </h4>
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  Los textos, formularios y métricas se adaptan al instante en escritorio y móvil.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <span
                  className="px-2.5 py-1 text-xs font-mono tabular-nums border"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    borderRadius: 'var(--radius-base)',
                  }}
                >
                  {draft.fontFamily} · {draft.fontScale}
                </span>
                <span
                  className="px-2.5 py-1 text-xs font-mono tabular-nums font-medium"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                    borderRadius: 'var(--radius-base)',
                  }}
                >
                  300 Mbps · $49.90
                </span>
              </div>
            </div>
          </div>

          {/* Toasts + Modals */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div
              className="rounded-xl border p-5 space-y-3"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">6 Estilos de Toasts</h3>
                <button
                  type="button"
                  onClick={() =>
                    showToast({
                      variant: 'success',
                      title: 'Vista previa de Toast',
                      description: `Estilo actual: ${draft.toastStyle}`,
                    })
                  }
                  className="text-xs px-2.5 py-1 rounded-md border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Probar Toast
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {TOAST_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ toastStyle: s as ToastStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[11px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.toastStyle === s ? 'var(--text-primary)' : 'var(--border-subtle)',
                      backgroundColor:
                        draft.toastStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <select
                value={draft.toastPosition}
                onChange={(e) => patchDraft({ toastPosition: e.target.value as ToastPosition })}
                className="ui-select w-full h-10 px-3 text-xs rounded-lg border outline-none transition-all duration-150 hover:border-[var(--border-strong)] focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              >
                {TOAST_POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    Posición: {p}
                  </option>
                ))}
              </select>
            </div>

            <div
              className="rounded-xl border p-5 space-y-3"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">6 Estilos de Modales</h3>
                <button
                  type="button"
                  onClick={() =>
                    void confirm({
                      title: `Modal estilo ${draft.modalStyle}`,
                      description: 'Así se verán las confirmaciones críticas en todo el sistema.',
                      confirmLabel: 'Entendido',
                    })
                  }
                  className="text-xs px-2.5 py-1 rounded-md border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Probar Modal
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {MODAL_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ modalStyle: s as ModalStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[11px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.modalStyle === s ? 'var(--text-primary)' : 'var(--border-subtle)',
                      backgroundColor:
                        draft.modalStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <select
                value={draft.modalPosition}
                onChange={(e) => patchDraft({ modalPosition: e.target.value as ModalPosition })}
                className="ui-select w-full h-10 px-3 text-xs rounded-lg border outline-none transition-all duration-150 hover:border-[var(--border-strong)] focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              >
                {MODAL_POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    Posición: {MODAL_POSITION_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 9 Table styles + live preview */}
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">
                {TABLE_STYLES.length} Estilos de Tabla Global (Responsive sin scroll horizontal)
              </h3>
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg border text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {[
                  { id: 'stacked-cards' as const, label: 'Cards auto-colapsables' },
                  { id: 'collapsible-rows' as const, label: 'Siempre colapsable' },
                ].map((opt) => {
                  const active = draft.tableMobileLayout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchDraft({ tableMobileLayout: opt.id })}
                      className="px-2.5 py-1 rounded-md cursor-pointer transition-colors border font-medium"
                      style={{
                        borderColor: active ? 'var(--border-subtle)' : 'transparent',
                        backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {TABLE_STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => patchDraft({ tableStyle: s as TableStyle })}
                  className="min-w-0 truncate px-2.5 py-2 text-[10px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                  title={s}
                  style={{
                    borderColor:
                      draft.tableStyle === s ? 'var(--text-primary)' : 'var(--border-subtle)',
                    backgroundColor:
                      draft.tableStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
            <GlobalDataTable
              rows={PREVIEW_ROWS}
              columns={previewColumns}
              styleOverride={draft.tableStyle}
              searchPlaceholder="Buscar ISP de prueba..."
            />
          </div>

          {/* 6 Calendar + Date + Number styles with live previews */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Calendar */}
            <div
              className="rounded-xl border p-5 space-y-4"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <h3 className="text-sm font-semibold">Estilos de Calendario</h3>
              <div className="grid grid-cols-2 gap-2">
                {CALENDAR_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ calendarStyle: s as CalendarStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[10px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.calendarStyle === s ? 'var(--text-primary)' : 'var(--border-subtle)',
                      backgroundColor:
                        draft.calendarStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="pt-1 flex justify-center">
                <GlobalCalendar styleOverride={draft.calendarStyle} />
              </div>
            </div>

            {/* Date Field */}
            <div
              className="rounded-xl border p-5 space-y-4 flex flex-col"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <h3 className="text-sm font-semibold">Estilos de Fecha</h3>
              <div className="grid grid-cols-2 gap-2">
                {DATE_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ dateStyle: s as DateStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[10px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.dateStyle === s ? 'var(--text-primary)' : 'var(--border-subtle)',
                      backgroundColor:
                        draft.dateStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div
                className="p-4 rounded-xl border mt-auto"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <GlobalDateField
                  label="Fecha de corte / vencimiento"
                  value={previewDate}
                  onChange={setPreviewDate}
                  styleOverride={draft.dateStyle}
                />
              </div>
            </div>

            {/* Number Field */}
            <div
              className="rounded-xl border p-5 space-y-4 flex flex-col"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <h3 className="text-sm font-semibold">Estilos de Campo Número</h3>
              <div className="grid grid-cols-2 gap-2">
                {NUMBER_INPUT_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ numberInputStyle: s as NumberInputStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[10px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.numberInputStyle === s
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)',
                      backgroundColor:
                        draft.numberInputStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div
                className="p-4 rounded-xl border mt-auto"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <GlobalNumberField
                  label="Ancho de banda del plan"
                  value={previewNumber}
                  onChange={setPreviewNumber}
                  min={1}
                  max={10000}
                  step={10}
                  unit="Mbps"
                  styleOverride={draft.numberInputStyle}
                />
              </div>
            </div>
          </div>

          {/* Inputs + Content Modal + Off-Canvas */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Input Fields */}
            <div
              className="rounded-xl border p-5 space-y-4 flex flex-col"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <h3 className="text-sm font-semibold">Estilos de Campos (Input)</h3>
              <div className="grid grid-cols-2 gap-2">
                {INPUT_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ inputStyle: s as InputStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[10px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.inputStyle === s ? 'var(--text-primary)' : 'var(--border-subtle)',
                      backgroundColor:
                        draft.inputStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div
                className="p-4 rounded-xl border mt-auto"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <GlobalInputField
                  label="Nombre del plan"
                  value={previewText}
                  onChange={setPreviewText}
                  styleOverride={draft.inputStyle}
                />
              </div>
            </div>

            {/* Content Modal */}
            <div
              className="rounded-xl border p-5 space-y-4 flex flex-col"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Modal de Contenido</h3>
                <button
                  type="button"
                  onClick={() => setContentModalOpen(true)}
                  className="text-xs px-2.5 py-1 rounded-md border cursor-pointer shrink-0"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Probar Modal
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {CONTENT_MODAL_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ contentModalStyle: s as ContentModalStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[10px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.contentModalStyle === s
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)',
                      backgroundColor:
                        draft.contentModalStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Off-Canvas */}
            <div
              className="rounded-xl border p-5 space-y-4 flex flex-col"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Estilos de Off-Canvas</h3>
                <button
                  type="button"
                  onClick={() => setOffCanvasOpen(true)}
                  className="text-xs px-2.5 py-1 rounded-md border cursor-pointer shrink-0"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Probar Panel
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {OFFCANVAS_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patchDraft({ offCanvasStyle: s as OffCanvasStyle })}
                    className="min-w-0 truncate px-2.5 py-2 text-[10px] font-mono rounded-lg border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                    title={s}
                    style={{
                      borderColor:
                        draft.offCanvasStyle === s
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)',
                      backgroundColor:
                        draft.offCanvasStyle === s ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 6 Checkbox Styles */}
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Estilos de Checkbox</h3>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Se aplica de forma global a todas las casillas de verificación del panel.
                </p>
              </div>
              <span
                className="text-[10px] font-mono px-2 py-1 rounded-md border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-muted)',
                }}
              >
                {checkboxStyle}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {[
                { id: 'ROUNDED_CLASSIC', name: 'Rounded Classic', desc: 'Bordes suaves y relleno sólido' },
                { id: 'CIRCLE_CHECK', name: 'Circle Check', desc: 'Circular estilo Material 3' },
                { id: 'SHARP_SQUARE', name: 'Sharp Square', desc: 'Cuadrado técnico y limpio' },
                { id: 'TONAL_SOFT', name: 'Tonal Soft', desc: 'Fondo tonal sin borde fuerte' },
                { id: 'OUTLINED_BOLD', name: 'Outlined Bold', desc: 'Contorno marcado y check en acento' },
                { id: 'MINIMAL_CHECK', name: 'Minimal Check', desc: 'Alto contraste monocromático' },
              ].map((opt) => {
                const active = checkboxStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectCheckboxStyle(opt.id)}
                    data-checkbox-preview={opt.id}
                    className="rounded-xl border p-3.5 text-left transition-all cursor-pointer flex flex-col gap-3"
                    style={{
                      borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      backgroundColor: active
                        ? 'color-mix(in srgb, var(--brand-accent) 6%, var(--bg-surface))'
                        : 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">{opt.name}</div>
                        <div className="text-[10px] font-mono mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                          {opt.id}
                        </div>
                      </div>
                      {active && (
                        <span
                          className="inline-flex items-center justify-center w-5 h-5 rounded-full shrink-0"
                          style={{
                            backgroundColor: 'var(--brand-accent)',
                            color: '#FFFFFF',
                          }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      <label className="inline-flex items-center gap-1.5 text-[11px] pointer-events-none">
                        <input type="checkbox" checked readOnly />
                        <span>Activo</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] pointer-events-none" style={{ color: 'var(--text-muted)' }}>
                        <input type="checkbox" checked={false} readOnly />
                        <span>Inactivo</span>
                      </label>
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6 Badge Styles */}
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Estilos de Badge</h3>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Se aplica de forma global a todas las etiquetas y estados del panel.
                </p>
              </div>
              <span
                className="text-[10px] font-mono px-2 py-1 rounded-md border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-muted)',
                }}
              >
                {badgeStyle}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {[
                { id: 'SOFT_PILL', name: 'Soft Pill', desc: 'Cápsula tonal suave (Material 3)' },
                { id: 'OUTLINED_CRISP', name: 'Outlined Crisp', desc: 'Contorno definido sobre fondo limpio' },
                { id: 'SOLID_BOLD', name: 'Solid Bold', desc: 'Relleno sólido de alto contraste' },
                { id: 'SUBTLE_RECT', name: 'Subtle Rect', desc: 'Rectangular compacto con borde sutil' },
                { id: 'DOT_INDICATOR', name: 'Dot Indicator', desc: 'Punto de estado sobre superficie neutra' },
                { id: 'MINIMAL_TAG', name: 'Minimal Tag', desc: 'Etiqueta micro en mayúsculas' },
              ].map((opt) => {
                const active = badgeStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectBadgeStyle(opt.id)}
                    data-badge-preview={opt.id}
                    className="rounded-xl border p-3.5 text-left transition-all cursor-pointer flex flex-col gap-3"
                    style={{
                      borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      backgroundColor: active
                        ? 'color-mix(in srgb, var(--brand-accent) 6%, var(--bg-surface))'
                        : 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">{opt.name}</div>
                        <div className="text-[10px] font-mono mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                          {opt.id}
                        </div>
                      </div>
                      {active && (
                        <span
                          className="inline-flex items-center justify-center w-5 h-5 rounded-full shrink-0"
                          style={{
                            backgroundColor: 'var(--brand-accent)',
                            color: '#FFFFFF',
                          }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div
                      className="flex flex-wrap items-center gap-2 pt-2 border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span
                        className="fl-badge"
                        data-badge-tone="success"
                        style={{ backgroundColor: 'rgba(16, 185, 129, 0.14)', color: '#059669' }}
                      >
                        Activo
                      </span>
                      <span
                        className="fl-badge"
                        data-badge-tone="warning"
                        style={{ backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#d97706' }}
                      >
                        Pendiente
                      </span>
                      <span
                        className="fl-badge"
                        data-badge-tone="danger"
                        style={{ backgroundColor: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' }}
                      >
                        Vencido
                      </span>
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <GlobalContentModal
            open={contentModalOpen}
            onClose={() => setContentModalOpen(false)}
            title={`Modal de contenido — ${draft.contentModalStyle}`}
            styleOverride={draft.contentModalStyle}
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setContentModalOpen(false)}
                  className="h-9 px-4 rounded-lg text-xs border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => setContentModalOpen(false)}
                  className="h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  Guardar ejemplo
                </button>
              </>
            }
          >
            <div className="space-y-4">
              <GlobalInputField
                label="Nombre del servicio"
                value={previewText}
                onChange={setPreviewText}
                styleOverride={draft.inputStyle}
              />
              <GlobalDateField
                label="Fecha de inicio"
                value={previewDate}
                onChange={setPreviewDate}
                styleOverride={draft.dateStyle}
              />
              <GlobalNumberField
                label="Velocidad"
                value={previewNumber}
                onChange={setPreviewNumber}
                unit="Mbps"
                styleOverride={draft.numberInputStyle}
              />
            </div>
          </GlobalContentModal>

          <GlobalOffCanvas
            open={offCanvasOpen}
            onClose={() => setOffCanvasOpen(false)}
            title={`Off-Canvas — ${draft.offCanvasStyle}`}
            styleOverride={draft.offCanvasStyle}
            footer={
              <button
                type="button"
                onClick={() => setOffCanvasOpen(false)}
                className="h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                Cerrar vista previa
              </button>
            }
          >
            <div className="space-y-4">
              <GlobalInputField
                label="Nombre del registro"
                value={previewText}
                onChange={setPreviewText}
                styleOverride={draft.inputStyle}
              />
              <GlobalDateField
                label="Fecha de corte"
                value={previewDate}
                onChange={setPreviewDate}
                styleOverride={draft.dateStyle}
              />
              <GlobalNumberField
                label="Ancho de banda"
                value={previewNumber}
                onChange={setPreviewNumber}
                unit="Mbps"
                styleOverride={draft.numberInputStyle}
              />
            </div>
          </GlobalOffCanvas>

          {/* Estilos de Chat (movido dentro de Personalización) */}
          <ChatStylesSection />
        </div>
      )}

      {/* TAB: CONSTRUCTORES (Contratos y Recibos) */}
      {activeTab === 'builders' && <BuildersSettingsSection />}

      {/* TAB 3: USUARIOS Y ROLES */}
      {activeTab === 'users' && <UsersRolesSection />}

      {/* TAB 4: CONEXIONES API */}
      {activeTab === 'apis' && <ApiConnectionsSection />}

      {/* TAB 5: ACTUALIZACIONES (incluye Backups de BD) */}
      {activeTab === 'updates' && <UpdatesSection />}

      {/* Floating Unsaved Changes Pill Bar (Responsive: mobile above dock, desktop bottom-right) */}
      {activeTab === 'appearance' &&
        appearanceDirty &&
        createPortal(
          <div
            className="fixed left-4 right-4 md:left-auto md:right-8 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:bottom-6 z-[90] px-3.5 py-2 rounded-full border backdrop-blur-xl flex items-center justify-between md:justify-center gap-3 animate-md3-float-up"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
              boxShadow: 'var(--md3-elevation-3)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0 pl-1">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--brand-accent)' }}
              />
              <span className="text-xs font-medium whitespace-nowrap truncate">
                <span className="hidden sm:inline">Cambios sin guardar</span>
                <span className="sm:hidden">Sin guardar</span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDraft(savedAppearance);
                  updateAppearanceLocal(savedAppearance);
                }}
                className="h-8 px-3 rounded-full border text-xs font-medium cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => void saveAppearance()}
                className="h-8 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-95 transition-all shrink-0"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar</span>
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
