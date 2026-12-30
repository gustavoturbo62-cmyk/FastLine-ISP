import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Menu, Moon, Sun, X } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';

const NAV_LINKS = [
  { href: '#inicio', label: 'Inicio' },
  { href: '#planes', label: 'Planes' },
  { href: '#beneficios', label: 'Beneficios' },
  { href: '#cobertura', label: 'Cobertura' },
  { href: '#autoatencion', label: 'Soporte' },
  { href: '#faq', label: 'FAQ' },
];

export function BrandLogo({
  className = 'h-7',
  forceLight = false,
}: {
  className?: string;
  forceLight?: boolean;
}) {
  const { company, isDark } = useBranding();
  const useDarkVariant = forceLight || isDark;
  const logoUrl = useDarkVariant
    ? company.logoDarkUrl || company.logoLightUrl
    : company.logoLightUrl || company.logoDarkUrl;

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={company.tradeName}
        className={`${className} w-auto max-w-[170px] object-contain`}
      />
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 font-display font-black text-sm border-2 border-white/80"
        style={{
          backgroundColor: forceLight ? 'var(--brand-accent)' : 'var(--brand-primary)',
          color: forceLight
            ? 'var(--brand-accent-foreground, #ffffff)'
            : 'var(--brand-primary-foreground, #ffffff)',
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2L22 20H15.5L12 13L8.5 20H2L12 2Z" fill="currentColor" />
        </svg>
      </span>
      <span
        className={`font-display font-black text-lg sm:text-xl tracking-tight leading-none truncate max-w-[160px] uppercase ${
          forceLight ? 'text-white' : ''
        }`}
      >
        {company.tradeName}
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
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
      <header
        className="fixed top-0 left-0 right-0 z-40 transition-all duration-300"
        style={
          scrolled
            ? {
                backgroundColor: 'color-mix(in srgb, var(--isp-deep) 88%, transparent)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                borderBottom: '1px solid rgba(255, 255, 255, 0.10)',
                boxShadow: '0 8px 28px rgba(0, 0, 0, 0.25)',
              }
            : { backgroundColor: 'transparent' }
        }
      >
        <div className="max-w-7xl mx-auto h-16 sm:h-20 px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-4">
          <a
            href="#inicio"
            className="inline-flex items-center min-w-0 shrink-0 focus:outline-none focus-visible:ring-2 rounded-lg"
            style={{ ['--tw-ring-color' as string]: 'var(--brand-accent)' }}
            aria-label="Ir al inicio"
          >
            <BrandLogo className="h-7 sm:h-8" forceLight />
          </a>

          <nav
            className="hidden lg:flex items-center gap-6"
            aria-label="Navegación principal"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-xs font-bold uppercase tracking-wider text-white/90 hover:text-white transition-colors relative py-1"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {allowThemeToggle && (
              <button
                type="button"
                onClick={handleThemeClick}
                className="h-9 w-9 aspect-square inline-flex items-center justify-center rounded-full border border-white/25 bg-black/20 hover:bg-black/35 text-white transition-all active:scale-95 cursor-pointer"
                aria-label={isDark ? 'Activar modo claro' : 'Activar modo oscuro'}
                title={isDark ? 'Modo claro' : 'Modo oscuro'}
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenConsulta?.()}
              className="hidden sm:inline-flex items-center gap-2 h-9 px-5 rounded-full text-xs font-bold text-white border border-white/25 transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--isp-deep) 78%, rgba(0, 0, 0, 0.25))',
                backdropFilter: 'blur(10px)',
              }}
            >
              Central del cliente
              <ExternalLink className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={openDrawer}
              className="lg:hidden h-9 w-9 aspect-square inline-flex items-center justify-center rounded-full border border-white/25 bg-black/20 text-white transition-colors hover:bg-black/35 cursor-pointer"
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
                className="min-h-[44px] px-4 rounded-2xl flex items-center text-base font-semibold hover:bg-[var(--bg-subtle)] transition-colors"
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
              className="w-full min-h-[44px] px-5 rounded-full inline-flex items-center justify-center text-sm font-semibold border transition-colors hover:bg-[var(--bg-subtle)]"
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
              className="w-full min-h-[44px] px-5 rounded-full inline-flex items-center justify-center gap-1.5 text-sm uppercase tracking-wide isp-cta-btn cursor-pointer"
            >
              Central del cliente
              <ExternalLink className="w-4 h-4" />
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
