import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  HardHat,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalDataTable, type TableColumn } from '../components/GlobalDataTable.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { GlobalOffCanvas } from '../components/GlobalOffCanvas.js';
import { Md3Switch } from '../components/Md3Switch.js';

interface TechnicianItem {
  id: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  role: { id: string; slug: string; name: string };
  totalInstallations: number;
  completedInstallations: number;
}

interface TechnicianStats {
  total: number;
  active: number;
  inactive: number;
  totalInstallations: number;
  completedInstallations: number;
  role: {
    id: string;
    slug: string;
    name: string;
    permissions: string[];
  };
}

type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

const FIXED_ROLE_CAPABILITIES = [
  'Resumen operativo',
  'Actas de instalación',
  'Mapas FTTH y cajas',
  'Clientes (consulta)',
  'Servicios (consulta)',
  'Mensajes',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TC';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
}

function formatDate(raw?: string | null): string {
  if (!raw) return 'Nunca';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function TechniciansPage() {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [items, setItems] = useState<TechnicianItem[]>([]);
  const [stats, setStats] = useState<TechnicianStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<TechnicianItem | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter !== 'ALL') params.set('status', statusFilter);

    const [listRes, statsRes] = await Promise.all([
      apiFetch<TechnicianItem[]>(`/admin/api/v1/technicians?${params.toString()}`),
      apiFetch<TechnicianStats>('/admin/api/v1/technicians/stats'),
    ]);

    if (listRes.ok && listRes.data) {
      setItems(listRes.data);
    } else if (!listRes.ok) {
      showToast({ variant: 'error', title: listRes.error.message });
    }
    if (statsRes.ok && statsRes.data) {
      setStats(statsRes.data);
    }
    setLoading(false);
  }, [search, statusFilter, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setIsActive(true);
    setDrawerOpen(true);
  }

  function openEdit(item: TechnicianItem) {
    setEditing(item);
    setFullName(item.fullName);
    setEmail(item.email);
    setPassword('');
    setIsActive(item.isActive);
    setDrawerOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) {
      showToast({ variant: 'error', title: 'Completa nombre y correo electrónico.' });
      return;
    }
    if (!editing && password.length < 8) {
      showToast({ variant: 'error', title: 'La contraseña debe tener al menos 8 caracteres.' });
      return;
    }
    setSaving(true);
    const res = editing
      ? await apiFetch<TechnicianItem>(`/admin/api/v1/technicians/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim(),
            isActive,
            ...(password.trim() ? { password: password.trim() } : {}),
          }),
        })
      : await apiFetch<TechnicianItem>('/admin/api/v1/technicians', {
          method: 'POST',
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim(),
            password,
            isActive,
          }),
        });
    setSaving(false);

    if (res.ok) {
      showToast({
        variant: 'success',
        title: editing ? 'Técnico actualizado' : 'Técnico creado con rol fijo Técnico',
      });
      setDrawerOpen(false);
      await loadData();
    } else {
      showToast({ variant: 'error', title: res.error.message });
    }
  }

  const handleToggleActive = useCallback(
    async (item: TechnicianItem) => {
      const res = await apiFetch(`/admin/api/v1/technicians/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      if (res.ok) {
        showToast({
          variant: 'success',
          title: !item.isActive ? `${item.fullName} activado` : `${item.fullName} desactivado`,
        });
        await loadData();
      } else {
        showToast({ variant: 'error', title: res.error.message });
      }
    },
    [loadData, showToast],
  );

  const handleDelete = useCallback(
    async (item: TechnicianItem) => {
      const ok = await confirm({
        title: `¿Eliminar a ${item.fullName}?`,
        description:
          'Se revocará su acceso al sistema. Sus actas de instalación históricas permanecerán registradas.',
        confirmLabel: 'Eliminar',
        cancelLabel: 'Cancelar',
        destructive: true,
      });
      if (!ok) return;
      const res = await apiFetch(`/admin/api/v1/technicians/${item.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Técnico eliminado' });
        await loadData();
      } else {
        showToast({ variant: 'error', title: res.error.message });
      }
    },
    [confirm, loadData, showToast],
  );

  const columns = useMemo<TableColumn<TechnicianItem>[]>(
    () => [
      {
        key: 'technician',
        label: 'Técnico',
        render: (row) => (
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 select-none"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
                color: 'var(--brand-accent)',
              }}
            >
              {row.avatarUrl ? (
                <img
                  src={row.avatarUrl}
                  alt={row.fullName}
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                getInitials(row.fullName)
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{row.fullName}</div>
              <div className="text-xs opacity-65 truncate flex items-center gap-1">
                <Mail className="w-3 h-3 shrink-0" />
                {row.email}
              </div>
            </div>
          </div>
        ),
      },
      {
        key: 'role',
        label: 'Rol',
        render: () => (
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-accent) 14%, transparent)',
              color: 'var(--brand-accent)',
            }}
          >
            <Lock className="w-3 h-3" />
            Técnico
          </span>
        ),
      },
      {
        key: 'installations',
        label: 'Actas',
        render: (row) => (
          <div className="text-xs leading-tight">
            <div className="font-semibold">{row.totalInstallations} asignadas</div>
            <div className="opacity-65">{row.completedInstallations} completadas</div>
          </div>
        ),
      },
      {
        key: 'lastLogin',
        label: 'Último acceso',
        render: (row) => (
          <span className="text-xs opacity-75">{formatDate(row.lastLoginAt)}</span>
        ),
      },
      {
        key: 'status',
        label: 'Estado',
        render: (row) => (
          <button
            type="button"
            onClick={() => void handleToggleActive(row)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-opacity hover:opacity-85"
            style={{
              backgroundColor: row.isActive
                ? 'rgba(16,185,129,0.14)'
                : 'var(--bg-subtle)',
              color: row.isActive ? '#10b981' : 'var(--text-muted)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: row.isActive ? '#10b981' : 'var(--text-muted)' }}
            />
            {row.isActive ? 'Activo' : 'Inactivo'}
          </button>
        ),
      },
      {
        key: 'actions',
        label: 'Acciones',
        align: 'right',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => openEdit(row)}
              title="Editar técnico"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center opacity-75 hover:opacity-100 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleDelete(row)}
              title="Eliminar técnico"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center opacity-75 hover:opacity-100 cursor-pointer transition-colors hover:bg-[color-mix(in_srgb,var(--brand-danger)_12%,transparent)]"
              style={{ color: 'var(--brand-danger)' }}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ),
      },
    ],
    [handleToggleActive, handleDelete],
  );

  const kpis = [
    {
      label: 'Total técnicos',
      value: stats?.total ?? 0,
      icon: HardHat,
      tone: 'var(--brand-accent)',
    },
    {
      label: 'Activos',
      value: stats?.active ?? 0,
      icon: UserCheck,
      tone: '#10b981',
    },
    {
      label: 'Actas asignadas',
      value: stats?.totalInstallations ?? 0,
      icon: ClipboardCheck,
      tone: '#2563eb',
    },
    {
      label: 'Completadas',
      value: stats?.completedInstallations ?? 0,
      icon: CheckCircle2,
      tone: '#8b5cf6',
    },
  ];

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      {/* MD3 Expressive Header Card */}
      <section
        className="rounded-3xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
              color: 'var(--brand-accent)',
            }}
          >
            <HardHat className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Técnicos</h1>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--brand-accent) 14%, transparent)',
                  color: 'var(--brand-accent)',
                }}
              >
                <Lock className="w-3 h-3" />
                Rol fijo: Técnico
              </span>
            </div>
            <p className="text-sm opacity-70 mt-1">
              Gestiona tu personal de campo con permisos fijos para actas de instalación y mapas
              FTTH.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="h-11 px-5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-all hover:opacity-90 active:scale-[0.98] shadow-sm"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo técnico</span>
        </button>
      </section>

      {/* MD3 Tonal KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-3xl border p-4 sm:p-5 flex items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="min-w-0">
              <div className="text-xs font-medium opacity-65 truncate">{kpi.label}</div>
              <div className="text-2xl font-bold tracking-tight mt-1">{kpi.value}</div>
            </div>
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `color-mix(in srgb, ${kpi.tone} 15%, transparent)`,
                color: kpi.tone,
              }}
            >
              <kpi.icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </section>

      {/* MD3 Filter & Search Toolbar */}
      <section
        className="rounded-3xl border p-4 sm:p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search pill */}
          <div
            className="flex items-center gap-2.5 h-11 px-4 rounded-full border flex-1 max-w-md"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="w-4 h-4 opacity-55 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar técnico por nombre o correo..."
              className="w-full text-sm bg-transparent focus:outline-none"
            />
          </div>

          {/* MD3 Filter Chips */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              { key: 'ALL', label: 'Todos', icon: Wrench },
              { key: 'ACTIVE', label: 'Activos', icon: UserCheck },
              { key: 'INACTIVE', label: 'Inactivos', icon: UserX },
            ] as const).map((chip) => {
              const active = statusFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setStatusFilter(chip.key)}
                  className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition-all"
                  style={
                    active
                      ? {
                          backgroundColor: 'color-mix(in srgb, var(--brand-accent) 16%, transparent)',
                          borderColor: 'var(--brand-accent)',
                          color: 'var(--brand-accent)',
                        }
                      : {
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                        }
                  }
                >
                  <chip.icon className="w-3.5 h-3.5" />
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <GlobalDataTable
          columns={columns}
          rows={items}
          loading={loading}
          searchPlaceholder="Filtrar en tabla..."
          csvFilename="tecnicos-fastline.csv"
          emptyMessage="Aún no hay técnicos registrados. Pulsa «Nuevo técnico» para crear el primero."
        />
      </section>

      {/* MD3 Create / Edit Drawer */}
      <GlobalOffCanvas
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? 'Editar técnico' : 'Nuevo técnico'}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {/* Locked Role Card */}
          <div
            className="rounded-2xl border p-4 space-y-2.5"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-accent) 10%, transparent)',
              borderColor: 'color-mix(in srgb, var(--brand-accent) 30%, transparent)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex items-center gap-2 text-sm font-semibold"
                style={{ color: 'var(--brand-accent)' }}
              >
                <ShieldCheck className="w-4 h-4" />
                Rol fijo: Técnico
              </div>
              <Lock className="w-4 h-4 opacity-70" style={{ color: 'var(--brand-accent)' }} />
            </div>
            <p className="text-xs opacity-75">
              No es editable. Incluye acceso operativo de campo:
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {FIXED_ROLE_CAPABILITIES.map((cap) => (
                <span
                  key={cap}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium border"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {cap}
                </span>
              ))}
            </div>
          </div>

          <GlobalInputField
            label="Nombre completo"
            value={fullName}
            onChange={setFullName}
            placeholder="Ej: Carlos Mendoza"
            required
          />

          <GlobalInputField
            label="Correo electrónico"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="tecnico@tu-isp.com"
            required
          />

          <GlobalInputField
            label={editing ? 'Nueva contraseña (opcional)' : 'Contraseña de acceso'}
            type="password"
            value={password}
            onChange={setPassword}
            placeholder={editing ? 'Dejar vacío para mantener la actual' : 'Mínimo 8 caracteres'}
            required={!editing}
            leadingIcon={<KeyRound className="w-4 h-4 opacity-60" />}
          />

          <Md3Switch
            checked={isActive}
            onChange={setIsActive}
            label="Cuenta activa"
            description={
              isActive
                ? 'El técnico puede iniciar sesión y registrar actas.'
                : 'Acceso temporalmente suspendido.'
            }
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="h-11 px-5 rounded-full border text-sm font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-6 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear técnico'}
            </button>
          </div>
        </form>
      </GlobalOffCanvas>
    </div>
  );
}
