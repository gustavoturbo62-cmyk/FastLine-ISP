import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Briefcase,
  Check,
  Clock,
  Loader2,
  Pencil,
  Star,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';

interface RoleOption {
  id: string;
  name: string;
  slug: string;
}

interface SpecialDay {
  day: string;
  shift: string;
  entryTime: string;
}

const WEEK_DAYS = [
  { key: 'LUN', label: 'LUN', full: 'Lunes' },
  { key: 'MAR', label: 'MAR', full: 'Martes' },
  { key: 'MIE', label: 'MIÉ', full: 'Miércoles' },
  { key: 'JUE', label: 'JUE', full: 'Jueves' },
  { key: 'VIE', label: 'VIE', full: 'Viernes' },
  { key: 'SAB', label: 'SÁB', full: 'Sábado' },
  { key: 'DOM', label: 'DOM', full: 'Domingo' },
];

const PENSION_OPTIONS = [
  'AFP Integra - Comisión Mixta (11.37%)',
  'AFP Integra - Comisión Flujo (12.90%)',
  'AFP Prima - Comisión Mixta (11.37%)',
  'AFP Profuturo - Comisión Mixta (11.37%)',
  'AFP Habitat - Comisión Mixta (11.37%)',
  'ONP (13.00%)',
  'Sin régimen / Recibo por honorarios',
];

const CONTRACT_OPTIONS = [
  'Plazo Fijo (Renovable)',
  'Plazo Indeterminado',
  'Locación de Servicios',
  'Periodo de Prueba',
  'Part-Time',
];

const MODALITY_OPTIONS = [
  'Tienda / Sede Fija (GPS Móvil)',
  'Campo / Cuadrilla Técnica (GPS)',
  'Híbrido',
  'Remoto',
];

export interface EditableUserRef {
  id: string;
  fullName: string;
  email: string;
  isActive: boolean;
  role: { id: string; slug: string; name: string };
  memberships?: Array<{ tenant: { id: string; name: string; slug: string } }>;
}

interface CreateStaffUserModalProps {
  open: boolean;
  onClose: () => void;
  roles: RoleOption[];
  editingUser?: EditableUserRef | null;
  onCreated: () => void;
}

export function CreateStaffUserModal({
  open,
  onClose,
  roles,
  editingUser = null,
  onCreated,
}: CreateStaffUserModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEditing = Boolean(editingUser);

  // Section 1: Personal
  const [fullName, setFullName] = useState('');
  const [dni, setDni] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [tenantIds, setTenantIds] = useState<string[]>(() =>
    user?.activeTenant?.id ? [user.activeTenant.id] : [],
  );
  const [tenants, setTenants] = useState<Array<{ id: string; name: string; slug: string }>>(
    () => user?.tenants ?? [],
  );

  function toggleTenantId(tid: string) {
    setTenantIds((prev) => {
      if (prev.includes(tid)) {
        if (prev.length <= 1) return prev; // keep at least 1 company assigned
        return prev.filter((id) => id !== tid);
      }
      return [...prev, tid];
    });
  }

  useEffect(() => {
    if (!open) return;
    if (user?.tenants && user.tenants.length > 0) {
      setTenants(user.tenants);
    }
    if (user?.role?.slug === 'superadmin') {
      void apiFetch<Array<{ id: string; name: string; slug: string }>>('/admin/api/v1/tenants').then(
        (res) => {
          if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
            setTenants(res.data);
          }
        },
      );
    }
  }, [open, user?.role?.slug, user?.tenants]);

  // Section 2: Role, Salary & Schedule
  const [position, setPosition] = useState('');
  const [area, setArea] = useState<'CDS' | 'ADM' | 'VTAS'>('ADM');
  const [baseSalary, setBaseSalary] = useState('1500.00');
  const [monthlyBonus, setMonthlyBonus] = useState('0.00');
  const [bonusReason, setBonusReason] = useState('');
  const [workModality, setWorkModality] = useState(MODALITY_OPTIONS[0]);
  const [entryTime, setEntryTime] = useState('08:00');
  const [exitTime, setExitTime] = useState('17:00');
  const [workDays, setWorkDays] = useState<string[]>(['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']);
  const [specialDays, setSpecialDays] = useState<SpecialDay[]>([]);

  // Section 3: Contract, Pension & Account Access
  const [contractType, setContractType] = useState(CONTRACT_OPTIONS[0]);
  const [hireDate, setHireDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [contractEndDate, setContractEndDate] = useState('');
  const [pensionRegime, setPensionRegime] = useState(PENSION_OPTIONS[0]);
  const [vacationDays, setVacationDays] = useState('15');
  const [accountStatus, setAccountStatus] = useState<'ACTIVE' | 'VACATION' | 'LICENSE' | 'INACTIVE'>('ACTIVE');
  const [roleId, setRoleId] = useState(roles[0]?.id ?? '');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setPin('');

    if (!editingUser) {
      setFullName('');
      setDni('');
      setPhone('');
      setEmail('');
      setEmergencyContact('');
      setBirthDate('');
      const defaultTenant = user?.activeTenant?.id ?? user?.tenants?.[0]?.id ?? '';
      setTenantIds(defaultTenant ? [defaultTenant] : []);
      setPosition('');
      setArea('ADM');
      setBaseSalary('1500.00');
      setMonthlyBonus('0.00');
      setBonusReason('');
      setWorkModality(MODALITY_OPTIONS[0]);
      setEntryTime('08:00');
      setExitTime('17:00');
      setWorkDays(['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']);
      setSpecialDays([]);
      setContractType(CONTRACT_OPTIONS[0]);
      setHireDate(new Date().toISOString().slice(0, 10));
      setContractEndDate('');
      setPensionRegime(PENSION_OPTIONS[0]);
      setVacationDays('15');
      setAccountStatus('ACTIVE');
      setRoleId(roles[0]?.id ?? '');
      return;
    }

    setFullName(editingUser.fullName);
    setEmail(editingUser.email);
    setRoleId(editingUser.role.id);
    setAccountStatus(editingUser.isActive ? 'ACTIVE' : 'INACTIVE');
    const existingTenants = editingUser.memberships?.map((m) => m.tenant.id).filter(Boolean) ?? [];
    const fallbackTenant = user?.activeTenant?.id ? [user.activeTenant.id] : [];
    setTenantIds(existingTenants.length > 0 ? existingTenants : fallbackTenant);

    let cancelled = false;
    setLoadingProfile(true);
    void apiFetch<{
      staff: Array<{
        user: { id: string };
        profile?: {
          dni?: string;
          area?: 'CDS' | 'ADM' | 'VTAS';
          position?: string;
          phone?: string;
          emergencyContact?: string;
          birthDate?: string;
          baseSalary?: number;
          monthlyBonus?: number;
          bonusReason?: string;
          workModality?: string;
          entryTime?: string;
          exitTime?: string;
          workDays?: string[];
          specialDays?: SpecialDay[];
          contractType?: string;
          hireDate?: string;
          contractEndDate?: string;
          pensionRegime?: string;
          vacationDays?: number;
          accountStatus?: 'ACTIVE' | 'VACATION' | 'LICENSE' | 'INACTIVE';
        };
      }>;
    }>('/admin/api/v1/hr/staff').then((res) => {
      if (cancelled) return;
      setLoadingProfile(false);
      if (res.ok && Array.isArray(res.data?.staff)) {
        const match = res.data.staff.find((s) => s.user.id === editingUser.id);
        const p = match?.profile;
        if (p) {
          setDni(p.dni || '');
          setArea(p.area || 'ADM');
          setPosition(p.position || '');
          setPhone(p.phone || '');
          setEmergencyContact(p.emergencyContact || '');
          setBirthDate(p.birthDate || '');
          setBaseSalary(String(p.baseSalary ?? 1500));
          setMonthlyBonus(String(p.monthlyBonus ?? 0));
          setBonusReason(p.bonusReason || '');
          setWorkModality(p.workModality || MODALITY_OPTIONS[0]);
          setEntryTime(p.entryTime || '08:00');
          setExitTime(p.exitTime || '17:00');
          setWorkDays(Array.isArray(p.workDays) ? p.workDays : ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']);
          setSpecialDays(Array.isArray(p.specialDays) ? p.specialDays : []);
          setContractType(p.contractType || CONTRACT_OPTIONS[0]);
          setHireDate(p.hireDate || '');
          setContractEndDate(p.contractEndDate || '');
          setPensionRegime(p.pensionRegime || PENSION_OPTIONS[0]);
          setVacationDays(String(p.vacationDays ?? 15));
          setAccountStatus(p.accountStatus || (editingUser.isActive ? 'ACTIVE' : 'INACTIVE'));
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, editingUser?.id]);

  // If roles arrive asynchronously after opening in create mode and no role is chosen yet, pick the first one
  useEffect(() => {
    if (open && !editingUser && !roleId && roles.length > 0) {
      setRoleId(roles[0].id);
    }
  }, [open, editingUser, roleId, roles]);

  if (!open) return null;

  const effectiveRoleId = roleId || roles[0]?.id || '';

  function applyShiftPreset(start: string, end: string) {
    setEntryTime(start);
    setExitTime(end);
  }

  function toggleDay(dayKey: string, asSpecial = false) {
    if (asSpecial) {
      if (!workDays.includes(dayKey)) setWorkDays((p) => [...p, dayKey]);
      setSpecialDays((prev) => {
        const exists = prev.some((s) => s.day === dayKey);
        if (exists) return prev.filter((s) => s.day !== dayKey);
        return [...prev, { day: dayKey, shift: '09:00 - 17:00', entryTime: '09:00' }];
      });
      return;
    }

    if (workDays.includes(dayKey)) {
      setWorkDays((p) => p.filter((d) => d !== dayKey));
      setSpecialDays((p) => p.filter((s) => s.day !== dayKey));
    } else {
      setWorkDays((p) => [...p, dayKey]);
    }
  }

  function resetForm() {
    setFullName('');
    setDni('');
    setPhone('');
    setEmail('');
    setEmergencyContact('');
    setBirthDate('');
    setPosition('');
    setBaseSalary('1500.00');
    setMonthlyBonus('0.00');
    setBonusReason('');
    setPassword('');
    setPin('');
    setSpecialDays([]);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!fullName.trim() || !email.trim()) {
      setError('Nombre completo y correo electrónico son obligatorios.');
      return;
    }
    if (!isEditing && password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (isEditing && password.trim().length > 0 && password.length < 8) {
      setError('Si cambias la contraseña, debe tener al menos 8 caracteres.');
      return;
    }
    if (!effectiveRoleId) {
      setError('Debes seleccionar un rol del sistema.');
      return;
    }

    const hrProfilePayload = {
      dni: dni.trim(),
      area,
      position: position.trim() || 'Colaborador',
      phone: phone.trim(),
      emergencyContact: emergencyContact.trim(),
      birthDate,
      baseSalary: Math.max(0, Number.parseFloat(baseSalary) || 0),
      monthlyBonus: Math.max(0, Number.parseFloat(monthlyBonus) || 0),
      bonusReason: bonusReason.trim(),
      workModality,
      entryTime,
      exitTime,
      shiftLabel: `${entryTime} - ${exitTime}`,
      workDays,
      specialDays,
      contractType,
      hireDate,
      contractEndDate,
      pensionRegime,
      vacationDays: Math.max(0, Number.parseInt(vacationDays, 10) || 0),
      accountStatus,
    };

    setSubmitting(true);
    try {
      if (isEditing && editingUser) {
        const userRes = await apiFetch(`/admin/api/v1/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim().toLowerCase(),
            ...(password.trim() ? { password } : {}),
            ...(pin.trim() ? { pin: pin.trim() } : {}),
            roleId: effectiveRoleId,
            ...(tenantIds.length > 0 ? { tenantIds } : {}),
            isActive: accountStatus !== 'INACTIVE',
          }),
        });
        if (!userRes.ok) {
          setError(userRes.error.message || 'No se pudo actualizar el usuario.');
          return;
        }
        await apiFetch(`/admin/api/v1/hr/staff/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify(hrProfilePayload),
        });
        showToast({ variant: 'success', title: 'Colaborador actualizado', description: fullName.trim() });
        onCreated();
        onClose();
        return;
      }

      const res = await apiFetch('/admin/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          pin: pin.trim() || null,
          roleId: effectiveRoleId,
          tenantId: tenantIds[0] || undefined,
          tenantIds: tenantIds.length > 0 ? tenantIds : undefined,
          isActive: accountStatus !== 'INACTIVE',
          hrProfile: hrProfilePayload,
        }),
      });

      if (res.ok) {
        showToast({ variant: 'success', title: 'Colaborador creado', description: fullName.trim() });
        resetForm();
        onCreated();
        onClose();
      } else {
        setError(res.error.message || 'No se pudo crear el usuario.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-canvas)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
            >
              {isEditing ? <Pencil className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
            </span>
            <div>
              <h2 className="text-sm font-bold leading-tight">
                {isEditing ? `Editar colaborador · ${editingUser?.fullName}` : 'Crear nuevo colaborador'}
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {loadingProfile
                  ? 'Cargando ficha laboral...'
                  : 'Datos personales, remuneración, horario semanal y expediente laboral.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && (
            <div
              className="rounded-2xl border px-4 py-2.5 text-xs font-medium"
              style={{
                borderColor: 'color-mix(in srgb, #ef4444 40%, transparent)',
                backgroundColor: 'color-mix(in srgb, #ef4444 10%, transparent)',
                color: '#dc2626',
              }}
            >
              {error}
            </div>
          )}

          {/* Section 1: Personal & Contact */}
          <div
            className="rounded-3xl border p-4 space-y-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center"
                  style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                >
                  1
                </span>
                <span className="text-xs font-bold">Información Personal & Contacto</span>
              </div>
              <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                Identificación y medios de comunicación
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Nombre completo *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej: Carlos Pérez Quispe"
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">DNI / Cédula de identidad</label>
                <input
                  type="text"
                  value={dni}
                  onChange={(e) => setDni(e.target.value)}
                  placeholder="Ej: 70400059"
                  className="w-full h-10 rounded-xl border px-3 text-xs font-mono outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold">Empresas / Sedes asignadas</label>
                  <span
                    className="text-[10.5px] font-semibold tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tenantIds.length} {tenantIds.length === 1 ? 'seleccionada' : 'seleccionadas'}
                  </span>
                </div>
                {tenants.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {tenants.map((t) => {
                      const active = tenantIds.includes(t.id);
                      const disabled = tenants.length <= 1 && user?.role?.slug !== 'superadmin';
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleTenantId(t.id)}
                          className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 disabled:opacity-75"
                          style={{
                            backgroundColor: active
                              ? 'var(--md3-accent-container)'
                              : 'var(--bg-canvas)',
                            borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                            color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
                          }}
                        >
                          {active && <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />}
                          <span>{t.name}</span>
                          <span className="opacity-65 font-mono text-[10px]">({t.slug})</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="text"
                    disabled
                    value={user?.activeTenant?.name || 'FASTLINE'}
                    className="w-full h-10 rounded-xl border px-3 text-xs opacity-75"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                )}
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Teléfono / Celular</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="991460307"
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Correo electrónico *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="colaborador@empresa.com"
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Contacto de emergencia</label>
                <input
                  type="text"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="+51 999 111 222 (Familiar)"
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Fecha de cumpleaños</label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">
                  {isEditing ? 'Nueva contraseña (opcional)' : 'Contraseña de acceso *'}
                </label>
                <input
                  type="password"
                  required={!isEditing}
                  minLength={isEditing ? 0 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isEditing ? 'Dejar vacío para mantener' : 'Mínimo 8 caracteres'}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">PIN rápido (opcional)</label>
                <input
                  type="text"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="4–6 dígitos"
                  className="w-full h-10 rounded-xl border px-3 text-xs font-mono outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Role, Salary & Schedule */}
          <div
            className="rounded-3xl border p-4 space-y-3.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center"
                  style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                >
                  2
                </span>
                <span className="text-xs font-bold">Cargo, Remuneración & Horario</span>
              </div>
              <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                Asistencia y compensación mensual
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Cargo / Puesto</label>
                <input
                  type="text"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  placeholder="COORDINADOR"
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Área</label>
                <select
                  value={area}
                  onChange={(e) => setArea(e.target.value as 'CDS' | 'ADM' | 'VTAS')}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <option value="CDS">CDS (Operaciones / Técnicos)</option>
                  <option value="ADM">ADM (Administración)</option>
                  <option value="VTAS">VTAS (Ventas)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Salario base mensual (S/)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={baseSalary}
                  onChange={(e) => setBaseSalary(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs font-mono font-semibold outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Bono mensual (S/)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={monthlyBonus}
                  onChange={(e) => setMonthlyBonus(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs font-mono outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-semibold">Motivo del bono (opcional)</label>
                <input
                  type="text"
                  value={bonusReason}
                  onChange={(e) => setBonusReason(e.target.value)}
                  placeholder="Ej: Campo, Productividad"
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-semibold">Modalidad de trabajo</label>
                <select
                  value={workModality}
                  onChange={(e) => setWorkModality(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  {MODALITY_OPTIONS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Official Entry / Exit + Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-emerald-600" /> Hora ingreso oficial
                </label>
                <input
                  type="time"
                  value={entryTime}
                  onChange={(e) => setEntryTime(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-rose-500" /> Hora salida oficial
                </label>
                <input
                  type="time"
                  value={exitTime}
                  onChange={(e) => setExitTime(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pb-1">
                {[
                  ['08:00', '17:00'],
                  ['08:30', '17:30'],
                  ['09:00', '18:00'],
                ].map(([s, e]) => (
                  <button
                    key={`${s}-${e}`}
                    type="button"
                    onClick={() => applyShiftPreset(s, e)}
                    className="h-8 px-2.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer hover:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    {s} - {e}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Weekly Work Days */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold">
                  Días de trabajo semanal ({workDays.length} días)
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setWorkDays(['LUN', 'MAR', 'MIE', 'JUE', 'VIE'])}
                    className="px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    Lun - Vie (5d)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkDays(['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'])}
                    className="px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    Lun - Sáb (6d)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkDays(WEEK_DAYS.map((d) => d.key))}
                    className="px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    Todos (7d)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {WEEK_DAYS.map((d) => {
                  const active = workDays.includes(d.key);
                  const special = specialDays.find((s) => s.day === d.key);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={(e) => toggleDay(d.key, e.shiftKey)}
                      title="Clic: activar/desactivar · Shift + Clic: horario especial"
                      className="rounded-xl border py-2.5 px-1 text-center cursor-pointer transition-all"
                      style={{
                        borderColor: special
                          ? '#F59E0B'
                          : active
                            ? 'var(--brand-accent)'
                            : 'var(--border-subtle)',
                        backgroundColor: special
                          ? '#F59E0B'
                          : active
                            ? 'var(--brand-accent)'
                            : 'var(--bg-canvas)',
                        color: special || active ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      <div className="text-[11px] font-bold flex items-center justify-center gap-0.5">
                        {d.label}
                        {special && <Star className="w-2.5 h-2.5 fill-current" />}
                      </div>
                      <div className="text-[9.5px] opacity-85">
                        {special ? 'Especial' : active ? entryTime : 'Libre'}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                Tip: <strong>Clic</strong> para activar/desactivar · <strong>Shift + Clic</strong> para marcar un día con horario especial (ámbar).
              </p>

              {/* Special Days Assigned */}
              {specialDays.length > 0 && (
                <div
                  className="rounded-2xl border p-3 space-y-2"
                  style={{
                    borderColor: 'color-mix(in srgb, #F59E0B 45%, transparent)',
                    backgroundColor: 'color-mix(in srgb, #F59E0B 10%, transparent)',
                  }}
                >
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-700">
                    Horarios especiales asignados ({specialDays.length})
                  </div>
                  {specialDays.map((sd) => (
                    <div key={sd.day} className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold">
                        {sd.day}
                      </span>
                      <input
                        type="text"
                        value={sd.shift}
                        onChange={(e) =>
                          setSpecialDays((prev) =>
                            prev.map((x) => (x.day === sd.day ? { ...x, shift: e.target.value } : x)),
                          )
                        }
                        className="h-8 px-2.5 rounded-lg border text-xs bg-white/90 text-zinc-900"
                        placeholder="09:00 - 13:00"
                      />
                      <input
                        type="time"
                        value={sd.entryTime}
                        onChange={(e) =>
                          setSpecialDays((prev) =>
                            prev.map((x) =>
                              x.day === sd.day ? { ...x, entryTime: e.target.value } : x,
                            ),
                          )
                        }
                        className="h-8 px-2 rounded-lg border text-xs bg-white/90 text-zinc-900"
                      />
                      <button
                        type="button"
                        onClick={() => setSpecialDays((prev) => prev.filter((x) => x.day !== sd.day))}
                        className="text-amber-800 hover:opacity-70 cursor-pointer ml-auto"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Contract, Pension & System Role */}
          <div
            className="rounded-3xl border p-4 space-y-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center"
                  style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                >
                  3
                </span>
                <span className="text-xs font-bold">Expediente Laboral, Pensión & Rol</span>
              </div>
              <span className="text-[10.5px] font-semibold inline-flex items-center gap-1" style={{ color: 'var(--brand-accent)' }}>
                <Briefcase className="w-3 h-3" /> Normativa SBS / ONP
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Tipo de contrato</label>
                <select
                  value={contractType}
                  onChange={(e) => setContractType(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  {CONTRACT_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Fecha de ingreso</label>
                <input
                  type="date"
                  value={hireDate}
                  onChange={(e) => setHireDate(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Fin de contrato (alerta 15d)</label>
                <input
                  type="date"
                  value={contractEndDate}
                  onChange={(e) => setContractEndDate(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-semibold">Régimen de pensión (AFP / ONP)</label>
                <select
                  value={pensionRegime}
                  onChange={(e) => setPensionRegime(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  {PENSION_OPTIONS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Días vacaciones acum.</label>
                <input
                  type="number"
                  min={0}
                  value={vacationDays}
                  onChange={(e) => setVacationDays(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-semibold">Estado de la cuenta del colaborador</label>
                <select
                  value={accountStatus}
                  onChange={(e) =>
                    setAccountStatus(e.target.value as 'ACTIVE' | 'VACATION' | 'LICENSE' | 'INACTIVE')
                  }
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <option value="ACTIVE">Activo / En funciones</option>
                  <option value="VACATION">Vacaciones</option>
                  <option value="LICENSE">Licencia / Descanso</option>
                  <option value="INACTIVE">Inactivo / Baja</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Rol en el sistema *</label>
                <select
                  value={effectiveRoleId}
                  onChange={(e) => setRoleId(e.target.value)}
                  className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-5 rounded-full border text-xs font-semibold cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-10 px-6 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isEditing ? (
              <Pencil className="w-4 h-4" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'Guardando...'
                : isEditing
                  ? 'Guardar cambios'
                  : 'Crear colaborador'}
            </span>
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
