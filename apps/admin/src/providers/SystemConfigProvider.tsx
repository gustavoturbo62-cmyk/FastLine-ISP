import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_BOOTSTRAP_CONFIG,
  getAccessibleForeground,
  type BootstrapConfig,
  type CompanyBranding,
  type SystemAppearanceConfig,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';

const CACHE_KEY = 'saas_theme_cache_v1';
const MODE_KEY = 'fastline_theme_mode';

interface SystemConfigContextValue {
  config: BootstrapConfig;
  appearance: SystemAppearanceConfig;
  company: CompanyBranding;
  isDark: boolean;
  apiOnline: boolean | null;
  toggleTheme: () => void;
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  updateAppearanceLocal: (patch: Partial<SystemAppearanceConfig>) => void;
  updateCompanyLocal: (patch: Partial<CompanyBranding>) => void;
  refreshBootstrap: () => Promise<void>;
}

const SystemConfigContext = createContext<SystemConfigContextValue | null>(null);

function resolveIsDark(mode: string): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const GOOGLE_FONT_URLS: Record<string, string> = {
  Geist: 'Geist:wght@400;500;600;700',
  Inter: 'Inter:wght@400;500;600;700',
  'Space Grotesk': 'Space+Grotesk:wght@400;500;600;700',
  'Plus Jakarta Sans': 'Plus+Jakarta+Sans:wght@400;500;600;700',
  'DM Sans': 'DM+Sans:wght@400;500;600;700',
  Manrope: 'Manrope:wght@400;500;600;700',
  Outfit: 'Outfit:wght@400;500;600;700',
  'IBM Plex Sans': 'IBM+Plex+Sans:wght@400;500;600;700',
};

function ensureGoogleFontLoaded(fontFamily: string) {
  if (typeof document === 'undefined') return;
  const spec = GOOGLE_FONT_URLS[fontFamily];
  if (!spec) return;
  const id = `fl-font-${fontFamily.toLowerCase().replace(/\s+/g, '-')}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
  document.head.appendChild(link);
}

function applyAppearanceToDom(a: SystemAppearanceConfig, isDark: boolean) {
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);

  const primary = isDark ? a.darkPrimaryColor : a.lightPrimaryColor;
  const fg = getAccessibleForeground(primary);
  const accent = isDark ? a.darkAccentColor : a.lightAccentColor;
  const accentFg = getAccessibleForeground(accent);

  root.style.setProperty('--bg-canvas', isDark ? a.darkBackgroundColor : a.lightBackgroundColor);
  root.style.setProperty('--bg-surface', isDark ? a.darkSurfaceColor : a.lightSurfaceColor);
  root.style.setProperty('--brand-primary', primary);
  root.style.setProperty('--brand-primary-foreground', fg);
  root.style.setProperty('--brand-secondary', isDark ? a.darkSecondaryColor : a.lightSecondaryColor);
  root.style.setProperty('--brand-accent', accent);
  root.style.setProperty('--brand-accent-foreground', accentFg);
  root.style.setProperty('--brand-danger', isDark ? a.darkDangerColor : a.lightDangerColor);
  root.style.setProperty('--radius-base', a.borderRadius || '0.5rem');

  // Expose active customization presets globally on <html> so CSS can style every native control
  root.dataset.inputStyle = a.inputStyle || 'OUTLINED_CLEAN';
  root.dataset.tableStyle = a.tableStyle || 'MINIMAL_CLEAN';
  root.dataset.toastStyle = a.toastStyle || 'MINIMAL';
  root.dataset.modalStyle = a.modalStyle || 'CLEAN';
  root.dataset.contentModalStyle = a.contentModalStyle || 'CENTERED_CLEAN';
  root.dataset.offCanvasStyle = a.offCanvasStyle || 'SLIDE_CLEAN';
  try {
    root.dataset.checkboxStyle =
      localStorage.getItem('fastline.checkbox_style') || 'ROUNDED_CLASSIC';
  } catch {
    root.dataset.checkboxStyle = 'ROUNDED_CLASSIC';
  }
  try {
    root.dataset.badgeStyle =
      localStorage.getItem('fastline.badge_style') || 'SOFT_PILL';
  } catch {
    root.dataset.badgeStyle = 'SOFT_PILL';
  }

  const scaleMap: Record<string, string> = {
    compact: '87.5%',
    normal: '93.75%',
    comfortable: '100%',
  };
  root.style.setProperty('font-size', scaleMap[a.fontScale] ?? '93.75%');

  if (a.fontFamily && a.fontFamily !== 'System UI') {
    ensureGoogleFontLoaded(a.fontFamily);
    const fontStack = `'${a.fontFamily}', 'Geist', 'Inter', system-ui, -apple-system, sans-serif`;
    root.style.setProperty('--font-sans', fontStack);
    document.body.style.fontFamily = fontStack;
  } else {
    const sysStack = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    root.style.setProperty('--font-sans', sysStack);
    document.body.style.fontFamily = sysStack;
  }
}

export function SystemConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<BootstrapConfig>(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BootstrapConfig>;
        return {
          ...DEFAULT_BOOTSTRAP_CONFIG,
          ...parsed,
          company: {
            ...DEFAULT_BOOTSTRAP_CONFIG.company,
            ...(parsed?.company ?? {}),
          },
          appearance: {
            ...DEFAULT_BOOTSTRAP_CONFIG.appearance,
            ...(parsed?.appearance ?? {}),
          },
        };
      }
    } catch {
      // ignore invalid cache
    }
    return DEFAULT_BOOTSTRAP_CONFIG;
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const mode = localStorage.getItem(MODE_KEY) || 'dark';
      return resolveIsDark(mode);
    } catch {
      return true;
    }
  });

  const [apiOnline, setApiOnline] = useState<boolean | null>(null);

  const refreshBootstrap = useCallback(async () => {
    const res = await apiFetch<Partial<BootstrapConfig>>('/admin/api/v1/public/bootstrap-config');
    if (res.ok && res.data) {
      const merged: BootstrapConfig = {
        ...DEFAULT_BOOTSTRAP_CONFIG,
        ...res.data,
        company: {
          ...DEFAULT_BOOTSTRAP_CONFIG.company,
          ...(res.data.company ?? {}),
        },
        appearance: {
          ...DEFAULT_BOOTSTRAP_CONFIG.appearance,
          ...(res.data.appearance ?? {}),
        },
      };
      setConfig(merged);
      setApiOnline(true);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(merged));
      } catch {
        // ignore quota errors
      }
      if (merged.company.tradeName) {
        document.title = `${merged.company.tradeName} — Admin`;
      }
    } else {
      setApiOnline(false);
    }
  }, []);

  useEffect(() => {
    void refreshBootstrap();
  }, [refreshBootstrap]);

  useEffect(() => {
    applyAppearanceToDom(
      config.appearance ?? DEFAULT_BOOTSTRAP_CONFIG.appearance,
      isDark,
    );
  }, [config.appearance, isDark]);

  // Sync Favicon, Apple Touch Icon & PWA Manifest using the same faviconUrl
  useEffect(() => {
    const favicon = config.company.faviconUrl;
    const tradeName = config.company.tradeName || 'FASTLINE';
    const bgColor = isDark ? config.appearance.darkBackgroundColor : config.appearance.lightBackgroundColor;
    const themeColor = isDark ? config.appearance.darkPrimaryColor : config.appearance.lightPrimaryColor;

    if (favicon) {
      let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!iconLink) {
        iconLink = document.createElement('link');
        iconLink.rel = 'icon';
        document.head.appendChild(iconLink);
      }
      iconLink.href = favicon;
      if (favicon.startsWith('data:image/svg')) iconLink.type = 'image/svg+xml';
      else if (favicon.startsWith('data:image/png')) iconLink.type = 'image/png';
      else if (favicon.startsWith('data:image/webp')) iconLink.type = 'image/webp';
      else iconLink.removeAttribute('type');

      let appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
      if (!appleLink) {
        appleLink = document.createElement('link');
        appleLink.rel = 'apple-touch-icon';
        document.head.appendChild(appleLink);
      }
      appleLink.href = favicon;
    }

    const iconMime =
      favicon?.startsWith('data:image/svg')
        ? 'image/svg+xml'
        : favicon?.startsWith('data:image/webp')
          ? 'image/webp'
          : favicon?.startsWith('data:image/jpeg')
            ? 'image/jpeg'
            : 'image/png';

    const manifestPayload = {
      name: `${tradeName} Admin`,
      short_name: tradeName.slice(0, 12),
      start_url: `${window.location.origin}/admin/`,
      scope: `${window.location.origin}/admin/`,
      display: 'standalone',
      background_color: bgColor,
      theme_color: themeColor,
      icons: favicon
        ? [
            { src: favicon, sizes: '192x192', type: iconMime, purpose: 'any' },
            { src: favicon, sizes: '512x512', type: iconMime, purpose: 'any maskable' },
          ]
        : [],
    };

    const blob = new Blob([JSON.stringify(manifestPayload)], { type: 'application/manifest+json' });
    const manifestUrl = URL.createObjectURL(blob);

    let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!manifestLink) {
      manifestLink = document.createElement('link');
      manifestLink.rel = 'manifest';
      document.head.appendChild(manifestLink);
    }
    manifestLink.href = manifestUrl;

    return () => {
      URL.revokeObjectURL(manifestUrl);
    };
  }, [
    config.company.faviconUrl,
    config.company.tradeName,
    isDark,
    config.appearance.darkBackgroundColor,
    config.appearance.lightBackgroundColor,
    config.appearance.darkPrimaryColor,
    config.appearance.lightPrimaryColor,
  ]);

  const setThemeMode = useCallback((mode: 'light' | 'dark' | 'system') => {
    localStorage.setItem(MODE_KEY, mode);
    setIsDark(resolveIsDark(mode));
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      localStorage.setItem(MODE_KEY, next ? 'dark' : 'light');
      return next;
    });
  }, []);

  const updateAppearanceLocal = useCallback((patch: Partial<SystemAppearanceConfig>) => {
    setConfig((prev) => ({
      ...prev,
      appearance: { ...prev.appearance, ...patch },
    }));
  }, []);

  const updateCompanyLocal = useCallback((patch: Partial<CompanyBranding>) => {
    setConfig((prev) => ({
      ...prev,
      company: { ...prev.company, ...patch },
    }));
  }, []);

  const contextValue = useMemo(
    () => ({
      config,
      appearance: config.appearance,
      company: config.company,
      isDark,
      apiOnline,
      toggleTheme,
      setThemeMode,
      updateAppearanceLocal,
      updateCompanyLocal,
      refreshBootstrap,
    }),
    [
      config,
      isDark,
      apiOnline,
      toggleTheme,
      setThemeMode,
      updateAppearanceLocal,
      updateCompanyLocal,
      refreshBootstrap,
    ],
  );

  return (
    <SystemConfigContext.Provider value={contextValue}>
      {children}
    </SystemConfigContext.Provider>
  );
}

export function useSystemConfig() {
  const ctx = useContext(SystemConfigContext);
  if (!ctx) throw new Error('useSystemConfig must be used within SystemConfigProvider');
  return ctx;
}
