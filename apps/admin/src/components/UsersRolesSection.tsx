import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, KeyRound, Lock, Pencil, Plus, Shield, UserCheck, UserPlus, Users } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalContentModal } from './GlobalContentModal.js';
import { GlobalDataTable, type TableColumn } from './GlobalDataTable.js';
import { GlobalInputField } from './GlobalInputField.js';
import { GlobalTabs, type GlobalTabItem } from './GlobalTabs.js';
import { CreateStaffUserModal } from './CreateStaffUserModal.js';

type UsersRolesSubTab = 'users' | 'roles';
const SUB_TABS: ReadonlyArray<GlobalTabItem<UsersRolesSubTab>> = [
  { id: 'users', label: 'Usuarios', icon: Users },
  { id: 'roles', label: 'Roles y permisos', icon: Shield },
];

interface UserItem {
  id: string;
  fullName: string;
  email: string;
  isActive: boolean;
  hasPin?: boolean;
  role: { id: string; slug: string; name: string };
}

interface RoleItem {
  id: string;
  slug: string;
  name: string;
  permissions: string[];
  isSystem: boolean;
}

const PERMISSION_MATRIX = [
  { module: 'Panel', perms: ['dashboard.read'] },
  { module: 'Clientes', perms: ['customers.read', 'customers.create', 'customers.update', 'customers.delete'] },
  { module: 'Servicios', perms: ['services.read', 'services.create', 'services.update', 'services.delete'] },
  { module: 'Actas de instalación', perms: ['installations.read', 'installations.create', 'installations.update', 'installations.delete'] },
  { module: 'Inventario', perms: ['inventory.read', 'inventory.create', 'inventory.update', 'inventory.delete', 'inventory.assign'] },
  { module: 'Mochila', perms: ['backpack.read', 'backpack.read_all'] },
  { module: 'Red (MikroTik / OLT)', perms: ['network.read', 'network.manage'] },
  { module: 'Mensajes', perms: ['messages.read', 'messages.create', 'messages.update', 'messages.delete'] },
  { module: 'Configuración', perms: ['settings.read', 'settings.write'] },
  { module: 'Usuarios', perms: ['users.read', 'users.create', 'users.update', 'users.delete', 'users.manage'] },
  { module: 'Roles', perms: ['roles.read', 'roles.manage'] },
  { module: 'Tenants / Empresas', perms: ['tenants.read', 'tenants.manage'] },
  { module: 'Sistema y Backups', perms: ['audit.read', 'backups.manage', 'system.update'] },
] as const;

const TOTAL_PERMS = PERMISSION_MATRIX.reduce((acc, g) => acc + g.perms.length, 0);

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'US';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function UsersRolesSection() {
  const { showToast } = useToast();
  const { appearance } = useSystemConfig();

  const [users, setUsers] = useState<UserItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [subTab, setSubTab] = useState<UsersRolesSubTab>('users');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [newUser, setNewUser] = useState({
    fullName: '',
    email: '',
    password: '',
    pin: '',
    roleId: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [pinModalUser, setPinModalUser] = useState<UserItem | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setRolesLoading(true);
    const [u, r] = await Promise.all([
      apiFetch<UserItem[]>('/admin/api/v1/users'),
      apiFetch<RoleItem[]>('/admin/api/v1/roles'),
    ]);
    setLoading(false);
    setRolesLoading(false);
    if (u.ok) setUsers(u.data);
    if (r.ok) {
      setRoles(r.data);
      if (r.data[0]) {
        setNewUser((p) => ({ ...p, roleId: p.roleId || r.data[0].id }));
      }
    } else {
      showToast({
        variant: 'error',
        title: 'No se pudieron cargar los roles',
        description: r.error.message,
      });
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function ensureRolesLoaded() {
    if (roles.length > 0) return;
    setRolesLoading(true);
    const r = await apiFetch<RoleItem[]>('/admin/api/v1/roles');
    setRolesLoading(false);
    if (r.ok) {
      setRoles(r.data);
      if (r.data[0]) {
        setNewUser((p) => ({ ...p, roleId: p.roleId || r.data[0].id }));
      }
    } else {
      setFormError(r.error.message || 'No se pudieron cargar los roles.');
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (newUser.password.length < 8) {
      setFormError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    const cleanPin = newUser.pin.trim();
    if (cleanPin && !/^(\d{6}|\d{8})$/.test(cleanPin)) {
      setFormError('El PIN debe tener exactamente 6 u 8 dígitos numéricos.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/admin/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          ...newUser,
          pin: cleanPin || null,
        }),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Usuario creado correctamente' });
        setNewUser({ fullName: '', email: '', password: '', pin: '', roleId: roles[0]?.id ?? '' });
        setCreateOpen(false);
        const u = await apiFetch<UserItem[]>('/admin/api/v1/users');
        if (u.ok) setUsers(u.data);
      } else {
        setFormError(res.error.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSavePin(e: FormEvent) {
    e.preventDefault();
    if (!pinModalUser) return;
    setPinError(null);
    const cleanPin = pinValue.trim();
    if (cleanPin && !/^(\d{6}|\d{8})$/.test(cleanPin)) {
      setPinError('El PIN debe tener exactamente 6 u 8 dígitos numéricos.');
      return;
    }
    setSavingPin(true);
    try {
      const res = await apiFetch<{ hasPin: boolean }>(`/admin/api/v1/users/${pinModalUser.id}/pin`, {
        method: 'POST',
        body: JSON.stringify({ pin: cleanPin || null }),
      });
      if (res.ok) {
        setUsers((prev) =>
          prev.map((u) => (u.id === pinModalUser.id ? { ...u, hasPin: res.data.hasPin } : u)),
        );
        showToast({
          variant: 'success',
          title: res.data.hasPin ? 'PIN actualizado' : 'PIN eliminado',
        });
        setPinModalUser(null);
        setPinValue('');
      } else {
        setPinError(res.error.message);
      }
    } finally {
      setSavingPin(false);
    }
  }

  async function toggleRolePermission(roleId: string, perm: string) {
    const role = roles.find((r) => r.id === roleId);
    if (!role) return;
    const exists = role.permissions.includes(perm);
    const nextPerms = exists
      ? role.permissions.filter((p) => p !== perm)
      : [...role.permissions, perm];
    const res = await apiFetch(`/admin/api/v1/roles/${roleId}`, {
      method: 'PUT',
      body: JSON.stringify({ permissions: nextPerms }),
    });
    if (res.ok) {
      setRoles((prev) =>
        prev.map((r) => (r.id === roleId ? { ...r, permissions: nextPerms } : r)),
      );
      showToast({
        variant: 'success',
        title: `Permiso ${exists ? 'revocado' : 'otorgado'} en ${role.name}`,
      });
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  const activeUsersCount = users.filter((u) => u.isActive).length;

  const userColumns: TableColumn<UserItem>[] = [
    {
      key: 'fullName',
      label: 'Usuario',
      sortable: true,
      csvValue: (u) => u.fullName,
      render: (u) => (
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            {getInitials(u.fullName)}
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{u.fullName}</div>
            <div className="text-[11px] truncate md:hidden" style={{ color: 'var(--text-muted)' }}>
              {u.email}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'email',
      label: 'Correo',
      sortable: true,
      render: (u) => (
        <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
          {u.email}
        </span>
      ),
    },
    {
      key: 'role',
      label: 'Rol',
      csvValue: (u) => u.role.name,
      render: (u) => (
        <span
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <Shield className="w-3 h-3 opacity-65" />
          {u.role.name}
        </span>
      ),
    },
    {
      key: 'hasPin',
      label: 'PIN',
      csvValue: (u) => (u.hasPin ? 'Configurado' : 'Sin PIN'),
      render: (u) => (
        <button
          type="button"
          onClick={() => {
            setPinModalUser(u);
            setPinValue('');
            setPinError(null);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors hover:border-[var(--border-strong)]"
          style={{
            borderColor: u.hasPin
              ? 'color-mix(in srgb, var(--brand-accent) 30%, transparent)'
              : 'var(--border-subtle)',
            backgroundColor: u.hasPin ? 'var(--md3-accent-container)' : 'var(--bg-subtle)',
            color: u.hasPin ? 'var(--brand-accent)' : 'var(--text-muted)',
          }}
        >
          <KeyRound className="w-3 h-3" />
          <span>{u.hasPin ? 'Configurado' : 'Asignar PIN'}</span>
        </button>
      ),
    },
    {
      key: 'isActive',
      label: 'Estado',
      csvValue: (u) => (u.isActive ? 'Activo' : 'Inactivo'),
      render: (u) => (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium"
          style={{
            backgroundColor: u.isActive
              ? 'color-mix(in srgb, #10b981 14%, transparent)'
              : 'var(--md3-danger-container)',
            color: u.isActive ? '#10b981' : 'var(--brand-danger)',
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: u.isActive ? '#10b981' : 'var(--brand-danger)' }}
          />
          {u.isActive ? 'Activo' : 'Inactivo'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Acciones',
      render: (u) => (
        <button
          type="button"
          onClick={() => {
            setEditingUser(u);
            setCreateOpen(true);
            void ensureRolesLoaded();
          }}
          className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-primary)',
          }}
        >
          <Pencil className="w-3 h-3" style={{ color: 'var(--brand-accent)' }} />
          <span>Editar</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Summary KPIs */}
      <div
        className="rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            <Users className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Usuarios y Control de Acceso (RBAC)</h2>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Crea cuentas administrativas y define permisos granulares por rol.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <GlobalTabs
            tabs={SUB_TABS}
            activeTab={subTab}
            onChange={setSubTab}
            ariaLabel="Separar usuarios y roles"
          />
        </div>
      </div>

      {subTab === 'users' && (
        <div className="space-y-4">
          {/* Quick Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {[
              { label: 'Total usuarios', value: users.length, icon: Users },
              { label: 'Usuarios activos', value: activeUsersCount, icon: UserCheck },
              { label: 'Roles configurados', value: roles.length, icon: Shield },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border p-4 flex items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div>
                  <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    {stat.label}
                  </div>
                  <div className="text-xl font-semibold tabular-nums mt-0.5">{stat.value}</div>
                </div>
                <span
                  className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <stat.icon className="w-4 h-4" />
                </span>
              </div>
            ))}
          </div>

          {/* Users Data Table */}
          <GlobalDataTable
            rows={users}
            columns={userColumns}
            loading={loading}
            searchPlaceholder="Buscar usuario o correo..."
            emptyMessage="Sin usuarios registrados."
            showCsv={false}
            toolbarAction={
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setEditingUser(null);
                  setCreateOpen(true);
                  void ensureRolesLoaded();
                }}
                className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-all hover:brightness-95 active:scale-[0.98] shrink-0"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <UserPlus className="w-4 h-4" />
                <span>Nuevo usuario</span>
              </button>
            }
          />
        </div>
      )}

      {/* Modernized Visual RBAC Matrix (Roles Tab) */}
      {subTab === 'roles' && (
      <div
        className="rounded-xl border p-5 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div>
          <h3 className="text-sm font-semibold">Matriz Visual de Roles y Permisos</h3>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Toca cualquier permiso para activarlo o revocarlo en tiempo real.
          </p>
        </div>

        <div className="space-y-4">
          {roles.map((role) => (
            <div
              key={role.id}
              className="p-4 rounded-2xl border space-y-3.5"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span
                    className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'var(--md3-accent-container)',
                      color: 'var(--brand-accent)',
                    }}
                  >
                    <Shield className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{role.name}</span>
                      <code
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded-md border"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {role.slug}
                      </code>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full border"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {role.permissions.length} / {TOTAL_PERMS} permisos
                  </span>
                  {role.isSystem && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full border"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        borderColor: 'color-mix(in srgb, var(--brand-accent) 28%, transparent)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      Fijo
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {PERMISSION_MATRIX.map((group) => (
                  <div
                    key={group.module}
                    className="p-3 rounded-xl border space-y-2"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    <div
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {group.module}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.perms.map((p) => {
                        const checked = role.permissions.includes(p);
                        const actionLabel = p.split('.')[1];
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => void toggleRolePermission(role.id, p)}
                            aria-pressed={checked}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono border cursor-pointer transition-all duration-150 active:scale-95"
                            style={{
                              backgroundColor: checked
                                ? 'var(--md3-accent-container)'
                                : 'var(--bg-canvas)',
                              borderColor: checked
                                ? 'color-mix(in srgb, var(--brand-accent) 40%, transparent)'
                                : 'var(--border-subtle)',
                              color: checked ? 'var(--brand-accent)' : 'var(--text-muted)',
                            }}
                          >
                            {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                            <span>{actionLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Enhanced Create / Edit Staff User Modal */}
      <CreateStaffUserModal
        open={createOpen}
        editingUser={editingUser}
        onClose={() => {
          setCreateOpen(false);
          setEditingUser(null);
        }}
        roles={roles}
        onCreated={() => void loadData()}
      />

      {/* Configure PIN Modal */}
      <GlobalContentModal
        open={Boolean(pinModalUser)}
        onClose={() => {
          if (!savingPin) {
            setPinModalUser(null);
            setPinValue('');
            setPinError(null);
          }
        }}
        title={`PIN de acceso · ${pinModalUser?.fullName ?? ''}`}
        footer={
          <>
            <button
              type="button"
              disabled={savingPin}
              onClick={() => setPinModalUser(null)}
              className="h-9 px-4 rounded-full text-xs font-medium border cursor-pointer disabled:opacity-50"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="set-pin-form"
              disabled={savingPin}
              className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{savingPin ? 'Guardando...' : pinValue.trim() ? 'Guardar PIN' : 'Quitar PIN'}</span>
            </button>
          </>
        }
      >
        <form id="set-pin-form" onSubmit={handleSavePin} autoComplete="off" className="space-y-4">
          <GlobalInputField
            label="Nuevo PIN (6 u 8 dígitos)"
            type="password"
            placeholder="Déjalo vacío para eliminar el PIN"
            value={pinValue}
            onChange={(val) => setPinValue(val.replace(/\D/g, '').slice(0, 8))}
            hint="Debe ser único entre todos los usuarios de la plataforma."
          />
          {pinError && (
            <p className="text-xs font-medium" style={{ color: 'var(--brand-danger)' }}>
              {pinError}
            </p>
          )}
        </form>
      </GlobalContentModal>
    </div>
  );
}
