import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Globe, Save, Share2 } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from './GlobalInputField.js';
import { BrandAssetCard } from './BrandAssetCard.js';
import { Md3Switch } from './Md3Switch.js';

interface SeoConfig {
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  canonicalUrl: string;
  robots: 'index, follow' | 'noindex, follow' | 'index, nofollow' | 'noindex, nofollow';
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  ogType: 'website' | 'article' | 'business.business';
  ogSiteName: string;
  ogLocale: string;
  twitterCard: 'summary_large_image' | 'summary';
  twitterHandle: string;
  themeColor: string;
  googleSiteVerification: string;
  googleAnalyticsId: string;
  schemaOrgType: 'InternetServiceProvider' | 'LocalBusiness' | 'Organization';
  schemaOrgAreaServed: string;
  schemaOrgPriceRange: string;
  sitemapEnabled: boolean;
  robotsTxt: string;
  promoEnabled: boolean;
  promoBadge: string;
  promoText: string;
  promoCtaLabel: string;
  promoCtaHref: string;
}

const DEFAULT_SEO: SeoConfig = {
  metaTitle: '',
  metaDescription: '',
  keywords: '',
  canonicalUrl: '',
  robots: 'index, follow',
  ogTitle: '',
  ogDescription: '',
  ogImageUrl: '',
  ogType: 'website',
  ogSiteName: '',
  ogLocale: 'es_PE',
  twitterCard: 'summary_large_image',
  twitterHandle: '',
  themeColor: '#094F98',
  googleSiteVerification: '',
  googleAnalyticsId: '',
  schemaOrgType: 'InternetServiceProvider',
  schemaOrgAreaServed: '',
  schemaOrgPriceRange: '$$',
  sitemapEnabled: true,
  robotsTxt: '',
  promoEnabled: false,
  promoBadge: 'Oferta',
  promoText: 'Instalación gratis en zonas nuevas de cobertura FTTH',
  promoCtaLabel: 'Ver planes',
  promoCtaHref: '#planes',
};

export function SeoSettingsSection() {
  const { user } = useAuth();
  const { company, appearance } = useSystemConfig();
  const { showToast } = useToast();
  const activeTenant = user?.activeTenant ?? null;

  const [form, setForm] = useState<SeoConfig>(DEFAULT_SEO);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void apiFetch<Partial<SeoConfig>>('/admin/api/v1/settings/seo').then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.ok && res.data) {
        setForm({ ...DEFAULT_SEO, ...res.data });
      } else {
        setForm(DEFAULT_SEO);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  const setField = <K extends keyof SeoConfig>(key: K, value: SeoConfig[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await apiFetch<SeoConfig>('/admin/api/v1/settings/seo', {
      method: 'PUT',
      body: JSON.stringify(form),
    });
    setSaving(false);
    if (res.ok) {
      showToast({
        title: 'SEO guardado',
        description: 'Los metadatos y Open Graph ya están listos para el frontend público.',
        variant: 'success',
      });
    } else {
      showToast({
        title: 'Error al guardar SEO',
        description: res.error?.message || 'Verifica los campos e intenta nuevamente.',
        variant: 'error',
      });
    }
  }

  const previewTitle =
    form.metaTitle.trim() || `${company.tradeName || 'FASTLINE'} — Fibra Óptica & Conectividad`;
  const previewDesc =
    form.metaDescription.trim() ||
    'Internet de fibra óptica simétrica de alta velocidad, planes transparentes, soporte técnico local y portal de autoatención.';
  const previewUrl = form.canonicalUrl.trim() || 'https://tudominio.com';
  const previewOgTitle = form.ogTitle.trim() || previewTitle;
  const previewOgDesc = form.ogDescription.trim() || previewDesc;
  const previewDomain = (() => {
    try {
      return new URL(previewUrl).hostname;
    } catch {
      return previewUrl.replace(/^https?:\/\//, '');
    }
  })();

  return (
    <form onSubmit={handleSave} autoComplete="off" className="space-y-6">
      {/* Top action bar */}
      <div
        className="rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
            <span className="text-sm font-semibold">
              SEO y Open Graph · {activeTenant?.name || company.tradeName || 'Global'}
            </span>
          </div>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {loading
              ? 'Cargando configuración SEO...'
              : 'Controla cómo aparece tu sitio en Google, WhatsApp, Facebook, X/Twitter y datos estructurados.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <a
            href="/admin/api/v1/public/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-medium hover:border-[var(--border-strong)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            sitemap.xml
            <ExternalLink className="w-3 h-3 opacity-70" />
          </a>
          <a
            href="/admin/api/v1/public/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-medium hover:border-[var(--border-strong)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            robots.txt
            <ExternalLink className="w-3 h-3 opacity-70" />
          </a>
          <button
            type="submit"
            disabled={loading || saving}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Guardando...' : 'Guardar SEO'}
          </button>
        </div>
      </div>

      {/* Live Previews (Google + Social Share) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          className="rounded-xl border p-5 space-y-2.5 min-w-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Vista previa en Google
          </p>
          <div className="rounded-lg border p-4 space-y-1" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {previewDomain}
            </p>
            <p className="text-base font-medium leading-snug line-clamp-1" style={{ color: '#1a0dab' }}>
              <span className="dark:text-blue-400">{previewTitle}</span>
            </p>
            <p className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--text-muted)' }}>
              {previewDesc}
            </p>
          </div>
        </div>

        <div
          className="rounded-xl border p-5 space-y-2.5 min-w-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Share2 className="w-3.5 h-3.5" />
            Vista previa en WhatsApp / Redes
          </p>
          <div className="rounded-xl border overflow-hidden flex items-stretch" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
            <div
              className="w-28 shrink-0 flex items-center justify-center overflow-hidden border-r"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
            >
              {form.ogImageUrl ? (
                <img src={form.ogImageUrl} alt="Open Graph" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[10px] font-mono px-2 text-center" style={{ color: 'var(--text-muted)' }}>
                  1200×630
                </span>
              )}
            </div>
            <div className="p-3 min-w-0 flex-1 space-y-0.5">
              <p className="text-[10px] uppercase tracking-wider truncate" style={{ color: 'var(--text-muted)' }}>
                {previewDomain}
              </p>
              <p className="text-xs font-semibold line-clamp-1">{previewOgTitle}</p>
              <p className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                {previewOgDesc}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Meta Basics */}
      <div
        className="rounded-xl border p-6 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div>
          <h3 className="text-sm font-semibold">Metadatos principales (SEO)</h3>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Título, descripción y palabras clave recomendadas: título ≤ 60 caracteres, descripción ≤ 160 caracteres.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <GlobalInputField
              label={`Título SEO (${form.metaTitle.length}/120)`}
              placeholder="Ej. FASTLINE — Internet de Fibra Óptica Simétrica"
              value={form.metaTitle}
              onChange={(val) => setField('metaTitle', val)}
              styleOverride={appearance.inputStyle}
            />
          </div>

          <div className="md:col-span-2 space-y-1.5">
            <label className="block text-xs font-medium">
              Meta descripción ({form.metaDescription.length}/320)
            </label>
            <textarea
              rows={2}
              maxLength={320}
              value={form.metaDescription}
              onChange={(e) => setField('metaDescription', e.target.value)}
              placeholder="Describe tu servicio de internet, velocidad, cobertura y soporte local..."
              className="w-full min-w-0 p-3 text-sm rounded-lg border outline-none resize-none transition-all focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <GlobalInputField
            label="Palabras clave (separadas por coma)"
            placeholder="internet fibra óptica, ISP local, internet simétrico"
            value={form.keywords}
            onChange={(val) => setField('keywords', val)}
            styleOverride={appearance.inputStyle}
          />

          <GlobalInputField
            label="URL canónica"
            type="url"
            placeholder="https://tudominio.com"
            value={form.canonicalUrl}
            onChange={(val) => setField('canonicalUrl', val)}
            styleOverride={appearance.inputStyle}
          />

          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Directiva de indexación (robots)</label>
            <select
              value={form.robots}
              onChange={(e) => setField('robots', e.target.value as SeoConfig['robots'])}
              className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="index, follow">Indexar y seguir enlaces (Recomendado)</option>
              <option value="index, nofollow">Indexar sin seguir enlaces</option>
              <option value="noindex, follow">No indexar, seguir enlaces</option>
              <option value="noindex, nofollow">No indexar ni seguir</option>
            </select>
          </div>

          <GlobalInputField
            label="Color de tema móvil (theme-color)"
            placeholder="#094F98"
            value={form.themeColor}
            onChange={(val) => setField('themeColor', val)}
            styleOverride={appearance.inputStyle}
          />
        </div>
      </div>

      {/* Open Graph & Social */}
      <div
        className="rounded-xl border p-6 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div>
          <h3 className="text-sm font-semibold">Open Graph y Redes Sociales</h3>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Personaliza la tarjeta que se muestra al compartir tu dominio en WhatsApp, Facebook, LinkedIn y X.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
          <div className="lg:col-span-1">
            <BrandAssetCard
              variant="logo-light"
              title="Imagen Open Graph"
              description="Recomendado 1200×630 px (JPG/PNG)"
              value={form.ogImageUrl}
              onChange={(val) => setField('ogImageUrl', val)}
              brandName={company.tradeName || 'FASTLINE'}
            />
          </div>

          <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 content-start">
            <GlobalInputField
              label="Título Open Graph"
              placeholder="Si lo dejas vacío usa el Título SEO"
              value={form.ogTitle}
              onChange={(val) => setField('ogTitle', val)}
              styleOverride={appearance.inputStyle}
            />
            <GlobalInputField
              label="Nombre del sitio (og:site_name)"
              placeholder={company.tradeName || 'FASTLINE'}
              value={form.ogSiteName}
              onChange={(val) => setField('ogSiteName', val)}
              styleOverride={appearance.inputStyle}
            />
            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium">Descripción Open Graph</label>
              <textarea
                rows={2}
                maxLength={320}
                value={form.ogDescription}
                onChange={(e) => setField('ogDescription', e.target.value)}
                placeholder="Si lo dejas vacío usa la Meta descripción"
                className="w-full min-w-0 p-3 text-sm rounded-lg border outline-none resize-none transition-all focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <GlobalInputField
              label="Idioma / región (og:locale)"
              placeholder="es_PE"
              value={form.ogLocale}
              onChange={(val) => setField('ogLocale', val)}
              styleOverride={appearance.inputStyle}
            />
            <GlobalInputField
              label="Usuario de X / Twitter"
              placeholder="@tuempresa"
              value={form.twitterHandle}
              onChange={(val) => setField('twitterHandle', val)}
              styleOverride={appearance.inputStyle}
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Tipo de tarjeta (Twitter/X)</label>
              <select
                value={form.twitterCard}
                onChange={(e) => setField('twitterCard', e.target.value as SeoConfig['twitterCard'])}
                className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="summary_large_image">Imagen grande (summary_large_image)</option>
                <option value="summary">Compacta (summary)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">Tipo Open Graph</label>
              <select
                value={form.ogType}
                onChange={(e) => setField('ogType', e.target.value as SeoConfig['ogType'])}
                className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="website">Sitio web (website)</option>
                <option value="business.business">Empresa (business.business)</option>
                <option value="article">Artículo (article)</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Promo / Installation Banner */}
      <div
        className="rounded-xl border p-6 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Aviso promocional en el frontend</h3>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Muestra una pill de oferta del mes en la portada (ej. "Instalación gratis en zonas nuevas").
            </p>
          </div>
          <Md3Switch
            checked={form.promoEnabled}
            onChange={(checked) => setField('promoEnabled', checked)}
            label="Mostrar aviso"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlobalInputField
            label="Etiqueta corta"
            placeholder="Ej. Oferta del mes"
            value={form.promoBadge}
            onChange={(val) => setField('promoBadge', val)}
            styleOverride={appearance.inputStyle}
          />
          <GlobalInputField
            label="Texto del aviso"
            placeholder="Ej. Instalación gratis en zonas nuevas"
            value={form.promoText}
            onChange={(val) => setField('promoText', val)}
            styleOverride={appearance.inputStyle}
          />
          <GlobalInputField
            label="Texto del enlace (opcional)"
            placeholder="Ej. Ver planes"
            value={form.promoCtaLabel}
            onChange={(val) => setField('promoCtaLabel', val)}
            styleOverride={appearance.inputStyle}
          />
          <GlobalInputField
            label="Enlace destino (opcional)"
            placeholder="#planes"
            value={form.promoCtaHref}
            onChange={(val) => setField('promoCtaHref', val)}
            styleOverride={appearance.inputStyle}
          />
        </div>
      </div>

      {/* Schema.org + Analytics + Indexing */}
      <div
        className="rounded-xl border p-6 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div>
          <h3 className="text-sm font-semibold">Posicionamiento técnico y verificación</h3>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Datos estructurados JSON-LD para Google, Search Console, Analytics (GA4) y reglas de rastreo.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlobalInputField
            label="Código Google Search Console"
            placeholder="google-site-verification token"
            value={form.googleSiteVerification}
            onChange={(val) => setField('googleSiteVerification', val)}
            styleOverride={appearance.inputStyle}
          />
          <GlobalInputField
            label="ID de Google Analytics (GA4)"
            placeholder="G-XXXXXXXXXX"
            value={form.googleAnalyticsId}
            onChange={(val) => setField('googleAnalyticsId', val)}
            styleOverride={appearance.inputStyle}
          />
          <div className="space-y-1.5">
            <label className="block text-xs font-medium">Tipo Schema.org</label>
            <select
              value={form.schemaOrgType}
              onChange={(e) => setField('schemaOrgType', e.target.value as SeoConfig['schemaOrgType'])}
              className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="InternetServiceProvider">InternetServiceProvider (Recomendado)</option>
              <option value="LocalBusiness">LocalBusiness</option>
              <option value="Organization">Organization</option>
            </select>
          </div>
          <GlobalInputField
            label="Área de cobertura (areaServed)"
            placeholder="Ej. Lima, Trujillo, Arequipa"
            value={form.schemaOrgAreaServed}
            onChange={(val) => setField('schemaOrgAreaServed', val)}
            styleOverride={appearance.inputStyle}
          />
          <GlobalInputField
            label="Rango de precios (priceRange)"
            placeholder="$$"
            value={form.schemaOrgPriceRange}
            onChange={(val) => setField('schemaOrgPriceRange', val)}
            styleOverride={appearance.inputStyle}
          />
          <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
            <div>
              <p className="text-xs font-medium">Sitemap XML automático</p>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Disponible en /admin/api/v1/public/sitemap.xml
              </p>
            </div>
            <Md3Switch
              checked={form.sitemapEnabled}
              onChange={(checked) => setField('sitemapEnabled', checked)}
              label="Habilitar sitemap XML automático"
            />
          </div>

          <div className="md:col-span-2 space-y-1.5">
            <label className="block text-xs font-medium">robots.txt personalizado (opcional)</label>
            <textarea
              rows={3}
              value={form.robotsTxt}
              onChange={(e) => setField('robotsTxt', e.target.value)}
              placeholder={'User-agent: *\nAllow: /\nDisallow: /admin/'}
              className="w-full min-w-0 p-3 text-xs font-mono rounded-lg border outline-none resize-y focus:border-[var(--brand-accent)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>
      </div>
    </form>
  );
}
