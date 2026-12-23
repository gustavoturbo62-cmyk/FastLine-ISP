import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UsersRound,
  Package,
  ClipboardCheck,
  Map as MapIcon,
  MessageSquare,
  Bot,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { apiFetch } from '../lib/api.js';
import type { SystemAppearanceConfig } from '@fastline/shared';
import { CommandPalette } from './CommandPalette.js';
import { TenantSwitcher } from './TenantSwitcher.js';

const NAV_ITEMS = [
  { to: '/', label: 'Resumen', icon: LayoutDashboard, end: true },
  { to: '/messages', label: 'Mensajes', icon: MessageSquare },
  { to: '/customers', label: 'Clientes', icon: Users },
  { to: '/services', label: 'Servicios', icon: Package },
  { to: '/installations', label: 'Actas de instalación', icon: ClipboardCheck },
  { to: '/maps', label: 'Mapas FTTH', icon: MapIcon },
  { to: '/automation', label: 'Automatización', icon: Bot },
  { to: '/rrhh', label: 'RRHH y Asistencias', icon: UsersRound },
  { to: '/settings', label: 'Configuración', icon: Settings },
];

function getUserInitials(name?: string | null): string {
  if (!name) return 'US';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'US';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { company, isDark, toggleTheme, setThemeMode, updateCompanyLocal, updateAppearanceLocal } =
    useSystemConfig();
  const navigate = useNavigate();
  const activeTenantId = user?.activeTenant?.id ?? null;

  // Keep branding (logos, favicon/PWA) & appearance in sync when switching tenants
  useEffect(() => {
    if (!activeTenantId) return;
    let cancelled = false;
    void Promise.all([
      apiFetch<{
        legalName?: string;
        tradeName?: string;
        supportEmail?: string | null;
        logoLightUrl?: string | null;
        logoDarkUrl?: string | null;
        faviconUrl?: string | null;
        locale?: string;
      }>('/admin/api/v1/settings/company'),
      apiFetch<Partial<SystemAppearanceConfig>>('/admin/api/v1/settings/appearance'),
    ]).then(([cRes, aRes]) => {
      if (cancelled) return;
      if (cRes.ok && cRes.data) {
        updateCompanyLocal({
          legalName: cRes.data.legalName ?? user?.activeTenant?.name ?? 'FASTLINE',
          tradeName: cRes.data.tradeName ?? user?.activeTenant?.name ?? 'FASTLINE',
          supportEmail: cRes.data.supportEmail ?? null,
          logoLightUrl: cRes.data.logoLightUrl ?? null,
          logoDarkUrl: cRes.data.logoDarkUrl ?? null,
          faviconUrl: cRes.data.faviconUrl ?? null,
          locale: cRes.data.locale ?? 'es',
        });
      }
      if (aRes.ok && aRes.data) {
        updateAppearanceLocal(aRes.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTenantId, updateCompanyLocal, updateAppearanceLocal]);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div
      className="min-h-screen flex md3-responsive"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Desktop Floating Rounded Sidebar */}
      <aside
        className={`hidden md:flex md:sticky md:top-3 md:h-[calc(100vh-1.5rem)] md:my-3 md:ml-3 flex-col rounded-3xl border shadow-sm transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        {/* Tenant switcher + collapse toggle */}
        <div
          className={`border-b flex items-center gap-1.5 ${
            collapsed ? 'p-2.5 flex-col' : 'p-3'
          }`}
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className={collapsed ? 'w-full' : 'flex-1 min-w-0'}>
            <TenantSwitcher collapsed={collapsed} />
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-full border opacity-70 hover:opacity-100 cursor-pointer transition-all shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3.5 py-2.5 rounded-full text-sm transition-all duration-150 ${
                  collapsed ? 'justify-center px-0' : ''
                } ${isActive ? 'font-semibold' : 'opacity-75 hover:opacity-100'}`
              }
              style={({ isActive }) =>
                isActive
                  ? {
                      backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
                      color: 'var(--brand-accent)',
                    }
                  : undefined
              }
            >
              <item.icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Bottom Unified User + Theme + Logout Card */}
        <div className={collapsed ? 'p-2.5' : 'p-3'}>
          {collapsed ? (
            <div
              className="rounded-2xl border p-1.5 flex flex-col items-center gap-1.5"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              {user && (
                <div
                  title={`${user.fullName} — ${user.role.name}`}
                  className="w-9 h-9 rounded-full border overflow-hidden flex items-center justify-center text-[11px] font-semibold select-none"
                  style={{
                    backgroundColor: user.avatarUrl ? 'var(--bg-surface)' : 'var(--brand-primary)',
                    borderColor: user.avatarUrl ? 'var(--border-subtle)' : 'transparent',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    getUserInitials(user.fullName)
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                aria-label="Cambiar tema"
                className="w-9 h-9 rounded-xl border inline-flex items-center justify-center cursor-pointer hover:border-[var(--border-strong)] transition-colors"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => void handleLogout()}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-[color-mix(in_srgb,var(--brand-danger)_10%,transparent)]"
                style={{ color: 'var(--brand-danger)' }}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div
              className="rounded-2xl border overflow-hidden"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              {/* User avatar, name & role */}
              {user && (
                <div className="p-3 flex items-center gap-2.5">
                  <div
                    className="w-9 h-9 rounded-full border shrink-0 overflow-hidden flex items-center justify-center text-xs font-semibold select-none"
                    style={{
                      backgroundColor: user.avatarUrl ? 'var(--bg-surface)' : 'var(--brand-primary)',
                      borderColor: user.avatarUrl ? 'var(--border-subtle)' : 'transparent',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      getUserInitials(user.fullName)
                    )}
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="text-[12.5px] font-semibold truncate">{user.fullName}</div>
                    <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {user.role.name}
                    </div>
                  </div>
                </div>
              )}

              {/* Modern Light / Dark switcher */}
              <div className="px-3 pb-3">
                <div
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setThemeMode('light')}
                    className="h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150"
                    style={{
                      backgroundColor: !isDark ? 'var(--bg-canvas)' : 'transparent',
                      color: !isDark ? 'var(--text-primary)' : 'var(--text-muted)',
                      boxShadow: !isDark ? '0 1px 2px rgba(0,0,0,0.08)' : undefined,
                    }}
                  >
                    <Sun className="w-3.5 h-3.5 shrink-0" />
                    <span>Claro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setThemeMode('dark')}
                    className="h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150"
                    style={{
                      backgroundColor: isDark ? 'var(--bg-canvas)' : 'transparent',
                      color: isDark ? 'var(--text-primary)' : 'var(--text-muted)',
                      boxShadow: isDark ? '0 1px 3px rgba(0,0,0,0.35)' : undefined,
                    }}
                  >
                    <Moon className="w-3.5 h-3.5 shrink-0" />
                    <span>Oscuro</span>
                  </button>
                </div>
              </div>

              {/* Logout action */}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full px-3.5 py-2.5 border-t flex items-center justify-center gap-2 text-xs font-medium cursor-pointer transition-colors hover:bg-[color-mix(in_srgb,var(--brand-danger)_8%,transparent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--brand-danger)',
                }}
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Floating Rounded Menu (Animated) */}
      <div
        aria-hidden={!mobileOpen}
        className={`fixed inset-0 z-50 md:hidden transition-all duration-250 ease-out ${
          mobileOpen
            ? 'opacity-100 pointer-events-auto bg-black/45 backdrop-blur-[4px]'
            : 'opacity-0 pointer-events-none bg-black/0 backdrop-blur-0'
        }`}
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
        }}
        onClick={() => setMobileOpen(false)}
      >
        <aside
          className="w-[min(290px,calc(100vw-1.5rem))] h-full flex flex-col rounded-3xl border shadow-2xl overflow-hidden"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            transform: mobileOpen
              ? 'translate3d(0, 0, 0) scale(1)'
              : 'translate3d(-28px, 0, 0) scale(0.95)',
            opacity: mobileOpen ? 1 : 0,
            transition:
              'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="p-3.5 flex items-start gap-2 border-b"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex-1 min-w-0">
              <TenantSwitcher onSelect={() => setMobileOpen(false)} />
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="w-8 h-8 rounded-full border inline-flex items-center justify-center opacity-75 hover:opacity-100 active:scale-90 transition-all cursor-pointer shrink-0 mt-1"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
              aria-label="Cerrar menú"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-2.5 rounded-full text-sm transition-all duration-150 ${
                    isActive ? 'font-semibold' : 'opacity-75 hover:opacity-100'
                  }`
                }
                style={({ isActive }) =>
                  isActive
                    ? {
                        backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
                        color: 'var(--brand-accent)',
                      }
                    : undefined
                }
              >
                <item.icon className="w-4 h-4" />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="p-3.5 space-y-2.5">
            {/* Unified User + Theme + Logout Card */}
            <div
              className="rounded-2xl border overflow-hidden"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              {/* User avatar, name & role */}
              {user && (
                <div className="p-3 flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full border shrink-0 overflow-hidden flex items-center justify-center text-xs font-semibold select-none"
                    style={{
                      backgroundColor: user.avatarUrl ? 'var(--bg-surface)' : 'var(--brand-primary)',
                      borderColor: user.avatarUrl ? 'var(--border-subtle)' : 'transparent',
                      color: 'var(--brand-primary-foreground)',
                    }}
                  >
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      getUserInitials(user.fullName)
                    )}
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="text-[13px] font-semibold truncate">{user.fullName}</div>
                    <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {user.role.name}
                    </div>
                  </div>
                </div>
              )}

              {/* Light / Dark segmented switcher */}
              <div className="px-3 pb-3">
                <div
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setThemeMode('light')}
                    className="h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150"
                    style={{
                      backgroundColor: !isDark ? 'var(--bg-canvas)' : 'transparent',
                      color: !isDark ? 'var(--text-primary)' : 'var(--text-muted)',
                      boxShadow: !isDark ? '0 1px 2px rgba(0,0,0,0.08)' : undefined,
                    }}
                  >
                    <Sun className="w-3.5 h-3.5 shrink-0" />
                    <span>Claro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setThemeMode('dark')}
                    className="h-8 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150"
                    style={{
                      backgroundColor: isDark ? 'var(--bg-canvas)' : 'transparent',
                      color: isDark ? 'var(--text-primary)' : 'var(--text-muted)',
                      boxShadow: isDark ? '0 1px 3px rgba(0,0,0,0.35)' : undefined,
                    }}
                  >
                    <Moon className="w-3.5 h-3.5 shrink-0" />
                    <span>Oscuro</span>
                  </button>
                </div>
              </div>

              {/* Logout action */}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void handleLogout();
                }}
                className="w-full px-3.5 py-2.5 border-t flex items-center justify-center gap-2 text-xs font-medium cursor-pointer transition-colors hover:bg-[color-mix(in_srgb,var(--brand-danger)_8%,transparent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--brand-danger)',
                }}
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Main Content (no desktop header) */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        <main className="flex-1 w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">{children}</main>
      </div>

      {/* Mobile Split Floating Capsule Navbar + Detached Menu FAB (Material Design 3 Expressive) */}
      <div
        className="md:hidden fixed left-0 right-0 z-40 px-4 flex items-center justify-center gap-3 pointer-events-none"
        style={{
          bottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
        }}
      >
        {/* Main Floating Pill Dock */}
        <nav
          aria-label="Navegación principal móvil"
          className="pointer-events-auto h-14 px-2 rounded-full border flex items-center gap-1.5 md3-mobile-surface"
          style={{
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
            }}
            aria-hidden="true"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
              <path d="M12 2L22 20H15.5L12 13L8.5 20H2L12 2Z" fill="currentColor" />
            </svg>
          </div>

          <NavLink
            to="/"
            end
            aria-label="Resumen"
            title="Resumen"
            className={({ isActive }) =>
              `w-11 h-11 rounded-full inline-flex items-center justify-center transition-all duration-150 ${
                isActive ? '' : 'opacity-75 hover:opacity-100'
              }`
            }
            style={({ isActive }) =>
              isActive
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
                    color: 'var(--brand-accent)',
                  }
                : { color: 'var(--text-primary)' }
            }
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
          </NavLink>

          <NavLink
            to="/customers"
            aria-label="Clientes"
            title="Clientes"
            className={({ isActive }) =>
              `w-11 h-11 rounded-full inline-flex items-center justify-center transition-all duration-150 ${
                isActive ? '' : 'opacity-75 hover:opacity-100'
              }`
            }
            style={({ isActive }) =>
              isActive
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
                    color: 'var(--brand-accent)',
                  }
                : { color: 'var(--text-primary)' }
            }
          >
            <Users className="w-4 h-4 shrink-0" />
          </NavLink>

          <NavLink
            to="/services"
            aria-label="Servicios"
            title="Servicios"
            className={({ isActive }) =>
              `w-11 h-11 rounded-full inline-flex items-center justify-center transition-all duration-150 ${
                isActive ? '' : 'opacity-75 hover:opacity-100'
              }`
            }
            style={({ isActive }) =>
              isActive
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
                    color: 'var(--brand-accent)',
                  }
                : { color: 'var(--text-primary)' }
            }
          >
            <Package className="w-4 h-4 shrink-0" />
          </NavLink>
        </nav>

        {/* Detached Separate Menu FAB */}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Abrir menú"
          className="pointer-events-auto w-14 h-14 rounded-2xl inline-flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 shadow-lg"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
