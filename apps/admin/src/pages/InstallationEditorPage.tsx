import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardCheck,
  FileSignature,
  ImagePlus,
  Loader2,
  MapPin,
  Package,
  Plus,
  Router,
  Save,
  Search,
  Trash2,
  Upload,
  User,
  UserCheck,
  Video,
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
  evidencePhotos: string[];
  checklist: InstallationChecklist;
  customerSignature: string;
  technicianSignature: string;
  signedByName: string;
  signedByDocument: string;
  observations: string;
}

type ActaSectionId =
  | 'general'
  | 'location'
  | 'materials'
  | 'equipment'
  | 'checklist'
  | 'evidence'
  | 'signatures';

function isVideoEvidenceUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (lower.startsWith('data:video/')) return true;
  const clean = lower.split('?')[0] ?? '';
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.3gp') ||
    clean.endsWith('.mkv')
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

async function prepareEvidenceDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  if (file.type.startsWith('video/')) {
    const dataUrl = await readFileAsDataUrl(file);
    return { dataUrl, mimeType: file.type || 'video/mp4' };
  }
  // Compress images client-side (max 1600px) so mobile/APK uploads are fast
  const rawUrl = await readFileAsDataUrl(file);
  if (!file.type.startsWith('image/') || file.size < 450_000) {
    return { dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' };
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image_load_failed'));
      el.src = rawUrl;
    });
    const maxDim = 1600;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' };
    ctx.drawImage(img, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), mimeType: 'image/jpeg' };
  } catch {
    return { dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' };
  }
}

function Md3OutlinedField({
  label,
  required,
  active,
  rightAction,
  children,
}: {
  label: string;
  required?: boolean;
  active?: boolean;
  rightAction?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative pt-2 group">
      <div className="absolute left-3 right-3 top-0 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <span
          className="px-1.5 text-[11px] font-semibold tracking-wide rounded leading-4 transition-colors"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: active ? 'var(--brand-accent)' : 'var(--text-muted)',
          }}
        >
          {label}
          {required && <span style={{ color: 'var(--brand-danger)' }}> *</span>}
        </span>
        {rightAction && (
          <span
            className="pointer-events-auto px-1.5 rounded leading-4"
            style={{ backgroundColor: 'var(--bg-surface)' }}
          >
            {rightAction}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function ActaCollapsibleCard({
  id,
  step,
  title,
  icon,
  summary,
  completed,
  required,
  accentHeader,
  isOpen,
  onToggle,
  nextLabel,
  onNext,
  headerActions,
  children,
}: {
  id: ActaSectionId;
  step: number;
  title: string;
  icon: ReactNode;
  summary?: string;
  completed?: boolean;
  required?: boolean;
  accentHeader?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  nextLabel?: string;
  onNext?: () => void;
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={`acta-card-${id}`}
      className="rounded-[24px] sm:rounded-[28px] border overflow-hidden transition-all scroll-mt-24"
      style={{
        borderColor: isOpen
          ? 'color-mix(in srgb, var(--brand-accent) 42%, var(--border-subtle))'
          : 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
        boxShadow: isOpen ? 'var(--md3-elevation-2)' : 'var(--md3-elevation-1)',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]/40"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span
            className="w-7 h-7 rounded-full text-xs font-bold inline-flex items-center justify-center shrink-0 transition-colors"
            style={{
              backgroundColor: completed
                ? 'color-mix(in srgb, #10b981 18%, transparent)'
                : isOpen
                  ? 'var(--brand-accent)'
                  : 'var(--bg-subtle)',
              color: completed
                ? '#059669'
                : isOpen
                  ? '#ffffff'
                  : 'var(--text-muted)',
            }}
          >
            {completed ? <Check className="w-4 h-4" /> : step}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide"
                style={{ color: accentHeader || isOpen ? 'var(--brand-accent)' : 'var(--text-primary)' }}
              >
                {icon}
                <span>{title}</span>
              </span>
              {required && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide"
                  style={{
                    backgroundColor: completed
                      ? 'color-mix(in srgb, #10b981 15%, transparent)'
                      : 'var(--md3-danger-container)',
                    color: completed ? '#059669' : 'var(--brand-danger)',
                  }}
                >
                  {completed ? 'Completo' : 'Obligatorio *'}
                </span>
              )}
            </div>
            {!isOpen && summary && (
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {summary}
              </p>
            )}
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
          style={{ color: 'var(--text-muted)' }}
        />
      </button>

      {isOpen && (
        <div
          className="px-4 sm:px-6 pb-5 sm:pb-6 pt-2 border-t space-y-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {headerActions && <div className="flex flex-wrap items-center justify-end gap-2">{headerActions}</div>}
          {children}
          {onNext && nextLabel && (
            <div
              className="pt-3 border-t flex items-center justify-end"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={onNext}
                className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <span>Siguiente: {nextLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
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
    evidencePhotos: [],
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

  // Collapsible step-by-step accordion state (finish one card -> opens next)
  const [openSection, setOpenSection] = useState<ActaSectionId | null>('general');
  const [expandAllSections, setExpandAllSections] = useState(false);

  // Evidence photos & videos upload state
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  function isSectionOpen(sec: ActaSectionId): boolean {
    return expandAllSections || openSection === sec;
  }

  function handleToggleSection(sec: ActaSectionId) {
    if (expandAllSections) {
      setExpandAllSections(false);
      setOpenSection(sec);
      return;
    }
    setOpenSection((prev) => (prev === sec ? null : sec));
  }

  function advanceToSection(nextSec: ActaSectionId) {
    setExpandAllSections(false);
    setOpenSection(nextSec);
    requestAnimationFrame(() => {
      const el = document.getElementById(`acta-card-${nextSec}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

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
          evidencePhotos: Array.isArray(item.evidencePhotos) ? [...item.evidencePhotos] : [],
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
              evidencePhotos: Array.isArray(parsed.evidencePhotos) ? parsed.evidencePhotos : [],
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
          form.evidencePhotos.length > 0 ||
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

  async function handleEvidenceFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 20 - form.evidencePhotos.length);
    if (remainingSlots === 0) {
      showToast({
        variant: 'error',
        title: 'Límite alcanzado',
        description: 'Puedes adjuntar un máximo de 20 fotos o videos por acta.',
      });
      return;
    }

    const list = Array.from(files).slice(0, remainingSlots);
    setUploadingEvidence(true);
    let uploadedCount = 0;
    const uploadedUrls: string[] = [];

    try {
      for (const file of list) {
        if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
          showToast({
            variant: 'error',
            title: 'Formato no permitido',
            description: `"${file.name}" no es una imagen ni un video válido.`,
          });
          continue;
        }
        if (file.size > 25 * 1024 * 1024) {
          showToast({
            variant: 'error',
            title: 'Archivo demasiado grande',
            description: `"${file.name}" supera el máximo de 25 MB.`,
          });
          continue;
        }
        const { dataUrl, mimeType } = await prepareEvidenceDataUrl(file);
        const res = await apiFetch<{ url: string; mime: string; size: number }>(
          '/admin/api/v1/installations/upload-evidence',
          {
            method: 'POST',
            body: JSON.stringify({
              dataUrl,
              mimeType,
              filename: file.name,
            }),
          },
        );
        if (res.ok && res.data.url) {
          uploadedUrls.push(res.data.url);
          uploadedCount += 1;
        } else if (!res.ok) {
          showToast({
            variant: 'error',
            title: 'Error al subir evidencia',
            description: res.error.message,
          });
        }
      }

      if (uploadedUrls.length > 0) {
        setForm((prev) => ({
          ...prev,
          evidencePhotos: [...prev.evidencePhotos, ...uploadedUrls].slice(0, 20),
        }));
        showToast({
          variant: 'success',
          title: `${uploadedCount} archivo${uploadedCount === 1 ? '' : 's'} adjuntado${uploadedCount === 1 ? '' : 's'}`,
        });
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Error al procesar archivo',
        description: err instanceof Error ? err.message : 'Intenta nuevamente.',
      });
    } finally {
      setUploadingEvidence(false);
    }
  }

  function handleRemoveEvidence(index: number) {
    setForm((prev) => ({
      ...prev,
      evidencePhotos: prev.evidencePhotos.filter((_, i) => i !== index),
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!form.customerId) {
      setFormError('Debes seleccionar un cliente.');
      advanceToSection('general');
      return;
    }

    if (form.evidencePhotos.length === 0) {
      setFormError(
        'Debes tomar o adjuntar al menos una foto o video de evidencia antes de guardar el acta.',
      );
      advanceToSection('evidence');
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
        evidencePhotos: form.evidencePhotos,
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
        className="acta-md3-form w-full max-w-4xl mx-auto space-y-5"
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
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (expandAllSections) {
                  setExpandAllSections(false);
                  setOpenSection('general');
                } else {
                  setExpandAllSections(true);
                }
              }}
              title={expandAllSections ? 'Modo paso a paso' : 'Expandir todas las secciones'}
              aria-expanded={expandAllSections}
              className="h-10 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-all active:scale-95"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              {expandAllSections ? (
                <ChevronsDownUp className="w-4 h-4" />
              ) : (
                <ChevronsUpDown className="w-4 h-4" />
              )}
              <span className="hidden md:inline">
                {expandAllSections ? 'Paso a paso' : 'Expandir todo'}
              </span>
            </button>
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

        {/* Section 1: General (MD3 Collapsible) */}
        <ActaCollapsibleCard
          id="general"
          step={1}
          title="Datos generales"
          icon={<User className="w-3.5 h-3.5" />}
          required
          completed={Boolean(form.customerId)}
          summary={
            selectedCustomer
              ? `${selectedCustomer.fullName}${form.technicianName ? ` · Técnico: ${form.technicianName}` : ''}`
              : 'Selecciona cliente, servicio y técnico'
          }
          isOpen={isSectionOpen('general')}
          onToggle={() => handleToggleSection('general')}
          nextLabel="Ubicación y datos técnicos"
          onNext={() => advanceToSection('location')}
        >

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Md3OutlinedField label="Cliente" required active={Boolean(form.customerId)}>
                <button
                  type="button"
                  onClick={() => {
                    setCustomerQuery('');
                    setCustomerPickerOpen(true);
                  }}
                  className="acta-md3-control w-full flex items-center justify-between gap-2 text-left cursor-pointer active:scale-[0.99]"
                  style={{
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
              </Md3OutlinedField>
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

            <Md3OutlinedField label="Servicio / Plan" active={Boolean(form.serviceId)}>
              <select
                value={form.serviceId}
                onChange={(e) => setForm((p) => ({ ...p, serviceId: e.target.value }))}
                className="w-full outline-none"
              >
                <option value="">Sin plan específico</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Md3OutlinedField>

            <Md3OutlinedField label="Estado" active>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as InstallationStatus }))
                }
                className="w-full outline-none"
              >
                <option value="DRAFT">Borrador (pendiente de guardar / completar)</option>
                <option value="SCHEDULED">Programado (prerellenado listo para instalación)</option>
                <option value="INSTALLED">Instalado (firmado y completado)</option>
                <option value="CANCELLED">Cancelada</option>
              </select>
            </Md3OutlinedField>

            <GlobalInputField
              styleOverride="FLOATING_LABEL"
              label="Fecha de instalación"
              type="date"
              value={form.installedAt}
              onChange={(v) => setForm((p) => ({ ...p, installedAt: v }))}
            />

            <Md3OutlinedField
              label="Técnico del sistema"
              active={Boolean(form.technicianId)}
              rightAction={
                user && form.technicianId !== user.id ? (
                  <button
                    type="button"
                    onClick={handleAssignSelf}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer hover:underline"
                    style={{ color: 'var(--brand-accent)' }}
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>Asignarme</span>
                  </button>
                ) : undefined
              }
            >
              <select
                value={form.technicianId}
                onChange={(e) => handleTechnicianSelect(e.target.value)}
                className="w-full outline-none"
              >
                <option value="">Externo / Otro</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
            </Md3OutlinedField>

            <GlobalInputField
              styleOverride="FLOATING_LABEL"
              label="Nombre del técnico (impresión)"
              placeholder="Ej. Juan Pérez"
              value={form.technicianName}
              onChange={(v) => setForm((p) => ({ ...p, technicianName: v }))}
            />
          </div>
        </ActaCollapsibleCard>

        {/* Section 2: Location & Technical (MD3 Collapsible) */}
        <ActaCollapsibleCard
          id="location"
          step={2}
          title="Ubicación y datos técnicos"
          icon={<Router className="w-3.5 h-3.5" />}
          accentHeader
          completed={Boolean(form.address || form.routerSerial || form.opticalPowerDbm)}
          summary={
            [form.address, form.routerModel, form.routerSerial].filter(Boolean).join(' · ') ||
            'Dirección, GPS, ONU / router y potencia óptica'
          }
          isOpen={isSectionOpen('location')}
          onToggle={() => handleToggleSection('location')}
          nextLabel="Materiales utilizados"
          onNext={() => advanceToSection('materials')}
        >
          <div className="flex flex-wrap items-center justify-end gap-2">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="Dirección de instalación"
                placeholder="Calle, número, referencia... o usa «Ubicar en mapa»"
                value={form.address}
                onChange={(v) => setForm((p) => ({ ...p, address: v }))}
              />
            </div>
            <GlobalInputField
              styleOverride="FLOATING_LABEL"
              label="Ciudad"
              placeholder="Ej. Carabayllo"
              value={form.city}
              onChange={(v) => setForm((p) => ({ ...p, city: v }))}
            />
            <GlobalInputField
              styleOverride="FLOATING_LABEL"
              label="Zona / Sector"
              placeholder="Ej. Sector A / NAP-01"
              value={form.zone}
              onChange={(v) => setForm((p) => ({ ...p, zone: v }))}
            />
            <GlobalInputField
              styleOverride="FLOATING_LABEL"
              label="Coordenadas GPS"
              placeholder="-12.0464, -77.0428"
              value={form.coordinates}
              onChange={(v) => setForm((p) => ({ ...p, coordinates: v }))}
            />
            <GlobalInputField
              styleOverride="FLOATING_LABEL"
              label="Potencia óptica (dBm)"
              placeholder="Ej. -18.5 dBm"
              value={form.opticalPowerDbm}
              onChange={(v) => setForm((p) => ({ ...p, opticalPowerDbm: v }))}
            />
            <div className="sm:col-span-2">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="VLAN / Usuario PPPoE / IP"
                placeholder="Ej. VLAN 210 / user123"
                value={form.vlanOrPppoe}
                onChange={(v) => setForm((p) => ({ ...p, vlanOrPppoe: v }))}
              />
            </div>
          </div>
        </ActaCollapsibleCard>

        {/* Section 3A: Materiales utilizados (Collapsible) */}
        <ActaCollapsibleCard
          id="materials"
          step={3}
          title="Materiales utilizados"
          icon={<Package className="w-3.5 h-3.5" />}
          completed={form.materials.some((m) => m.unit !== 'equipo')}
          summary={(() => {
            const count = form.materials.filter((m) => m.unit !== 'equipo').length;
            return count > 0
              ? `${count} material${count === 1 ? '' : 'es'} registrado${count === 1 ? '' : 's'}`
              : 'Cable drop, conectores, tensores, etc.';
          })()}
          isOpen={isSectionOpen('materials')}
          onToggle={() => handleToggleSection('materials')}
          nextLabel="Equipos utilizados"
          onNext={() => advanceToSection('equipment')}
        >
          <div className="flex items-center justify-end gap-2">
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

          <div className="flex flex-col md:flex-row md:items-end gap-3.5">
            <div className="flex-1 min-w-0">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="Material"
                placeholder="Ej. Cable drop fibra, conector verde CAPC, grapa..."
                value={newMat.name}
                onChange={(v) => setNewMat((p) => ({ ...p, name: v }))}
              />
            </div>
            <div className="w-full md:w-[155px] shrink-0 acta-md3-number">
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
            <div className="w-full md:w-[155px] shrink-0">
              <Md3OutlinedField label="Unidad" active>
                <select
                  value={newMat.unit}
                  onChange={(e) => setNewMat((p) => ({ ...p, unit: e.target.value }))}
                  className="w-full outline-none cursor-pointer"
                >
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </Md3OutlinedField>
            </div>
            <button
              type="button"
              onClick={handleAddMaterial}
              className="h-[52px] px-5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 shrink-0"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Plus className="w-4 h-4" />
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
        </ActaCollapsibleCard>

        {/* Section 3B: Equipos utilizados (Collapsible) */}
        <ActaCollapsibleCard
          id="equipment"
          step={4}
          title="Equipos utilizados"
          icon={<Router className="w-3.5 h-3.5" />}
          completed={form.materials.some((m) => m.unit === 'equipo')}
          summary={(() => {
            const count = form.materials.filter((m) => m.unit === 'equipo').length;
            return count > 0
              ? `${count} equipo${count === 1 ? '' : 's'} registrado${count === 1 ? '' : 's'}`
              : 'ONT, Router Wi-Fi, Mesh, etc.';
          })()}
          isOpen={isSectionOpen('equipment')}
          onToggle={() => handleToggleSection('equipment')}
          nextLabel="Lista de verificación técnica"
          onNext={() => advanceToSection('checklist')}
        >
          <div className="flex items-center justify-end gap-2">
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

          <div className="flex flex-col md:flex-row md:items-end gap-3.5">
            <div className="flex-1 min-w-0">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="Equipo"
                placeholder="Ej. ONU / ONT / Router Wi-Fi"
                value={newEquip.name}
                onChange={(v) => setNewEquip((p) => ({ ...p, name: v }))}
              />
            </div>
            <div className="w-full md:w-[190px] shrink-0">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="Marca"
                placeholder="Ej. Huawei"
                value={newEquip.brand}
                onChange={(v) => setNewEquip((p) => ({ ...p, brand: v }))}
              />
            </div>
            <div className="w-full md:w-[155px] shrink-0 acta-md3-number">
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

          <div className="flex flex-col md:flex-row md:items-end gap-3.5">
            <div className="flex-1 min-w-0">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="MAC"
                placeholder="Ej. 806036A12FE7"
                value={newEquip.mac}
                onChange={(v) => setNewEquip((p) => ({ ...p, mac: v }))}
              />
            </div>
            <div className="flex-1 min-w-0">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="Serie (SN)"
                placeholder="Ej. 48575443E1545B7"
                value={newEquip.serial}
                onChange={(v) => setNewEquip((p) => ({ ...p, serial: v }))}
              />
            </div>
            <button
              type="button"
              onClick={handleAddEquipment}
              className="h-[52px] px-5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 shrink-0"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Plus className="w-4 h-4" />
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
        </ActaCollapsibleCard>

        {/* Section 5: Checklist (Collapsible) */}
        <ActaCollapsibleCard
          id="checklist"
          step={5}
          title="Lista de verificación técnica"
          icon={<ClipboardCheck className="w-3.5 h-3.5" />}
          completed={Object.values(form.checklist).some(Boolean)}
          summary={(() => {
            const done = Object.values(form.checklist).filter(Boolean).length;
            return `${done} de ${CHECKLIST_LABELS.length} verificaciones marcadas`;
          })()}
          isOpen={isSectionOpen('checklist')}
          onToggle={() => handleToggleSection('checklist')}
          nextLabel="Evidencias fotográficas y videos"
          onNext={() => advanceToSection('evidence')}
        >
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
        </ActaCollapsibleCard>

        {/* Section 6: Evidencias fotográficas y videos (OBLIGATORIO) */}
        <ActaCollapsibleCard
          id="evidence"
          step={6}
          title="Evidencias fotográficas y videos"
          icon={<Camera className="w-3.5 h-3.5" />}
          required
          accentHeader
          completed={form.evidencePhotos.length > 0}
          summary={
            form.evidencePhotos.length > 0
              ? `${form.evidencePhotos.length} archivo${form.evidencePhotos.length === 1 ? '' : 's'} adjuntado${form.evidencePhotos.length === 1 ? '' : 's'}`
              : 'Obligatorio: toma fotos y/o videos de la instalación'
          }
          isOpen={isSectionOpen('evidence')}
          onToggle={() => handleToggleSection('evidence')}
          nextLabel="Conformidad y firmas digitales"
          onNext={() => advanceToSection('signatures')}
        >
          <div className="space-y-3.5">
            <div
              className="rounded-2xl border p-3.5 flex items-start gap-2.5 text-xs"
              style={{
                borderColor:
                  form.evidencePhotos.length > 0
                    ? 'color-mix(in srgb, #10b981 35%, transparent)'
                    : 'color-mix(in srgb, var(--brand-danger) 35%, transparent)',
                backgroundColor:
                  form.evidencePhotos.length > 0
                    ? 'color-mix(in srgb, #10b981 8%, transparent)'
                    : 'var(--md3-danger-container)',
                color: form.evidencePhotos.length > 0 ? '#059669' : 'var(--brand-danger)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {form.evidencePhotos.length > 0
                    ? `${form.evidencePhotos.length} de 20 evidencias registradas.`
                    : 'Evidencia obligatoria requerida.'}
                </p>
                <p className="opacity-90 mt-0.5">
                  Adjunta fotos y/o videos del router/ONT instalado, cableado, potencia óptica o fachada (máx. 20 archivos, 25 MB c/u).
                </p>
              </div>
            </div>

            {/* Hidden file inputs for Camera Photo, Camera Video, and Multi-File Gallery */}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleEvidenceFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                void handleEvidenceFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleEvidenceFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={uploadingEvidence || form.evidencePhotos.length >= 20}
                onClick={() => photoInputRef.current?.click()}
                className="h-12 px-4 rounded-2xl border text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                style={{
                  borderColor: 'color-mix(in srgb, var(--brand-accent) 40%, transparent)',
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                {uploadingEvidence ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                <span>Tomar foto</span>
              </button>

              <button
                type="button"
                disabled={uploadingEvidence || form.evidencePhotos.length >= 20}
                onClick={() => videoInputRef.current?.click()}
                className="h-12 px-4 rounded-2xl border text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                style={{
                  borderColor: 'color-mix(in srgb, #7c3aed 40%, transparent)',
                  backgroundColor: 'color-mix(in srgb, #7c3aed 12%, transparent)',
                  color: '#7c3aed',
                }}
              >
                {uploadingEvidence ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Video className="w-4 h-4" />
                )}
                <span>Grabar video</span>
              </button>

              <button
                type="button"
                disabled={uploadingEvidence || form.evidencePhotos.length >= 20}
                onClick={() => galleryInputRef.current?.click()}
                className="h-12 px-4 rounded-2xl border text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95 disabled:opacity-50 hover:border-[var(--border-strong)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                {uploadingEvidence ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>Galería (múltiples)</span>
              </button>
            </div>

            {uploadingEvidence && (
              <div
                className="flex items-center gap-2 text-xs px-3 py-2 rounded-xl"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Subiendo fotos / videos...</span>
              </div>
            )}

            {form.evidencePhotos.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {form.evidencePhotos.map((url, idx) => {
                  const isVid = isVideoEvidenceUrl(url);
                  return (
                    <div
                      key={`${url}-${idx}`}
                      className="relative group rounded-2xl border overflow-hidden aspect-square bg-black/5"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      {isVid ? (
                        <video
                          src={url}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover bg-black"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEvidencePreviewUrl(url)}
                          className="w-full h-full block cursor-pointer"
                          title="Ver foto completa"
                        >
                          <img
                            src={url}
                            alt={`Evidencia ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <span className="absolute left-2 top-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/65 text-white pointer-events-none">
                        {isVid ? 'Video' : `Foto ${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveEvidence(idx)}
                        aria-label={`Eliminar evidencia ${idx + 1}`}
                        className="absolute right-2 top-2 w-7 h-7 rounded-full bg-black/70 text-white inline-flex items-center justify-center cursor-pointer hover:bg-red-600 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                className="rounded-2xl border border-dashed p-6 text-center space-y-1.5"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}
              >
                <ImagePlus className="w-7 h-7 mx-auto opacity-50" />
                <p className="text-xs font-medium">Aún no hay fotos ni videos cargados</p>
                <p className="text-[11px] opacity-80">
                  Usa los botones superiores para capturar con la cámara o elegir varios archivos de tu galería.
                </p>
              </div>
            )}
          </div>
        </ActaCollapsibleCard>

        {/* Section 7: Signatures & Observations (Collapsible) */}
        <ActaCollapsibleCard
          id="signatures"
          step={7}
          title="Conformidad y firmas digitales"
          icon={<FileSignature className="w-3.5 h-3.5" />}
          completed={Boolean(form.customerSignature || form.technicianSignature)}
          summary={
            form.customerSignature && form.technicianSignature
              ? 'Ambas firmas registradas'
              : form.customerSignature
                ? 'Firma del cliente registrada'
                : form.technicianSignature
                  ? 'Firma del técnico registrada'
                  : 'Firmas digitales y observaciones finales'
          }
          isOpen={isSectionOpen('signatures')}
          onToggle={() => handleToggleSection('signatures')}
        >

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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
                label="Nombre de quien recibe"
                placeholder="Ej. María Fernanda Gómez"
                value={form.signedByName}
                onChange={(v) => setForm((p) => ({ ...p, signedByName: v }))}
              />
              <GlobalInputField
                styleOverride="FLOATING_LABEL"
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

          <Md3OutlinedField label="Observaciones" active={Boolean(form.observations)}>
            <textarea
              rows={3}
              value={form.observations}
              onChange={(e) => setForm((p) => ({ ...p, observations: e.target.value }))}
              placeholder="Notas adicionales de la instalación..."
              className="w-full outline-none resize-y"
            />
          </Md3OutlinedField>
        </ActaCollapsibleCard>

        {evidencePreviewUrl &&
          createPortal(
            <div
              className="fixed inset-0 z-[1550] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setEvidencePreviewUrl(null)}
            >
              <button
                type="button"
                onClick={() => setEvidencePreviewUrl(null)}
                aria-label="Cerrar vista previa"
                className="fixed top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white inline-flex items-center justify-center cursor-pointer hover:bg-white/25"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={evidencePreviewUrl}
                alt="Evidencia"
                className="max-w-full max-h-[88dvh] rounded-2xl object-contain shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              />
            </div>,
            document.body,
          )}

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
