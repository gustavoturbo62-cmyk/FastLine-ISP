import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  ClipboardCheck,
  FileSignature,
  Loader2,
  Package,
  Plus,
  Router,
  Save,
  Trash2,
  User,
  UserCheck,
} from 'lucide-react';
import type {
  CustomerItem,
  InstallationChecklist,
  InstallationMaterial,
  InstallationRecordItem,
  InstallationStatus,
  ServiceItem,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { GlobalNumberField } from '../components/GlobalNumberField.js';
import { SignaturePad } from '../components/SignaturePad.js';
import {
  BarcodeScannerModal,
  type ScanTargetField,
} from '../components/BarcodeScannerModal.js';

const UNIT_OPTIONS = [
  { value: 'und', label: 'Unidad (und)' },
  { value: 'm', label: 'Metro (m)' },
  { value: 'cm', label: 'Centímetro (cm)' },
  { value: 'km', label: 'Kilómetro (km)' },
  { value: 'pza', label: 'Pieza (pza)' },
  { value: 'par', label: 'Par (par)' },
  { value: 'juego', label: 'Juego (jgo)' },
  { value: 'kit', label: 'Kit' },
  { value: 'rollo', label: 'Rollo' },
  { value: 'bobina', label: 'Bobina' },
  { value: 'tramo', label: 'Tramo' },
  { value: 'caja', label: 'Caja' },
  { value: 'bolsa', label: 'Bolsa' },
  { value: 'pqte', label: 'Paquete (pqte)' },
  { value: 'kg', label: 'Kilogramo (kg)' },
  { value: 'g', label: 'Gramo (g)' },
  { value: 'L', label: 'Litro (L)' },
  { value: 'ml', label: 'Mililitro (ml)' },
  { value: 'm2', label: 'Metro² (m²)' },
  { value: 'gal', label: 'Galón (gal)' },
] as const;

interface UserOption {
  id: string;
  fullName: string;
  email: string;
}

interface InstallationFormState {
  code: string;
  customerId: string;
  serviceId: string;
  technicianId: string;
  technicianName: string;
  status: InstallationStatus;
  installedAt: string;
  address: string;
  city: string;
  zone: string;
  coordinates: string;
  routerModel: string;
  routerSerial: string;
  opticalPowerDbm: string;
  vlanOrPppoe: string;
  materials: InstallationMaterial[];
  checklist: InstallationChecklist;
  customerSignature: string;
  technicianSignature: string;
  signedByName: string;
  signedByDocument: string;
  observations: string;
}

const DEFAULT_CHECKLIST: InstallationChecklist = {
  signalTested: false,
  speedTested: false,
  wifiConfigured: false,
  cablesLabeled: false,
  customerTrained: false,
};

const CHECKLIST_LABELS: ReadonlyArray<{ key: keyof InstallationChecklist; label: string }> = [
  { key: 'signalTested', label: 'Potencia y señal óptica verificadas' },
  { key: 'speedTested', label: 'Prueba de velocidad realizada' },
  { key: 'wifiConfigured', label: 'Red Wi-Fi configurada y entregada' },
  { key: 'cablesLabeled', label: 'Cableado ordenado y etiquetado' },
  { key: 'customerTrained', label: 'Cliente orientado sobre el servicio' },
];

function todayInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toDateInputValue(iso?: string): string {
  if (!iso) return todayInputValue();
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return todayInputValue();
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DRAFT_STORAGE_KEY = 'fastline.installation.new_draft';

function makeEmptyForm(currentUser?: { id: string; fullName: string } | null): InstallationFormState {
  return {
    code: '',
    customerId: '',
    serviceId: '',
    technicianId: currentUser?.id ?? '',
    technicianName: currentUser?.fullName ?? '',
    status: 'DRAFT',
    installedAt: todayInputValue(),
    address: '',
    city: '',
    zone: '',
    coordinates: '',
    routerModel: '',
    routerSerial: '',
    opticalPowerDbm: '',
    vlanOrPppoe: '',
    materials: [],
    checklist: { ...DEFAULT_CHECKLIST },
    customerSignature: '',
    technicianSignature: '',
    signedByName: '',
    signedByDocument: '',
    observations: '',
  };
}

export function InstallationEditorPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const canListUsers = hasPermission('users.manage');
  const { showToast } = useToast();
  const isEditing = Boolean(id);
  const backPath = user?.role.slug === 'technician' ? '/technician' : '/installations';

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [recordCode, setRecordCode] = useState<string | null>(null);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [form, setForm] = useState<InstallationFormState>(() => makeEmptyForm(user));
  const [newMat, setNewMat] = useState({ name: '', quantity: 1, unit: 'und', serial: '' });
  const [newEquip, setNewEquip] = useState({ name: '', brand: '', mac: '', serial: '', quantity: 1 });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerDefaultTarget, setScannerDefaultTarget] = useState<ScanTargetField>('equip_serial');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const reqs: Promise<unknown>[] = [
      apiFetch<CustomerItem[]>('/admin/api/v1/customers?limit=200'),
      apiFetch<ServiceItem[]>('/admin/api/v1/services'),
      canListUsers
        ? apiFetch<UserOption[]>('/admin/api/v1/users')
        : Promise.resolve({
            ok: true,
            data: user ? [{ id: user.id, fullName: user.fullName, email: user.email }] : [],
          }),
    ];
    if (id) {
      reqs.push(apiFetch<InstallationRecordItem>(`/admin/api/v1/installations/${id}`));
    }

    void Promise.all(reqs).then((results) => {
      if (cancelled) return;
      const custRes = results[0] as Awaited<ReturnType<typeof apiFetch<CustomerItem[]>>>;
      const srvRes = results[1] as Awaited<ReturnType<typeof apiFetch<ServiceItem[]>>>;
      const usrRes = results[2] as Awaited<ReturnType<typeof apiFetch<UserOption[]>>>;
      const recRes = results[3] as
        | Awaited<ReturnType<typeof apiFetch<InstallationRecordItem>>>
        | undefined;

      if (custRes.ok) setCustomers(custRes.data);
      if (srvRes.ok) setServices(srvRes.data);
      if (usrRes.ok) setUsers(usrRes.data);

      if (id && recRes) {
        if (!recRes.ok) {
          showToast({
            variant: 'error',
            title: 'No se pudo cargar el acta',
            description: recRes.error.message,
          });
          navigate(backPath, { replace: true });
          return;
        }
        const item = recRes.data;
        setRecordCode(item.code ?? null);
        // Auto-fill current technician when opening an unassigned acta
        const autoTechId = item.technicianId ?? (!item.technicianName ? (user?.id ?? '') : '');
        const autoTechName =
          item.technicianName ??
          item.technician?.fullName ??
          (!item.technicianId ? (user?.fullName ?? '') : '');
        setForm({
          code: item.code ?? '',
          customerId: item.customerId,
          serviceId: item.serviceId ?? '',
          technicianId: autoTechId,
          technicianName: autoTechName,
          status: item.status,
          installedAt: toDateInputValue(item.installedAt),
          address: item.address ?? '',
          city: item.city ?? '',
          zone: item.zone ?? '',
          coordinates: item.coordinates ?? '',
          routerModel: item.routerModel ?? '',
          routerSerial: item.routerSerial ?? '',
          opticalPowerDbm: item.opticalPowerDbm ?? '',
          vlanOrPppoe: item.vlanOrPppoe ?? '',
          materials: Array.isArray(item.materials) ? [...item.materials] : [],
          checklist: item.checklist ? { ...item.checklist } : { ...DEFAULT_CHECKLIST },
          customerSignature: item.customerSignature ?? '',
          technicianSignature: item.technicianSignature ?? '',
          signedByName: item.signedByName ?? '',
          signedByDocument: item.signedByDocument ?? '',
          observations: item.observations ?? '',
        });
      }

      if (!id) {
        try {
          const rawDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft) as Partial<InstallationFormState>;
            setForm((prev) => ({
              ...prev,
              ...parsed,
              technicianId: parsed.technicianId || user?.id || prev.technicianId,
              technicianName: parsed.technicianName || user?.fullName || prev.technicianName,
            }));
            setHasRestoredDraft(true);
          } else if (user) {
            setForm((prev) => ({
              ...prev,
              technicianId: prev.technicianId || user.id,
              technicianName: prev.technicianName || user.fullName,
            }));
          }
        } catch {
          // ignore corrupted local draft
        }
      }

      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id, navigate, showToast, user]);

  // Persist unsaved new acta locally as draft
  useEffect(() => {
    if (isEditing || loading) return;
    try {
      const hasContent = Boolean(
        form.customerId ||
          form.address ||
          form.routerModel ||
          form.routerSerial ||
          form.observations ||
          form.materials.length > 0 ||
          form.customerSignature,
      );
      if (hasContent) {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [form, isEditing, loading]);

  function handleDiscardDraft() {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setHasRestoredDraft(false);
    setForm(makeEmptyForm(user));
  }

  function handleAssignSelf() {
    if (!user) return;
    setForm((prev) => ({
      ...prev,
      technicianId: user.id,
      technicianName: user.fullName,
    }));
  }

  function handleCustomerChange(customerId: string) {
    const cust = customers.find((c) => c.id === customerId);
    setForm((prev) => ({
      ...prev,
      customerId,
      serviceId: prev.serviceId || cust?.serviceId || '',
      address: prev.address || cust?.address || '',
      city: prev.city || cust?.city || '',
      zone: prev.zone || cust?.zone || '',
      signedByName: prev.signedByName || cust?.fullName || '',
      signedByDocument: prev.signedByDocument || cust?.documentNumber || '',
    }));
  }

  function handleTechnicianSelect(technicianId: string) {
    const tech = users.find((u) => u.id === technicianId);
    setForm((prev) => ({
      ...prev,
      technicianId,
      technicianName: tech ? tech.fullName : prev.technicianName,
    }));
  }

  function handleAddMaterial() {
    const name = newMat.name.trim();
    const qty = Number(newMat.quantity);
    if (!name) {
      showToast({
        variant: 'info',
        title: 'Ingresa el nombre del material',
        description: 'Escribe el material antes de pulsar Agregar.',
      });
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) return;
    setForm((prev) => ({
      ...prev,
      materials: [
        ...prev.materials,
        {
          kind: 'material',
          name,
          quantity: qty,
          unit: newMat.unit || 'und',
          serial: newMat.serial.trim() || null,
        },
      ],
    }));
    setNewMat({ name: '', quantity: 1, unit: 'und', serial: '' });
    showToast({ variant: 'success', title: `Material agregado: ${name}` });
  }

  function handleAddEquipment() {
    const name = newEquip.name.trim();
    const qty = Number(newEquip.quantity);
    if (!name) {
      showToast({
        variant: 'info',
        title: 'Ingresa el nombre del equipo',
        description: 'Ej. ONU, Router Wi-Fi, etc.',
      });
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) return;
    setForm((prev) => ({
      ...prev,
      materials: [
        ...prev.materials,
        {
          kind: 'equipment',
          name,
          brand: newEquip.brand.trim() || null,
          mac: newEquip.mac.trim() || null,
          serial: newEquip.serial.trim() || null,
          quantity: qty,
          unit: 'und',
        },
      ],
    }));
    setNewEquip({ name: '', brand: '', mac: '', serial: '', quantity: 1 });
    showToast({ variant: 'success', title: `Equipo agregado: ${name}` });
  }

  function handleScanAssign(target: ScanTargetField, value: string) {
    if (target === 'material_name') {
      setNewMat((p) => ({ ...p, name: value }));
    } else if (target === 'material_serial') {
      setNewMat((p) => ({ ...p, serial: value }));
    } else if (target === 'equip_name') {
      setNewEquip((p) => ({ ...p, name: value }));
    } else if (target === 'equip_brand') {
      setNewEquip((p) => ({ ...p, brand: value }));
    } else if (target === 'equip_mac') {
      setNewEquip((p) => ({ ...p, mac: value }));
    } else if (target === 'equip_serial') {
      setNewEquip((p) => ({ ...p, serial: value }));
    } else if (target === 'router_serial') {
      setForm((p) => ({ ...p, routerSerial: value }));
    }
    showToast({ variant: 'success', title: 'Código escaneado asignado' });
  }

  function handleRemoveMaterial(index: number) {
    setForm((prev) => ({
      ...prev,
      materials: prev.materials.filter((_, i) => i !== index),
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!form.customerId) {
      setFormError('Debes seleccionar un cliente.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        code: form.code.trim() || null,
        customerId: form.customerId,
        serviceId: form.serviceId || null,
        technicianId: form.technicianId || null,
        technicianName: form.technicianName.trim() || null,
        status: form.status,
        installedAt: form.installedAt || todayInputValue(),
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        zone: form.zone.trim() || null,
        coordinates: form.coordinates.trim() || null,
        routerModel: form.routerModel.trim() || null,
        routerSerial: form.routerSerial.trim() || null,
        opticalPowerDbm: form.opticalPowerDbm.trim() || null,
        vlanOrPppoe: form.vlanOrPppoe.trim() || null,
        materials: form.materials,
        checklist: form.checklist,
        customerSignature: form.customerSignature || null,
        technicianSignature: form.technicianSignature || null,
        signedByName: form.signedByName.trim() || null,
        signedByDocument: form.signedByDocument.trim() || null,
        observations: form.observations.trim() || null,
      };

      const res = isEditing
        ? await apiFetch<InstallationRecordItem>(`/admin/api/v1/installations/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<InstallationRecordItem>('/admin/api/v1/installations', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (!res.ok) {
        setFormError(res.error.message);
        return;
      }

      if (!isEditing) {
        try {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch {
          // ignore
        }
      }

      showToast({
        variant: 'success',
        title: isEditing ? 'Acta actualizada' : 'Acta de instalación creada',
        description: `${res.data.code ?? 'ACTA'} · ${res.data.customer.fullName}`,
      });
      navigate(backPath, { replace: true });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin opacity-60" />
      </div>
    );
  }

  return (
    <div className="w-full pb-20 md:pb-6">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-4xl mx-auto space-y-5"
      >
        {/* Minimal inline title row (not a sticky chrome header) */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight truncate">
              {isEditing ? `Editar acta ${recordCode ?? ''}` : 'Nueva acta de instalación'}
            </h1>
            <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Completa los datos del cliente, equipo técnico, materiales y firmas de conformidad.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(backPath)}
            title="Volver a actas"
            aria-label="Volver a actas"
            className="h-9 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Volver</span>
          </button>
        </div>

        {hasRestoredDraft && !isEditing && (
          <div
            className="rounded-2xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 flex-wrap"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand-accent) 30%, transparent)',
              backgroundColor: 'color-mix(in srgb, var(--brand-accent) 8%, transparent)',
            }}
          >
            <span>Se recuperó un borrador local no guardado.</span>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="font-semibold underline cursor-pointer"
              style={{ color: 'var(--brand-danger)' }}
            >
              Descartar borrador
            </button>
          </div>
        )}

        {formError && (
          <div
            className="rounded-2xl border px-4 py-3 text-xs"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
              backgroundColor: 'var(--md3-danger-container)',
              color: 'var(--brand-danger)',
            }}
          >
            {formError}
          </div>
        )}

        {/* Section 1: General */}
        <section
          className="rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
            style={{ color: 'var(--text-muted)' }}
          >
            <User className="w-3.5 h-3.5" />
            <span>Datos generales</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="text-xs font-medium block">Cliente *</label>
              <select
                required
                value={form.customerId}
                onChange={(e) => handleCustomerChange(e.target.value)}
                className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Selecciona un cliente...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} {c.documentNumber ? `(${c.documentNumber})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium block">Servicio / Plan</label>
              <select
                value={form.serviceId}
                onChange={(e) => setForm((p) => ({ ...p, serviceId: e.target.value }))}
                className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Sin plan específico</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium block">Estado</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as InstallationStatus }))
                }
                className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="DRAFT">Borrador (pendiente de guardar / completar)</option>
                <option value="SCHEDULED">Programado (prerellenado listo para instalación)</option>
                <option value="INSTALLED">Instalado (firmado y completado)</option>
                <option value="CANCELLED">Cancelada</option>
              </select>
            </div>

            <GlobalInputField
              label="Fecha de instalación"
              type="date"
              value={form.installedAt}
              onChange={(v) => setForm((p) => ({ ...p, installedAt: v }))}
            />

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium block">Técnico del sistema</label>
                {user && form.technicianId !== user.id && (
                  <button
                    type="button"
                    onClick={handleAssignSelf}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer hover:underline"
                    style={{ color: 'var(--brand-accent)' }}
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>Asignarme a mí</span>
                  </button>
                )}
              </div>
              <select
                value={form.technicianId}
                onChange={(e) => handleTechnicianSelect(e.target.value)}
                className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Externo / Otro</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
            </div>

            <GlobalInputField
              label="Nombre del técnico (impresión)"
              placeholder="Ej. Juan Pérez"
              value={form.technicianName}
              onChange={(v) => setForm((p) => ({ ...p, technicianName: v }))}
            />

            <GlobalInputField
              label="Código (opcional)"
              placeholder="Auto: ACT-0001"
              value={form.code}
              onChange={(v) => setForm((p) => ({ ...p, code: v }))}
            />
          </div>
        </section>

        {/* Section 2: Location & Technical */}
        <section
          className="rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
            style={{ color: 'var(--text-muted)' }}
          >
            <Router className="w-3.5 h-3.5" />
            <span>Ubicación y datos técnicos</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <GlobalInputField
                label="Dirección de instalación"
                placeholder="Calle, número, referencia..."
                value={form.address}
                onChange={(v) => setForm((p) => ({ ...p, address: v }))}
              />
            </div>
            <GlobalInputField
              label="Ciudad"
              value={form.city}
              onChange={(v) => setForm((p) => ({ ...p, city: v }))}
            />
            <GlobalInputField
              label="Zona / Sector"
              value={form.zone}
              onChange={(v) => setForm((p) => ({ ...p, zone: v }))}
            />
            <GlobalInputField
              label="Coordenadas GPS"
              placeholder="-12.0464, -77.0428"
              value={form.coordinates}
              onChange={(v) => setForm((p) => ({ ...p, coordinates: v }))}
            />
            <GlobalInputField
              label="Modelo ONU / ONT / Router"
              placeholder="Ej. Huawei EG8145V5"
              value={form.routerModel}
              onChange={(v) => setForm((p) => ({ ...p, routerModel: v }))}
            />
            <GlobalInputField
              label="Serie / MAC / PON"
              placeholder="Ej. HWTC1234ABCD"
              value={form.routerSerial}
              onChange={(v) => setForm((p) => ({ ...p, routerSerial: v }))}
            />
            <GlobalInputField
              label="Potencia óptica (dBm)"
              placeholder="Ej. -18.5 dBm"
              value={form.opticalPowerDbm}
              onChange={(v) => setForm((p) => ({ ...p, opticalPowerDbm: v }))}
            />
            <GlobalInputField
              label="VLAN / Usuario PPPoE / IP"
              placeholder="Ej. VLAN 210 / user123"
              value={form.vlanOrPppoe}
              onChange={(v) => setForm((p) => ({ ...p, vlanOrPppoe: v }))}
            />
          </div>
        </section>

        {/* Section 3A: Materiales utilizados (wider Material, compact Cantidad, camera scanner) */}
        <section
          className="rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
              style={{ color: 'var(--text-muted)' }}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Materiales utilizados</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setScannerDefaultTarget('material_name');
                setScannerOpen(true);
              }}
              title="Escanear código de barra con cámara"
              aria-label="Escanear código de material"
              className="w-9 h-9 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 hover:border-[var(--brand-accent)] shrink-0"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1 min-w-0">
              <GlobalInputField
                label="Material"
                placeholder="Ej. Cable drop fibra, conector verde CAPC, grapa..."
                value={newMat.name}
                onChange={(v) => setNewMat((p) => ({ ...p, name: v }))}
              />
            </div>
            <div className="w-full md:w-[155px] shrink-0">
              <GlobalNumberField
                label="Cantidad"
                value={newMat.quantity}
                onChange={(v) => setNewMat((p) => ({ ...p, quantity: v }))}
                min={1}
                max={99999}
                step={1}
                unit={newMat.unit}
              />
            </div>
            <div className="w-full md:w-[150px] shrink-0 space-y-1">
              <label className="text-xs font-medium block">Unidad</label>
              <select
                value={newMat.unit}
                onChange={(e) => setNewMat((p) => ({ ...p, unit: e.target.value }))}
                className="w-full h-10 rounded-full border px-3 text-xs outline-none cursor-pointer"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleAddMaterial}
              className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 shrink-0"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar</span>
            </button>
          </div>

          {(() => {
            const materialEntries = form.materials
              .map((m, idx) => ({ item: m, idx }))
              .filter(({ item }) => (item.kind ?? 'material') === 'material');
            if (materialEntries.length === 0) return null;
            return (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between px-1">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Agregados ({materialEntries.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {materialEntries.map(({ item: m, idx }) => {
                    const unitMeta = UNIT_OPTIONS.find((u) => u.value === m.unit);
                    const unitLabel = unitMeta?.label ?? m.unit ?? 'und';
                    return (
                      <div
                        key={`mat-${m.name}-${idx}`}
                        className="rounded-2xl border p-3.5 flex items-start gap-3 transition-colors"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <div
                          className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--md3-accent-container)',
                            color: 'var(--brand-accent)',
                          }}
                        >
                          <Package className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className="text-sm font-semibold leading-snug break-words"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {m.name}
                            </p>
                            <button
                              type="button"
                              onClick={() => handleRemoveMaterial(idx)}
                              title="Quitar material"
                              aria-label={`Quitar ${m.name}`}
                              className="px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-80 shrink-0"
                              style={{
                                backgroundColor: 'color-mix(in srgb, var(--brand-danger) 10%, transparent)',
                                color: 'var(--brand-danger)',
                              }}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Quitar</span>
                            </button>
                          </div>
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                border: '1px solid var(--border-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <span>Cantidad:</span>
                              <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>
                                {m.quantity}
                              </strong>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                border: '1px solid var(--border-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <span>Unidad:</span>
                              <strong style={{ color: 'var(--text-primary)' }}>{unitLabel}</strong>
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </section>

        {/* Section 3B: Equipos utilizados (wider Equipo, compact Cantidad, camera scanner) */}
        <section
          className="rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
              style={{ color: 'var(--text-muted)' }}
            >
              <Router className="w-3.5 h-3.5" />
              <span>Equipos utilizados</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setScannerDefaultTarget('equip_serial');
                setScannerOpen(true);
              }}
              title="Escanear código de barra del equipo con cámara"
              aria-label="Escanear código de equipo"
              className="w-9 h-9 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all active:scale-90 hover:border-[var(--brand-accent)] shrink-0"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1 min-w-0">
              <GlobalInputField
                label="Equipo"
                placeholder="Ej. ONU / ONT / Router Wi-Fi"
                value={newEquip.name}
                onChange={(v) => setNewEquip((p) => ({ ...p, name: v }))}
              />
            </div>
            <div className="w-full md:w-[190px] shrink-0">
              <GlobalInputField
                label="Marca"
                placeholder="Ej. Huawei"
                value={newEquip.brand}
                onChange={(v) => setNewEquip((p) => ({ ...p, brand: v }))}
              />
            </div>
            <div className="w-full md:w-[155px] shrink-0">
              <GlobalNumberField
                label="Cantidad"
                value={newEquip.quantity}
                onChange={(v) => setNewEquip((p) => ({ ...p, quantity: v }))}
                min={1}
                max={999}
                step={1}
                unit="und"
              />
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1 min-w-0">
              <GlobalInputField
                label="MAC"
                placeholder="Ej. 806036A12FE7"
                value={newEquip.mac}
                onChange={(v) => setNewEquip((p) => ({ ...p, mac: v }))}
              />
            </div>
            <div className="flex-1 min-w-0">
              <GlobalInputField
                label="Serie (SN)"
                placeholder="Ej. 48575443E1545B7"
                value={newEquip.serial}
                onChange={(v) => setNewEquip((p) => ({ ...p, serial: v }))}
              />
            </div>
            <button
              type="button"
              onClick={handleAddEquipment}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 shrink-0"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar equipo</span>
            </button>
          </div>

          {(() => {
            const equipEntries = form.materials
              .map((m, idx) => ({ item: m, idx }))
              .filter(({ item }) => item.kind === 'equipment');
            if (equipEntries.length === 0) return null;
            return (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between px-1">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Equipos agregados ({equipEntries.length})
                  </span>
                </div>
                <div className="space-y-2.5">
                  {equipEntries.map(({ item: m, idx }) => (
                    <div
                      key={`eq-${m.name}-${idx}`}
                      className="rounded-2xl border p-3.5 space-y-3"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: 'var(--md3-accent-container)',
                              color: 'var(--brand-accent)',
                            }}
                          >
                            <Router className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p
                              className="text-sm font-semibold leading-snug break-words"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {m.name}
                            </p>
                            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              Equipo asignado
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold font-mono"
                            style={{
                              backgroundColor: 'var(--md3-accent-container)',
                              color: 'var(--brand-accent)',
                            }}
                          >
                            ×{m.quantity} und
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveMaterial(idx)}
                            title="Quitar equipo"
                            aria-label={`Quitar ${m.name}`}
                            className="px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-80"
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--brand-danger) 10%, transparent)',
                              color: 'var(--brand-danger)',
                            }}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Quitar</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div
                          className="rounded-xl border px-3 py-2"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                          }}
                        >
                          <span
                            className="block text-[10px] font-semibold uppercase tracking-wide"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            Marca
                          </span>
                          <span
                            className="block text-xs font-medium mt-0.5 truncate"
                            style={{ color: m.brand ? 'var(--text-primary)' : 'var(--text-muted)' }}
                          >
                            {m.brand || '—'}
                          </span>
                        </div>
                        <div
                          className="rounded-xl border px-3 py-2"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                          }}
                        >
                          <span
                            className="block text-[10px] font-semibold uppercase tracking-wide"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            MAC
                          </span>
                          <span
                            className="block text-xs font-mono font-medium mt-0.5 truncate"
                            style={{ color: m.mac ? 'var(--text-primary)' : 'var(--text-muted)' }}
                          >
                            {m.mac || '—'}
                          </span>
                        </div>
                        <div
                          className="rounded-xl border px-3 py-2"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                          }}
                        >
                          <span
                            className="block text-[10px] font-semibold uppercase tracking-wide"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            Serie (SN)
                          </span>
                          <span
                            className="block text-xs font-mono font-medium mt-0.5 truncate"
                            style={{ color: m.serial ? 'var(--text-primary)' : 'var(--text-muted)' }}
                          >
                            {m.serial || '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </section>

        {/* Section 4: Checklist */}
        <section
          className="rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
            style={{ color: 'var(--text-muted)' }}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Lista de verificación técnica</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CHECKLIST_LABELS.map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer select-none"
                style={{
                  borderColor: form.checklist[item.key]
                    ? 'color-mix(in srgb, var(--brand-accent) 45%, transparent)'
                    : 'var(--border-subtle)',
                  backgroundColor: form.checklist[item.key]
                    ? 'color-mix(in srgb, var(--brand-accent) 10%, transparent)'
                    : 'var(--bg-canvas)',
                }}
              >
                <input
                  type="checkbox"
                  checked={form.checklist[item.key]}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      checklist: { ...p.checklist, [item.key]: e.target.checked },
                    }))
                  }
                  className="accent-[var(--brand-accent)]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </section>

        {/* Section 5: Signatures & Observations */}
        <section
          className="rounded-3xl border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
            style={{ color: 'var(--text-muted)' }}
          >
            <FileSignature className="w-3.5 h-3.5" />
            <span>Conformidad y firmas digitales</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <GlobalInputField
              label="Nombre de quien recibe"
              value={form.signedByName}
              onChange={(v) => setForm((p) => ({ ...p, signedByName: v }))}
            />
            <GlobalInputField
              label="Documento de identidad"
              value={form.signedByDocument}
              onChange={(v) => setForm((p) => ({ ...p, signedByDocument: v }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SignaturePad
              label="Firma del cliente"
              value={form.customerSignature}
              onChange={(v) => setForm((p) => ({ ...p, customerSignature: v }))}
            />
            <SignaturePad
              label="Firma del técnico"
              value={form.technicianSignature}
              onChange={(v) => setForm((p) => ({ ...p, technicianSignature: v }))}
            />
          </div>

          {form.customerSignature && form.status !== 'INSTALLED' && form.status !== 'COMPLETED' && (
            <div
              className="rounded-2xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 flex-wrap"
              style={{
                borderColor: 'color-mix(in srgb, var(--brand-accent) 32%, transparent)',
                backgroundColor: 'color-mix(in srgb, var(--brand-accent) 8%, transparent)',
              }}
            >
              <span>Firma del cliente registrada. ¿Deseas marcar esta acta como instalada?</span>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, status: 'INSTALLED' }))}
                className="px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-accent)',
                  color: '#FFFFFF',
                }}
              >
                Marcar como Instalado
              </button>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium block">Observaciones</label>
            <textarea
              rows={3}
              value={form.observations}
              onChange={(e) => setForm((p) => ({ ...p, observations: e.target.value }))}
              placeholder="Notas adicionales de la instalación..."
              className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none resize-y"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </section>

        {/* Bottom action bar */}
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => navigate(backPath)}
            className="h-11 px-5 rounded-full border text-xs font-medium cursor-pointer hover:border-[var(--border-strong)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-11 px-6 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Save className="w-4 h-4" />
            <span>{submitting ? 'Guardando...' : isEditing ? 'Guardar cambios' : 'Crear acta'}</span>
          </button>
        </div>
      </form>

      <BarcodeScannerModal
        open={scannerOpen}
        defaultTarget={scannerDefaultTarget}
        onClose={() => setScannerOpen(false)}
        onAssign={handleScanAssign}
      />
    </div>
  );
}
