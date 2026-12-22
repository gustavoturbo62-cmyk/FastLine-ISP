import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { CreateTenantModal } from './CreateTenantModal.js';

interface TenantSwitcherProps {
  collapsed?: boolean;
  onSelect?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatPlanLabel(planCode?: string | null): string {
  if (!planCode) return 'Standard';
  return planCode.charAt(0).toUpperCase() + planCode.slice(1).toLowerCase();
}

export function TenantSwitcher({ collapsed = false, onSelect }: TenantSwitcherProps) {
  const { user, switchTenant, hasPermission } = useAuth();
  const { company } = useSystemConfig();
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const canCreateTenant = hasPermission('tenants.manage');

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!user || user.tenants.length === 0) {
    return null;
  }

  const activeTenant = user.activeTenant ?? user.tenants[0];
  const initials = getInitials(activeTenant.name);

  async function handleSelectTenant(tenantId: string) {
    setOpen(false);
    if (tenantId !== activeTenant.id) {
      await switchTenant(tenantId);
    }
    onSelect?.();
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Cambiar ISP activo"
        title={collapsed ? `${activeTenant.name} (${formatPlanLabel(activeTenant.planCode)})` : undefined}
        className={`w-full rounded-2xl border transition-all duration-150 cursor-pointer flex items-center text-left active:scale-[0.98] ${
          collapsed ? 'justify-center p-2' : 'gap-2.5 p-2'
        } hover:border-[var(--border-strong)]`}
        style={{
          borderColor: open ? 'var(--brand-accent)' : 'var(--border-subtle)',
          backgroundColor: open
            ? 'color-mix(in srgb, var(--brand-accent) 8%, var(--bg-canvas))'
            : 'var(--bg-canvas)',
        }}
      >
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-xs font-semibold tracking-tight select-none overflow-hidden"
          style={{
            backgroundColor: company.faviconUrl ? 'transparent' : 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          {company.faviconUrl ? (
            <img
              src={company.faviconUrl}
              alt={activeTenant.name}
              className="w-full h-full object-cover"
            />
          ) : (
            initials
          )}
        </div>

        {!collapsed && (
          <>
            <div className="flex-1 min-w-0">
              <div className="text-[12.5px] font-semibold tracking-tight truncate leading-snug">
                {activeTenant.name}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                />
                <span
                  className="text-[10.5px] truncate leading-none"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {formatPlanLabel(activeTenant.planCode)}
                </span>
              </div>
            </div>

            <ChevronsUpDown
              className="w-3.5 h-3.5 shrink-0 opacity-55"
              aria-hidden="true"
            />
          </>
        )}
      </button>

      {/* Material Design 3 Expressive Switcher Card */}
      <div
        role="listbox"
        aria-label="Tenants disponibles"
        aria-hidden={!open}
        className={`absolute z-50 rounded-3xl border overflow-hidden backdrop-blur-xl ${
          collapsed
            ? 'left-full top-0 ml-2.5 w-64'
            : 'left-0 top-full mt-2 w-64 min-w-[244px]'
        } ${open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
          boxShadow:
            '0 14px 36px -6px rgba(0, 0, 0, 0.16), 0 4px 12px -2px rgba(0, 0, 0, 0.08)',
          transform: open ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, -6px, 0) scale(0.96)',
          transformOrigin: collapsed ? 'top left' : 'top center',
          transition:
            'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out',
        }}
      >
        <div
          className="px-4 pt-3.5 pb-2 flex items-center justify-between"
        >
          <span
            className="text-[11px] font-semibold tracking-tight"
            style={{ color: 'var(--text-muted)' }}
          >
            Cambiar tenant
          </span>
          <span
            className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-accent) 14%, transparent)',
              color: 'var(--brand-accent)',
            }}
          >
            {user.tenants.length}
          </span>
        </div>

        <div className="px-2 pb-2 max-h-64 overflow-y-auto space-y-1">
          {user.tenants.map((tenant) => {
            const isSelected = tenant.id === activeTenant.id;
            const showFavicon = isSelected && Boolean(company.faviconUrl);
            return (
              <button
                key={tenant.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => void handleSelectTenant(tenant.id)}
                className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-2xl text-left transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                  isSelected ? '' : 'hover:bg-[var(--bg-subtle)]'
                }`}
                style={{
                  backgroundColor: isSelected
                    ? 'color-mix(in srgb, var(--brand-accent) 14%, transparent)'
                    : 'transparent',
                }}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-[11px] font-semibold overflow-hidden ${
                    showFavicon ? '' : 'border'
                  }`}
                  style={{
                    borderColor: showFavicon
                      ? 'transparent'
                      : isSelected
                        ? 'color-mix(in srgb, var(--brand-accent) 30%, transparent)'
                        : 'var(--border-subtle)',
                    backgroundColor: showFavicon
                      ? 'transparent'
                      : isSelected
                        ? 'var(--brand-primary)'
                        : 'var(--bg-canvas)',
                    color: isSelected
                      ? 'var(--brand-primary-foreground)'
                      : 'var(--text-primary)',
                  }}
                >
                  {showFavicon ? (
                    <img
                      src={company.faviconUrl!}
                      alt={tenant.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    getInitials(tenant.name)
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div
                    className={`text-[12.5px] truncate leading-snug ${
                      isSelected ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {tenant.name}
                  </div>
                  <div
                    className="text-[11px] truncate leading-snug mt-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {formatPlanLabel(tenant.planCode)}
                  </div>
                </div>

                {isSelected && (
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'var(--brand-accent)',
                      color: '#FFFFFF',
                    }}
                  >
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {canCreateTenant && (
          <div className="px-2.5 pb-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setCreateOpen(true);
              }}
              className="w-full h-10 rounded-full flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer transition-all duration-150 active:scale-[0.98] hover:brightness-95"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--brand-accent) 14%, transparent)',
                color: 'var(--brand-accent)',
              }}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Nuevo tenant / empresa</span>
            </button>
          </div>
        )}
      </div>

      <CreateTenantModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => onSelect?.()}
      />
    </div>
  );
}
