import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PublicAppearance, PublicCatalog, PublicCompany, PublicSeo } from '../lib/types.js';

function setMetaTag(attr: 'name' | 'property', key: string, content: string | undefined) {
  if (!content) return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setLinkTag(rel: string, href: string | undefined) {
  if (!href) return;
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.appendChild(el);
  }
  el.href = href;
}

function applySeoHead(company: PublicCompany, seo: PublicSeo | null) {
  const title = seo?.metaTitle?.trim() || `${company.tradeName} — Fibra Óptica & Conectividad`;
  const description =
    seo?.metaDescription?.trim() ||
    'Internet de fibra óptica simétrica de alta velocidad, planes transparentes, soporte técnico local y portal de autoatención.';
  const ogTitle = seo?.ogTitle?.trim() || title;
  const ogDescription = seo?.ogDescription?.trim() || description;
  const canonical = seo?.canonicalUrl?.trim() || window.location.origin + window.location.pathname;
  const ogImage = seo?.ogImageUrl?.trim() || `${window.location.origin}/images/hero-family.jpg`;

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'keywords', seo?.keywords?.trim());
  setMetaTag('name', 'robots', seo?.robots || 'index, follow');
  setMetaTag('name', 'theme-color', seo?.themeColor?.trim());
  setMetaTag('name', 'google-site-verification', seo?.googleSiteVerification?.trim());
  setLinkTag('canonical', canonical);

  // Open Graph
  setMetaTag('property', 'og:type', seo?.ogType || 'website');
  setMetaTag('property', 'og:title', ogTitle);
  setMetaTag('property', 'og:description', ogDescription);
  setMetaTag('property', 'og:image', ogImage);
  setMetaTag('property', 'og:url', canonical);
  setMetaTag('property', 'og:site_name', seo?.ogSiteName?.trim() || company.tradeName);
  setMetaTag('property', 'og:locale', seo?.ogLocale?.trim() || 'es_PE');

  // Twitter Card
  setMetaTag('name', 'twitter:card', seo?.twitterCard || 'summary_large_image');
  setMetaTag('name', 'twitter:title', ogTitle);
  setMetaTag('name', 'twitter:description', ogDescription);
  setMetaTag('name', 'twitter:image', ogImage);
  if (seo?.twitterHandle?.trim()) {
    setMetaTag('name', 'twitter:site', seo.twitterHandle.trim());
  }

  // JSON-LD Structured Data (Schema.org)
  const ldId = 'fastline-schema-jsonld';
  let script = document.getElementById(ldId) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = ldId;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': seo?.schemaOrgType || 'InternetServiceProvider',
    name: company.legalName || company.tradeName,
    alternateName: company.tradeName,
    description,
    url: canonical,
    image: ogImage,
    ...(company.phone ? { telephone: company.phone } : {}),
    ...(company.supportEmail ? { email: company.supportEmail } : {}),
    ...(company.address ? { address: { '@type': 'PostalAddress', streetAddress: company.address } } : {}),
    ...(seo?.schemaOrgAreaServed?.trim() ? { areaServed: seo.schemaOrgAreaServed.trim() } : {}),
    ...(seo?.schemaOrgPriceRange?.trim() ? { priceRange: seo.schemaOrgPriceRange.trim() } : {}),
  };
  script.textContent = JSON.stringify(jsonLd);

  // Optional Google Analytics 4 (gtag.js)
  const gaId = seo?.googleAnalyticsId?.trim();
  if (gaId && /^G-[A-Z0-9]+$/i.test(gaId) && !document.getElementById('fastline-ga4')) {
    const gaScript = document.createElement('script');
    gaScript.id = 'fastline-ga4';
    gaScript.async = true;
    gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(gaScript);

    const inline = document.createElement('script');
    inline.textContent = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`;
    document.head.appendChild(inline);
  }
}

const DEFAULT_COMPANY: PublicCompany = {
  legalName: 'FASTLINE',
  tradeName: 'FASTLINE',
  logoLightUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
  supportEmail: null,
  phone: null,
  website: null,
  address: null,
  currency: 'PEN',
  locale: 'es',
};

const DEFAULT_CATALOG: PublicCatalog = {
  tenant: null,
  services: [],
  zones: [],
  stats: { activePlans: 0, coverageZones: 0 },
};

const GOOGLE_FONT_MAP: Record<string, string> = {
  Inter: 'Inter:wght@400;500;600;700',
  'Space Grotesk': 'Space+Grotesk:wght@400;500;600;700',
  'Plus Jakarta Sans': 'Plus+Jakarta+Sans:wght@400;500;600;700',
  'DM Sans': 'DM+Sans:wght@400;500;600;700',
  Manrope: 'Manrope:wght@400;500;600;700',
  Outfit: 'Outfit:wght@400;500;600;700',
  'IBM Plex Sans': 'IBM+Plex+Sans:wght@400;500;600;700',
};

interface BrandingContextValue {
  company: PublicCompany;
  appearance: PublicAppearance;
  seo: PublicSeo | null;
  catalog: PublicCatalog;
  loading: boolean;
  isDark: boolean;
  allowThemeToggle: boolean;
  tenantSlug: string | null;
  accentOverride: string | null;
  setAccentOverride: (hex: string | null) => void;
  toggleTheme: (origin?: { x: number; y: number }) => void;
}

const BrandingContext = createContext<BrandingContextValue | null>(null);

function resolveInitialDark(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const mode = localStorage.getItem('fastline_theme_mode') || 'dark';
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

function loadGoogleFont(fontFamily: string | undefined) {
  if (!fontFamily || fontFamily === 'Geist' || fontFamily === 'System UI') return;
  const spec = GOOGLE_FONT_MAP[fontFamily];
  if (!spec) return;
  const id = `fastline-font-${fontFamily.toLowerCase().replace(/\s+/g, '-')}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
  document.head.appendChild(link);
}

function getReadableForeground(hex: string | undefined): string {
  if (!hex || !/^#?[0-9a-fA-F]{6}$/.test(hex.trim())) return '#ffffff';
  const clean = hex.trim().replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.42 ? '#09090b' : '#ffffff';
}

function applyAppearanceTokens(
  appearance: PublicAppearance,
  isDark: boolean,
  accentOverride: string | null,
) {
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);

  const set = (name: string, val: string | undefined) => {
    if (val) root.style.setProperty(name, val);
  };

  if (isDark) {
    set('--bg-canvas', appearance.darkBackgroundColor);
    set('--bg-surface', appearance.darkSurfaceColor);
    set('--brand-primary', appearance.darkPrimaryColor);
    set('--brand-primary-foreground', appearance.darkPrimaryForeground);
    set('--brand-secondary', appearance.darkSecondaryColor);
    set('--brand-accent', accentOverride || appearance.darkAccentColor);
    set('--brand-danger', appearance.darkDangerColor);
  } else {
    set('--bg-canvas', appearance.lightBackgroundColor);
    set('--bg-surface', appearance.lightSurfaceColor);
    set('--brand-primary', appearance.lightPrimaryColor);
    set('--brand-primary-foreground', appearance.lightPrimaryForeground);
    set('--brand-secondary', appearance.lightSecondaryColor);
    set('--brand-accent', accentOverride || appearance.lightAccentColor);
    set('--brand-danger', appearance.lightDangerColor);
  }

  const activeAccent =
    accentOverride || (isDark ? appearance.darkAccentColor : appearance.lightAccentColor);

  if (activeAccent) {
    root.style.setProperty('--brand-accent', activeAccent);
    root.style.setProperty('--brand-accent-foreground', getReadableForeground(activeAccent));
  } else {
    root.style.setProperty('--brand-accent-foreground', isDark ? '#09090b' : '#ffffff');
  }

  if (appearance.borderRadius) {
    root.style.setProperty('--radius-base', appearance.borderRadius);
  }

  root.dataset.inputStyle = appearance.inputStyle || 'OUTLINED_CLEAN';

  if (appearance.fontFamily) {
    const stack =
      appearance.fontFamily === 'System UI'
        ? "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        : `'${appearance.fontFamily}', 'Geist', 'Inter', system-ui, sans-serif`;
    root.style.setProperty('--font-sans', stack);
    loadGoogleFont(appearance.fontFamily);
  }
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [company, setCompany] = useState<PublicCompany>(DEFAULT_COMPANY);
  const [appearance, setAppearance] = useState<PublicAppearance>({});
  const [seo, setSeo] = useState<PublicSeo | null>(null);
  const [catalog, setCatalog] = useState<PublicCatalog>(DEFAULT_CATALOG);
  const [loading, setLoading] = useState(true);
  const [isDark, setIsDark] = useState<boolean>(resolveInitialDark);
  const [accentOverride, setAccentOverride] = useState<string | null>(null);

  const tenantSlug = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('tenant');
    return raw && raw.trim() ? raw.trim() : null;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const qs = tenantSlug ? `?tenant=${encodeURIComponent(tenantSlug)}` : '';

    Promise.all([
      fetch(`/admin/api/v1/public/bootstrap-config${qs}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`/admin/api/v1/public/catalog${qs}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([bootRes, catRes]) => {
        if (bootRes?.ok && bootRes.data) {
          const nextCompany: PublicCompany = bootRes.data.company
            ? { ...DEFAULT_COMPANY, ...bootRes.data.company }
            : DEFAULT_COMPANY;
          const nextSeo: PublicSeo | null =
            bootRes.data.seo && typeof bootRes.data.seo === 'object'
              ? (bootRes.data.seo as PublicSeo)
              : null;

          if (bootRes.data.company) {
            setCompany(nextCompany);
            if (nextCompany.faviconUrl) {
              setLinkTag('icon', nextCompany.faviconUrl);
              setLinkTag('apple-touch-icon', nextCompany.faviconUrl);
            }
          }
          setSeo(nextSeo);
          applySeoHead(nextCompany, nextSeo);
          if (bootRes.data.appearance) {
            const app: PublicAppearance = bootRes.data.appearance;
            setAppearance(app);
            const saved = localStorage.getItem('fastline_theme_mode');
            if (!saved && app.defaultThemeMode) {
              setIsDark(
                app.defaultThemeMode === 'DARK' ||
                  (app.defaultThemeMode === 'SYSTEM' &&
                    window.matchMedia('(prefers-color-scheme: dark)').matches),
              );
            }
          }
        }
        if (catRes?.ok && catRes.data) {
          setCatalog(catRes.data);
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [tenantSlug]);

  useEffect(() => {
    applyAppearanceTokens(appearance, isDark, accentOverride);
  }, [appearance, isDark, accentOverride]);

  const toggleTheme = useCallback((origin?: { x: number; y: number }) => {
    const applyNext = () => {
      setIsDark((prev) => {
        const next = !prev;
        try {
          localStorage.setItem('fastline_theme_mode', next ? 'dark' : 'light');
        } catch {
          // ignore storage errors
        }
        return next;
      });
    };

    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!docWithVT.startViewTransition || !origin || prefersReduced) {
      applyNext();
      return;
    }

    const endRadius = Math.hypot(
      Math.max(origin.x, window.innerWidth - origin.x),
      Math.max(origin.y, window.innerHeight - origin.y),
    );

    const transition = docWithVT.startViewTransition(() => {
      applyNext();
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${origin.x}px ${origin.y}px)`,
              `circle(${endRadius}px at ${origin.x}px ${origin.y}px)`,
            ],
          },
          {
            duration: 500,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => {});
  }, []);

  const allowThemeToggle = appearance.allowUserThemeToggle !== false;

  const brandingContextValue = useMemo(
    () => ({
      company,
      appearance,
      seo,
      catalog,
      loading,
      isDark,
      allowThemeToggle,
      tenantSlug,
      accentOverride,
      setAccentOverride,
      toggleTheme,
    }),
    [
      company,
      appearance,
      seo,
      catalog,
      loading,
      isDark,
      allowThemeToggle,
      tenantSlug,
      accentOverride,
      toggleTheme,
    ],
  );

  return (
    <BrandingContext.Provider value={brandingContextValue}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) {
    throw new Error('useBranding must be used inside BrandingProvider');
  }
  return ctx;
}
