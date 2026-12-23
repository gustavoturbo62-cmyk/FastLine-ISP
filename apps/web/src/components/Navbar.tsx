import { useRef, useState } from 'react';
import { Menu, Moon, Search, Sun, X } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';

const NAV_LINKS = [
  { href: '#red', label: 'Red' },
  { href: '#planes', label: 'Planes' },
  { href: '#cobertura', label: 'Cobertura' },
  { href: '#autoatencion', label: 'Mi servicio' },
  { href: '#faq', label: 'FAQ' },
];

export function BrandLogo({ className = 'h-7' }: { className?: string }) {
  const { company, isDark } = useBranding();
  const logoUrl = isDark
    ? company.logoDarkUrl || company.logoLightUrl
    : company.logoLightUrl || company.logoDarkUrl;

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={company.tradeName}
        className={`${className} w-auto max-w-[160px] object-contain`}
      />
    );
  }

  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
        style={{
          backgroundColor: 'var(--brand-primary)',
          color: 'var(--brand-primary-foreground)',
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2L22 20H15.5L12 13L8.5 20H2L12 2Z" fill="currentColor" />
        </svg>
      </span>
      <span className="font-display-serif italic text-xl tracking-tight leading-none truncate max-w-[160px]">
        {company.tradeName.toLowerCase()}
      </span>
    </span>
  );
}

interface NavbarProps {
  onOpenConsulta?: () => void;
}

export function Navbar({ onOpenConsulta }: NavbarProps) {
  const { isDark, allowThemeToggle, toggleTheme } = useBranding();
  const drawerRef = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const openDrawer = () => {
    const dlg = drawerRef.current;
    if (dlg && !dlg.open) {
      dlg.showModal();
      setMenuOpen(true);
    }
  };

  const closeDrawer = () => {
    const dlg = drawerRef.current;
    if (dlg && dlg.open) dlg.close();
    setMenuOpen(false);
  };

  const handleThemeClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    toggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 px-4 sm:px-6 lg:px-10 pt-3 sm:pt-4 pointer-events-none">
        <div
          className="max-w-7xl mx-auto h-14 px-3 sm:px-4 rounded-full border glass-panel flex items-center justify-between gap-3 pointer-events-auto"
          style={{ boxShadow: 'var(--md3-elevation-1)' }}
        >
          <a
            href="#inicio"
            className="inline-flex items-center pl-1 min-w-0 shrink-0 focus:outline-none focus-visible:ring-2 rounded-full"
            style={{ ['--tw-ring-color' as string]: 'var(--brand-accent)' }}
            aria-label="Ir al inicio"
          >
            <BrandLogo className="h-6" />
          </a>

          {/* Awesmos-inspired centered floating pill navigation */}
          <nav
            className="hidden lg:flex items-center gap-0.5 p-1 rounded-full border"
            style={{
              borderColor: 'color-mix(in srgb, var(--border-subtle) 80%, transparent)',
              backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 65%, transparent)',
            }}
            aria-label="Navegación principal"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-muted)' }}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {allowThemeToggle && (
              <button
                type="button"
                onClick={handleThemeClick}
                className="h-9 w-9 aspect-square inline-flex items-center justify-center rounded-full border transition-all hover:bg-[var(--bg-subtle)] active:scale-95 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                aria-label={isDark ? 'Activar modo claro' : 'Activar modo oscuro'}
                title={isDark ? 'Modo claro' : 'Modo oscuro'}
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenConsulta?.()}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-medium pill-cta transition-all cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              Mi Servicio
            </button>

            <button
              type="button"
              onClick={openDrawer}
              className="lg:hidden h-9 w-9 aspect-square inline-flex items-center justify-center rounded-full border transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              aria-label="Abrir menú"
              aria-expanded={menuOpen}
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <dialog
        ref={drawerRef}
        className="mobile-drawer"
        aria-label="Menú de navegación"
        onClose={() => setMenuOpen(false)}
        onClick={(e) => {
          if (e.target === drawerRef.current) closeDrawer();
        }}
      >
        <div className="flex flex-col h-full p-5">
          <div
            className="flex items-center justify-between pb-4 border-b"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <BrandLogo className="h-6" />
            <button
              type="button"
              onClick={closeDrawer}
              className="h-10 w-10 aspect-square inline-flex items-center justify-center rounded-full border hover:bg-[var(--bg-subtle)] cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Cerrar menú"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex flex-col gap-1 py-5 flex-1" aria-label="Menú móvil">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={closeDrawer}
                className="min-h-[44px] px-4 rounded-2xl flex items-center text-base font-medium hover:bg-[var(--bg-subtle)] transition-colors"
                style={{ color: 'var(--text-primary)' }}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="pt-4 border-t space-y-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <a
              href="#planes"
              onClick={closeDrawer}
              className="w-full min-h-[44px] px-5 rounded-full inline-flex items-center justify-center text-sm font-medium border transition-colors hover:bg-[var(--bg-subtle)]"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              Ver planes disponibles
            </a>
            <button
              type="button"
              onClick={() => {
                closeDrawer();
                onOpenConsulta?.();
              }}
              className="w-full min-h-[44px] px-5 rounded-full inline-flex items-center justify-center gap-1.5 text-sm font-medium pill-cta transition-all cursor-pointer"
            >
              <Search className="w-4 h-4" />
              Mi Servicio
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
