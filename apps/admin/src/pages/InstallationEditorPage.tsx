import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ClipboardCheck,
  FileSignature,
  Loader2,
  MapPin,
  Package,
  Plus,
  Router,
  Save,
  Search,
  Trash2,
  User,
  UserCheck,
  X,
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
import {
  AddressMapPickerModal,
  type PickedLocation,
} from '../components/AddressMapPickerModal.js';

interface SmartOltDeviceLite {
  id: string;
  name: string;
  kind?: string;
  slug?: string;
}

interface SmartOltOnuLite {
  externalId: string;
  sn: string;
  name: string;
  dni?: string;
  oltName?: string;
  board?: string;
  port?: string;
  zone?: string;
  vlan?: string;
  rxPower?: string;
  status?: string;
}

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
  const [mapPickerOpen, setMapPickerOpen] = useState(false);

  // SmartOLT search state (loaded lazily on demand)
  const [oltOpen, setOltOpen] = useState(false);
  const [oltQuery, setOltQuery] = useState('');
  const [oltLoading, setOltLoading] = useState(false);
  const [oltError, setOltError] = useState<string | null>(null);
  const [oltOnus, setOltOnus] = useState<SmartOltOnuLite[]>([]);
  const [oltLoaded, setOltLoaded] = useState(false);

  // Signer picker search state
  const [signerQuery, setSignerQuery] = useState('');

  // Searchable customer picker modal (fixes Android WebView/APK native select issues)
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');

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
    }
    showToast({ variant: 'success', title: 'Código escaneado asignado' });
  }

  async function loadOltOnus() {
    if (oltLoaded || oltLoading) return;
    setOltLoading(true);
    setOltError(null);
    try {
      const devRes = await apiFetch<SmartOltDeviceLite[] | { devices?: SmartOltDeviceLite[] }>(
        '/admin/api/v1/network/devices',
      );
      if (!devRes.ok) {
        setOltError(devRes.error.message);
        return;
      }
      const rawDevices = Array.isArray(devRes.data)
        ? devRes.data
        : Array.isArray(devRes.data?.devices)
          ? devRes.data.devices
          : [];
      const smartOltDev = rawDevices.find((d) => {
        const key = `${d.kind || ''} ${d.slug || ''} ${d.name || ''}`.toLowerCase();
        return key.includes('smartolt') || key.includes('olt');
      });
      if (!smartOltDev) {
        setOltError('No hay conexión SmartOLT configurada en Red.');
        return;
      }
      const onuRes = await apiFetch<{ onus?: SmartOltOnuLite[] }>(
        `/admin/api/v1/network/smartolt/${smartOltDev.id}/onus`,
      );
      if (!onuRes.ok) {
        setOltError(onuRes.error.message);
        return;
      }
      setOltOnus(Array.isArray(onuRes.data?.onus) ? onuRes.data.onus : []);
      setOltLoaded(true);
    } finally {
      setOltLoading(false);
    }
  }

  function handleSelectOltOnu(onu: SmartOltOnuLite) {
    setForm((prev) => ({
      ...prev,
      opticalPowerDbm: onu.rxPower || prev.opticalPowerDbm,
      vlanOrPppoe: onu.vlan ? `VLAN ${onu.vlan}` : prev.vlanOrPppoe,
      zone: prev.zone || onu.zone || '',
      routerSerial: onu.sn || prev.routerSerial,
    }));
    if (onu.sn) {
      setNewEquip((prev) => ({
        ...prev,
        serial: onu.sn,
        name: prev.name || 'ONU / ONT',
      }));
    }
    setOltOpen(false);
    setOltQuery('');
    showToast({
      variant: 'success',
      title: 'Datos OLT aplicados',
      description: `${onu.name}${onu.rxPower ? ` · ${onu.rxPower}` : ''}${onu.vlan ? ` · VLAN ${onu.vlan}` : ''}`,
    });
  }

  function handlePickLocation(loc: PickedLocation) {
    setForm((prev) => ({
      ...prev,
      address: loc.address || prev.address,
      city: loc.city || prev.city,
      zone: loc.zone || prev.zone,
      coordinates: loc.coordinates || prev.coordinates,
    }));
    setMapPickerOpen(false);
    showToast({
      variant: 'success',
      title: 'Ubicación actualizada desde el mapa',
      description: loc.address || loc.coordinates,
    });
  }

  const selectedCustomer = customers.find((c) => c.id === form.customerId) ?? null;
  const signerCandidates = (() => {
    if (!selectedCustomer) return [];
    const list: Array<{ role: string; name: string; doc: string }> = [
      {
        role: 'Cliente',
        name: selectedCustomer.fullName,
        doc: selectedCustomer.documentNumber || '',
      },
    ];
    const anyCust = selectedCustomer as unknown as {
      legalRepName?: string | null;
      legalRepDocument?: string | null;
    };
    if (anyCust.legalRepName?.trim()) {
      list.push({
        role: 'Representante legal',
        name: anyCust.legalRepName.trim(),
        doc: anyCust.legalRepDocument?.trim() || '',
      });
    }
    const q = signerQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) => s.name.toLowerCase().includes(q) || s.doc.toLowerCase().includes(q) || s.role.toLowerCase().includes(q),
    );
  })();

  const filteredOltOnus = (() => {
    const q = oltQuery.trim().toLowerCase();
    if (!q) return oltOnus.slice(0, 12);
    return oltOnus
      .filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          o.sn.toLowerCase().includes(q) ||
          (o.dni || '').toLowerCase().includes(q) ||
          (o.vlan || '').toLowerCase().includes(q) ||
          (o.zone || '').toLowerCase().includes(q),
      )
      .slice(0, 20);
  })();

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
        {/* Sticky MD3 header row with correlative badge */}
        <div
          className="sticky top-0 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-3 pb-3 border-b flex items-center justify-between gap-3 backdrop-blur-xl"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 88%, transparent)',
          }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight truncate">
                {isEditing ? 'Editar acta de instalación' : 'Nueva acta de instalación'}
              </h1>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono tabular-nums shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                {recordCode || form.code || 'Correlativo automático'}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              Completa los datos del cliente, ubicación, OLT, equipos, materiales y firmas de conformidad.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(backPath)}
            title="Volver a actas"
            aria-label="Volver a actas"
            className="h-10 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-all active:scale-95 shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <ArrowLeft className="w-4 h-4" />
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

        {/* Section 1: General (MD3) */}
        <section
          className="rounded-[28px] border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--shadow-sm)',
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
              <button
                type="button"
                onClick={() => {
                  setCustomerQuery('');
                  setCustomerPickerOpen(true);
                }}
                className="w-full h-11 rounded-2xl border px-3.5 text-sm flex items-center justify-between gap-2 text-left cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.99]"
                style={{
                  borderColor: form.customerId ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: selectedCustomer ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                <span className="truncate min-w-0 flex-1">
                  {selectedCustomer
                    ? `${selectedCustomer.fullName}${selectedCustomer.documentNumber ? ` (${selectedCustomer.documentNumber})` : ''}`
                    : 'Buscar y seleccionar cliente...'}
                </span>
                <ChevronDown className="w-4 h-4 shrink-0 opacity-60" />
              </button>
              <input
                type="text"
                tabIndex={-1}
                aria-hidden="true"
                required
                value={form.customerId}
                onChange={() => {}}
                className="sr-only"
              />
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
          </div>
        </section>

        {/* Section 2: Location & Technical (MD3 with Map Picker & OLT Search) */}
        <section
          className="rounded-[28px] border p-5 sm:p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
              style={{ color: 'var(--brand-accent)' }}
            >
              <Router className="w-3.5 h-3.5" />
              <span>Ubicación y datos técnicos</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMapPickerOpen(true)}
                className="h-8 px-3.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all hover:brightness-105"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{form.coordinates ? 'Cambiar pin' : 'Ubicar en mapa'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !oltOpen;
                  setOltOpen(next);
                  if (next) void loadOltOnus();
                }}
                className="h-8 px-3.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                style={{
                  borderColor: oltOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  backgroundColor: oltOpen ? 'var(--md3-accent-container)' : 'var(--bg-surface)',
                  color: oltOpen ? 'var(--brand-accent)' : 'var(--text-primary)',
                }}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Buscar en OLT</span>
              </button>
            </div>
          </div>

          {oltOpen && (
            <div
              className="rounded-2xl border p-3.5 space-y-2.5"
              style={{
                borderColor: 'color-mix(in srgb, var(--brand-accent) 30%, transparent)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={oltQuery}
                  onChange={(e) => setOltQuery(e.target.value)}
                  placeholder="Buscar ONU por nombre, DNI, serie SN, VLAN o zona..."
                  className="w-full h-9 pl-9 pr-3 rounded-full border text-xs outline-none focus:border-[var(--brand-accent)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {oltLoading ? (
                <div className="py-4 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Consultando SmartOLT...</span>
                </div>
              ) : oltError ? (
                <div className="text-xs px-1" style={{ color: 'var(--brand-danger)' }}>
                  {oltError}
                </div>
              ) : filteredOltOnus.length === 0 ? (
                <div className="text-xs px-1 py-2 text-center" style={{ color: 'var(--text-muted)' }}>
                  No se encontraron ONUs coincidentes.
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto space-y-1.5">
                  {filteredOltOnus.map((onu) => (
                    <button
                      key={onu.externalId || onu.sn}
                      type="button"
                      onClick={() => handleSelectOltOnu(onu)}
                      className="w-full rounded-xl border px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{onu.name}</div>
                        <div className="text-[10.5px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                          SN: {onu.sn || '—'}
                          {onu.vlan ? ` · VLAN ${onu.vlan}` : ''}
                          {onu.zone ? ` · ${onu.zone}` : ''}
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10.5px] font-bold font-mono shrink-0"
                        style={{
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        {onu.rxPower || onu.status || 'Seleccionar'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <GlobalInputField
                label="Dirección de instalación"
                placeholder="Calle, número, referencia... o usa «Ubicar en mapa»"
                value={form.address}
                onChange={(v) => setForm((p) => ({ ...p, address: v }))}
              />
            </div>
            <GlobalInputField
              label="Ciudad"
              placeholder="Ej. Carabayllo"
              value={form.city}
              onChange={(v) => setForm((p) => ({ ...p, city: v }))}
            />
            <GlobalInputField
              label="Zona / Sector"
              placeholder="Ej. Sector A / NAP-01"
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
              label="Potencia óptica (dBm)"
              placeholder="Ej. -18.5 dBm"
              value={form.opticalPowerDbm}
              onChange={(v) => setForm((p) => ({ ...p, opticalPowerDbm: v }))}
            />
            <div className="sm:col-span-2">
              <GlobalInputField
                label="VLAN / Usuario PPPoE / IP"
                placeholder="Ej. VLAN 210 / user123"
                value={form.vlanOrPppoe}
                onChange={(v) => setForm((p) => ({ ...p, vlanOrPppoe: v }))}
              />
            </div>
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

          <div className="space-y-3">
            {signerCandidates.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Seleccionar del contrato:
                  </span>
                  {signerCandidates.map((cand) => (
                    <button
                      key={`${cand.role}-${cand.name}`}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          signedByName: cand.name,
                          signedByDocument: cand.doc,
                        }))
                      }
                      className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all hover:brightness-95"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <UserCheck className="w-3 h-3" />
                      <span>
                        {cand.role}: {cand.name}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="relative max-w-sm">
                  <Search
                    className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="text"
                    value={signerQuery}
                    onChange={(e) => setSignerQuery(e.target.value)}
                    placeholder="Filtrar titular o representante legal..."
                    className="w-full h-8 pl-8 pr-3 rounded-full border text-[11px] outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <GlobalInputField
                label="Nombre de quien recibe"
                placeholder="Ej. María Fernanda Gómez"
                value={form.signedByName}
                onChange={(v) => setForm((p) => ({ ...p, signedByName: v }))}
              />
              <GlobalInputField
                label="Documento de identidad"
                placeholder="Ej. 70112407"
                value={form.signedByDocument}
                onChange={(v) => setForm((p) => ({ ...p, signedByDocument: v }))}
              />
            </div>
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

      <AddressMapPickerModal
        open={mapPickerOpen}
        initialCoordinates={form.coordinates}
        initialAddress={form.address}
        initialCity={form.city}
        initialZone={form.zone}
        onClose={() => setMapPickerOpen(false)}
        onConfirm={handlePickLocation}
      />

      {customerPickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-sm animate-md3-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => setCustomerPickerOpen(false)}
          >
            <div
              className="w-full sm:max-w-lg max-h-[85dvh] rounded-t-[28px] sm:rounded-[28px] border overflow-hidden flex flex-col animate-md3-sheet-up"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--md3-elevation-3)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-center pt-3 pb-1 sm:hidden shrink-0" aria-hidden="true">
                <span
                  className="w-10 h-1 rounded-full opacity-25"
                  style={{ backgroundColor: 'var(--text-primary)' }}
                />
              </div>

              <div
                className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">Seleccionar cliente</h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {customers.length} clientes disponibles
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomerPickerOpen(false)}
                  aria-label="Cerrar selector"
                  className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 pb-2 shrink-0">
                <div
                  className="h-11 px-3.5 rounded-full flex items-center gap-2 border"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={customerQuery}
                    onChange={(e) => setCustomerQuery(e.target.value)}
                    placeholder="Buscar por nombre, DNI/RUC, código o teléfono..."
                    className="flex-1 min-w-0 bg-transparent text-sm outline-none"
                    autoFocus
                  />
                  {customerQuery && (
                    <button
                      type="button"
                      onClick={() => setCustomerQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1.5">
                {(() => {
                  const q = customerQuery.trim().toLowerCase();
                  const filtered = q
                    ? customers.filter(
                        (c) =>
                          (c.fullName ?? '').toLowerCase().includes(q) ||
                          (c.documentNumber ?? '').toLowerCase().includes(q) ||
                          (c.code ?? '').toLowerCase().includes(q) ||
                          (c.phone ?? '').toLowerCase().includes(q),
                      )
                    : customers;
                  if (filtered.length === 0) {
                    return (
                      <div
                        className="py-10 text-center text-xs"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        No se encontraron clientes con "{customerQuery}".
                      </div>
                    );
                  }
                  return filtered.map((c) => {
                    const active = c.id === form.customerId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          handleCustomerChange(c.id);
                          setCustomerPickerOpen(false);
                        }}
                        className="w-full rounded-2xl px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--md3-accent-container)'
                            : 'transparent',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold truncate">{c.fullName}</div>
                          <div
                            className="text-[11px] font-mono truncate mt-0.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {[c.documentNumber, c.code, c.phone].filter(Boolean).join(' · ') ||
                              'Sin documento'}
                          </div>
                        </div>
                        {active && (
                          <Check
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--brand-accent)' }}
                          />
                        )}
                      </button>
                    );
                  });
                })()}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
