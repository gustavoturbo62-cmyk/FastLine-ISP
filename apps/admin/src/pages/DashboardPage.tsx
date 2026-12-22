import { Building2, ShieldCheck, Settings, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';

export function DashboardPage() {
  const { user } = useAuth();
  const { config } = useSystemConfig();

  const cards = [
    {
      title: 'Tenant activo',
      value: user?.activeTenant?.name ?? 'Global',
      meta: `Plan: ${user?.activeTenant?.planCode ?? 'enterprise'}`,
      icon: Building2,
      to: '/settings',
    },
    {
      title: 'Rol y RBAC',
      value: user?.role.name ?? 'Super Administrador',
      meta: `${user?.role.permissions.length ?? 0} permisos activos`,
      icon: ShieldCheck,
      to: '/settings',
    },
    {
      title: 'Apariencia del Tenant',
      value: config.appearance.presetName,
      meta: `Tabla: ${config.appearance.tableStyle}`,
      icon: Settings,
      to: '/settings',
    },
    {
      title: 'Versión del Sistema',
      value: `v${config.version}`,
      meta: 'Sistema operativo',
      icon: RefreshCw,
      to: '/settings',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <Link
            key={card.title}
            to={card.to}
            className="p-5 rounded-3xl border flex flex-col gap-3 hover:border-[var(--border-strong)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {card.title}
              </span>
              <span
                className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <card.icon className="w-4 h-4" />
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-lg font-semibold tracking-tight truncate tabular-nums">
                {card.value}
              </div>
              <div className="mt-1 text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {card.meta}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
