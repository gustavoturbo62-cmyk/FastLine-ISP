import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PublicAppearance, PublicCatalog, PublicCompany } from '../lib/types.js';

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

  if (accentOverride) {
    root.style.setProperty('--brand-accent', accentOverride);
  }

  if (appearance.borderRadius) {
    root.style.setProperty('--radius-base', appearance.borderRadius);
  }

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
          if (bootRes.data.company) {
            const c: PublicCompany = { ...DEFAULT_COMPANY, ...bootRes.data.company };
            setCompany(c);
            document.title = `${c.tradeName} — Fibra Óptica & Conectividad`;
            if (c.faviconUrl) {
              let icon = document.querySelector<HTMLLinkElement>("link[rel='icon']");
              if (!icon) {
                icon = document.createElement('link');
                icon.rel = 'icon';
                document.head.appendChild(icon);
              }
              icon.href = c.faviconUrl;
            }
          }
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

  const toggleTheme = (origin?: { x: number; y: number }) => {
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
  };

  const allowThemeToggle = appearance.allowUserThemeToggle !== false;

  return (
    <BrandingContext.Provider
      value={{
        company,
        appearance,
        catalog,
        loading,
        isDark,
        allowThemeToggle,
        tenantSlug,
        accentOverride,
        setAccentOverride,
        toggleTheme,
      }}
    >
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
