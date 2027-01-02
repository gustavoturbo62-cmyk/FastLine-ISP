import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Layers,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  PauseCircle,
  Pencil,
  Phone,
  Plus,
  Router,
  Search,
  Sparkles,
  Trash2,
  Tv,
  User,
  UserPen,
  Users,
  Wifi,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  DOCUMENT_TYPES,
  type BillingCycle,
  type CustomerItem,
  type CustomerLookupResult,
  type CustomerNetworkDiagnostics,
  type CustomerStatus,
  type CustomerSummaryStats,
  type CustomerType,
  type ServiceCategory,
  type ServiceItem,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import {
  GlobalDataTable,
  type TableColumn,
  type TableGroupOption,
} from '../components/GlobalDataTable.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { GlobalOffCanvas } from '../components/GlobalOffCanvas.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { CustomerDocumentsSection } from '../components/CustomerDocumentsSection.js';
import {
  ConnectionStatusDots,
  CustomerExpandedNetworkCard,
} from '../components/CustomerConnectionWidget.js';
import { CustomerOnboardingModal } from '../components/CustomerOnboardingModal.js';
import { Md3Switch } from '../components/Md3Switch.js';

type StatusFilter = 'ALL' | CustomerStatus;

interface CustomerFormState {
  code: string;
  type: CustomerType;
  fullName: string;
  documentType: string;
  documentNumber: string;
  email: string;
  phone: string;
  secondaryPhone: string;
  address: string;
  city: string;
  zone: string;
  status: CustomerStatus;
  serviceId: string;
  autoBillingEnabled: boolean;
  billingDay: number;
  billingDueDays: number;
  notes: string;
  pppoeUsername: string;
  pppoePassword: string;
  onuSerial: string;
  mikrotikConnectionId: string;
  smartoltConnectionId: string;
  networkAccessType: 'PPPOE' | 'ARP' | 'STATIC' | '';
  subnetId: string;
  ipAddress: string;
  macAddress: string;
  cpeModel: string;
  cpeOwnership: 'ISP' | 'CLIENT' | '';
  routerIp: string;
  wifiSsid: string;
  wifiPassword: string;
  ttlChange: boolean;
  dnsFilter: boolean;
  autoProvisionMikrotik: boolean;
}

const EMPTY_FORM: CustomerFormState = {
  code: '',
  type: 'RESIDENTIAL',
  fullName: '',
  documentType: 'CC',
  documentNumber: '',
  email: '',
  phone: '',
  secondaryPhone: '',
  address: '',
  city: '',
  zone: '',
  status: 'ACTIVE',
  serviceId: '',
  autoBillingEnabled: false,
  billingDay: 1,
  billingDueDays: 15,
  notes: '',
  pppoeUsername: '',
  pppoePassword: '',
  onuSerial: '',
  mikrotikConnectionId: '',
  smartoltConnectionId: '',
  networkAccessType: 'PPPOE',
  subnetId: '',
  ipAddress: '',
  macAddress: '',
  cpeModel: '',
  cpeOwnership: 'ISP',
  routerIp: '',
  wifiSsid: '',
  wifiPassword: '',
  ttlChange: false,
  dnsFilter: false,
  autoProvisionMikrotik: false,
};

const SERVICE_CATEGORY_ICON: Record<ServiceCategory, typeof Wifi> = {
  INTERNET: Wifi,
  TV: Tv,
  BUNDLE: Layers,
  ADDON: Sparkles,
  OTHER: Package,
};

const BILLING_SHORT: Record<BillingCycle, string> = {
  MONTHLY: '/mes',
  QUARTERLY: '/trim.',
  SEMIANNUAL: '/sem.',
  ANNUAL: '/año',
  ONE_TIME: 'único',
};

function formatServicePrice(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: currency || 'PEN',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

const EMPTY_STATS: CustomerSummaryStats = {
  total: 0,
  active: 0,
  suspended: 0,
  pending: 0,
  inactive: 0,
  business: 0,
};

const STATUS_META: Record<
  CustomerStatus,
  {
    label: string;
    bg: string;
    color: string;
    border: string;
    solid: string;
    icon: typeof CheckCircle2;
  }
> = {
  ACTIVE: {
    label: 'Activo',
    bg: 'color-mix(in srgb, #10b981 14%, transparent)',
    color: '#059669',
    border: 'color-mix(in srgb, #10b981 35%, transparent)',
    solid: '#16a34a',
    icon: CheckCircle2,
  },
  SUSPENDED: {
    label: 'Suspendido',
    bg: 'color-mix(in srgb, #dc2626 14%, transparent)',
    color: '#dc2626',
    border: 'color-mix(in srgb, #dc2626 35%, transparent)',
    solid: '#dc2626',
    icon: PauseCircle,
  },
  PENDING: {
    label: 'Pendiente',
    bg: 'color-mix(in srgb, #f59e0b 15%, transparent)',
    color: '#d97706',
    border: 'color-mix(in srgb, #f59e0b 35%, transparent)',
    solid: '#d97706',
    icon: Clock,
  },
  INACTIVE: {
    label: 'Inactivo',
    bg: 'var(--bg-subtle)',
    color: 'var(--text-muted)',
    border: 'var(--border-subtle)',
    solid: '#64748b',
    icon: XCircle,
  },
};

function formatDebtMonthsLabel(months: number): string {
  if (months <= 0) return '0 meses';
  return months === 1 ? '1 mes' : `${months} meses`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function CustomersPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const activeTenantId = user?.activeTenant?.id ?? null;
  const perms = user?.role.permissions ?? [];
  const isSuperadmin = user?.role.slug === 'superadmin';
  const canCreate = isSuperadmin || perms.includes('customers.create');
  const canUpdate = isSuperadmin || perms.includes('customers.update');
  const canDelete = isSuperadmin || perms.includes('customers.delete');

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [stats, setStats] = useState<CustomerSummaryStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerItem | null>(null);
  const [form, setForm] = useState<CustomerFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Facturalo.pe lookup state (only used when creating a new customer)
  const [entryMode, setEntryMode] = useState<'lookup' | 'manual'>('lookup');
  const [lookupDocType, setLookupDocType] = useState<'DNI' | 'RUC'>('DNI');
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<CustomerLookupResult | null>(null);
  const [facturaloEnabled, setFacturaloEnabled] = useState<boolean | null>(null);

  const [selected, setSelected] = useState<CustomerItem | null>(null);
  const [diagCache, setDiagCache] = useState<Record<string, CustomerNetworkDiagnostics>>({});
  const [netDevices, setNetDevices] = useState<{
    mikrotik: Array<{ id: string; name: string }>;
    smartolt: Array<{ id: string; name: string }>;
  }>({ mikrotik: [], smartolt: [] });
  const [routerSubnets, setRouterSubnets] = useState<
    Array<{ id: string; networkId: string; prefix: number; accessType: string; stats: { available: number } }>
  >([]);
  const [assigningIp, setAssigningIp] = useState(false);
  const [provisioning, setProvisioning] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, statsRes, servicesRes, devRes] = await Promise.all([
        apiFetch<CustomerItem[]>('/admin/api/v1/customers?limit=200'),
        apiFetch<CustomerSummaryStats>('/admin/api/v1/customers/stats'),
        apiFetch<ServiceItem[]>('/admin/api/v1/services'),
        apiFetch<{
          mikrotik: Array<{ id: string; name: string }>;
          smartolt: Array<{ id: string; name: string }>;
        }>('/admin/api/v1/network/devices'),
      ]);
      if (listRes.ok) {
        setCustomers(listRes.data);
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudieron cargar los clientes',
          description: listRes.error.message,
        });
      }
      if (statsRes.ok) {
        setStats(statsRes.data);
      }
      if (servicesRes.ok) {
        setServices(servicesRes.data);
      }
      if (devRes.ok) {
        setNetDevices({
          mikrotik: devRes.data.mikrotik ?? [],
          smartolt: devRes.data.smartolt ?? [],
        });
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData, activeTenantId]);

  useEffect(() => {
    if (!form.mikrotikConnectionId) {
      setRouterSubnets([]);
      return;
    }
    void apiFetch<{
      subnets: Array<{
        id: string;
        networkId: string;
        prefix: number;
        accessType: string;
        stats: { available: number };
      }>;
    }>(`/admin/api/v1/network/subnets?routerId=${encodeURIComponent(form.mikrotikConnectionId)}`).then(
      (res) => {
        if (res.ok) setRouterSubnets(res.data.subnets);
        else setRouterSubnets([]);
      },
    );
  }, [form.mikrotikConnectionId]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return customers;
    return customers.filter((c) => c.status === statusFilter);
  }, [customers, statusFilter]);

  const tabs = useMemo<ReadonlyArray<GlobalTabItem<StatusFilter>>>(
    () => [
      { id: 'ALL', label: 'Todos', icon: Users, badge: stats.total },
      { id: 'ACTIVE', label: 'Activos', icon: CheckCircle2, badge: stats.active },
      { id: 'SUSPENDED', label: 'Suspendidos', icon: PauseCircle, badge: stats.suspended },
      { id: 'PENDING', label: 'Pendientes', icon: Clock, badge: stats.pending },
      { id: 'INACTIVE', label: 'Inactivos', icon: XCircle, badge: stats.inactive },
    ],
    [stats],
  );

  function openCreateModal() {
    setOnboardingOpen(true);
  }

  async function handleFacturaloLookup() {
    const clean = lookupQuery.replace(/\D/g, '');
    const inferredType: 'DNI' | 'RUC' =
      clean.length === 11 ? 'RUC' : clean.length === 8 ? 'DNI' : lookupDocType;

    if (inferredType === 'DNI' && clean.length !== 8) {
      setLookupError('Ingresa un DNI válido de 8 dígitos.');
      return;
    }
    if (inferredType === 'RUC' && clean.length !== 11) {
      setLookupError('Ingresa un RUC válido de 11 dígitos.');
      return;
    }

    setLookupDocType(inferredType);
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await apiFetch<CustomerLookupResult>(
        `/admin/api/v1/customers/lookup?type=${inferredType}&number=${encodeURIComponent(clean)}`,
      );
      if (res.ok) {
        const d = res.data;
        setLookupResult(d);
        setForm((prev) => ({
          ...prev,
          type: d.customerType,
          fullName: d.fullName,
          documentType: d.documentType,
          documentNumber: d.documentNumber,
          address: d.address ?? '',
          city: d.city ?? '',
          zone: d.zone ?? '',
        }));
        showToast({
          variant: 'success',
          title: `${d.documentType} encontrado`,
          description: d.fullName,
        });
      } else {
        setLookupResult(null);
        setLookupError(res.error.message);
      }
    } finally {
      setLookupLoading(false);
    }
  }

  function openEditModal(customer: CustomerItem) {
    setEditing(customer);
    setEntryMode('manual');
    setLookupResult(null);
    setLookupError(null);
    setForm({
      code: customer.code ?? '',
      type: customer.type,
      fullName: customer.fullName,
      documentType: customer.documentType ?? 'CC',
      documentNumber: customer.documentNumber ?? '',
      email: customer.email ?? '',
      phone: customer.phone ?? '',
      secondaryPhone: customer.secondaryPhone ?? '',
      address: customer.address ?? '',
      city: customer.city ?? '',
      zone: customer.zone ?? '',
      status: customer.status,
      serviceId: customer.serviceId ?? '',
      autoBillingEnabled: Boolean(customer.autoBillingEnabled),
      billingDay: customer.billingDay ?? 1,
      billingDueDays: customer.billingDueDays ?? 15,
      notes: customer.notes ?? '',
      pppoeUsername: customer.pppoeUsername ?? '',
      pppoePassword: '',
      onuSerial: customer.onuSerial ?? '',
      mikrotikConnectionId: customer.mikrotikConnectionId ?? '',
      smartoltConnectionId: customer.smartoltConnectionId ?? '',
      networkAccessType: customer.networkAccessType ?? 'PPPOE',
      subnetId: customer.subnetId ?? '',
      ipAddress: customer.ipAddress ?? '',
      macAddress: customer.macAddress ?? '',
      cpeModel: customer.cpeModel ?? '',
      cpeOwnership: customer.cpeOwnership ?? 'ISP',
      routerIp: customer.routerIp ?? '',
      wifiSsid: customer.wifiSsid ?? '',
      wifiPassword: '',
      ttlChange: Boolean(customer.ttlChange),
      dnsFilter: Boolean(customer.dnsFilter),
      autoProvisionMikrotik: false,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (form.fullName.trim().length < 2) {
      setFormError('Ingresa el nombre completo o razón social (mínimo 2 caracteres).');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        code: form.code.trim() || null,
        type: form.type,
        fullName: form.fullName.trim(),
        documentType: form.documentType || 'CC',
        documentNumber: form.documentNumber.trim() || null,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        secondaryPhone: form.secondaryPhone.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        zone: form.zone.trim() || null,
        status: form.status,
        serviceId: form.serviceId || null,
        autoBillingEnabled: form.autoBillingEnabled,
        billingDay: form.autoBillingEnabled ? Math.min(28, Math.max(1, form.billingDay || 1)) : null,
        billingDueDays: Math.min(60, Math.max(1, form.billingDueDays || 15)),
        notes: form.notes.trim() || null,
        pppoeUsername: form.pppoeUsername.trim() || null,
        ...(form.pppoePassword.trim() ? { pppoePassword: form.pppoePassword.trim() } : {}),
        onuSerial: form.onuSerial.trim() || null,
        mikrotikConnectionId: form.mikrotikConnectionId || null,
        smartoltConnectionId: form.smartoltConnectionId || null,
        networkAccessType: form.networkAccessType || null,
        subnetId: form.subnetId || null,
        ipAddress: form.ipAddress.trim() || null,
        macAddress: form.macAddress.trim() || null,
        cpeModel: form.cpeModel.trim() || null,
        cpeOwnership: form.cpeOwnership || null,
        routerIp: form.routerIp.trim() || null,
        wifiSsid: form.wifiSsid.trim() || null,
        ...(form.wifiPassword.trim() ? { wifiPassword: form.wifiPassword.trim() } : {}),
        ttlChange: form.ttlChange,
        dnsFilter: form.dnsFilter,
      };

      const res = editing
        ? await apiFetch<CustomerItem>(`/admin/api/v1/customers/${editing.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<CustomerItem>('/admin/api/v1/customers', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (res.ok) {
        if (form.autoProvisionMikrotik && res.data.mikrotikConnectionId) {
          const provRes = await apiFetch<{ mode: string }>(
            `/admin/api/v1/network/customers/${res.data.id}/provision`,
            { method: 'POST', body: JSON.stringify({ mode: 'apply' }) },
          );
          if (!provRes.ok) {
            showToast({
              variant: 'error',
              title: 'Cliente guardado, pero falló MikroTik',
              description: provRes.error.message,
            });
          } else {
            showToast({
              variant: 'success',
              title: 'Cliente guardado y aprovisionado en MikroTik',
              description: res.data.fullName,
            });
          }
        } else {
          showToast({
            variant: 'success',
            title: editing ? 'Cliente actualizado' : 'Cliente creado correctamente',
            description: res.data.fullName,
          });
        }
        setModalOpen(false);
        setEditing(null);
        if (selected?.id === res.data.id) {
          setSelected(res.data);
        }
        await loadData();
      } else {
        setFormError(res.error.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickStatus(customer: CustomerItem, nextStatus: CustomerStatus) {
    const res = await apiFetch<CustomerItem>(`/admin/api/v1/customers/${customer.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      showToast({
        variant: 'success',
        title: `Estado actualizado a ${STATUS_META[nextStatus].label}`,
        description: customer.fullName,
      });
      if (selected?.id === res.data.id) {
        setSelected(res.data);
      }
      await loadData();
    } else {
      showToast({
        variant: 'error',
        title: 'No se pudo cambiar el estado',
        description: res.error.message,
      });
    }
  }

  async function handleDelete(customer: CustomerItem) {
    const ok = await confirm({
      title: 'Eliminar cliente',
      description: `Se eliminará permanentemente a "${customer.fullName}"${customer.code ? ` (${customer.code})` : ''}. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;

    const res = await apiFetch(`/admin/api/v1/customers/${customer.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast({
        variant: 'success',
        title: 'Cliente eliminado',
        description: customer.fullName,
      });
      if (selected?.id === customer.id) {
        setSelected(null);
      }
      await loadData();
    } else {
      showToast({
        variant: 'error',
        title: 'Error al eliminar',
        description: res.error.message,
      });
    }
  }

  async function handleBulkStatus(rowsToUpdate: CustomerItem[], nextStatus: CustomerStatus, clear: () => void) {
    if (rowsToUpdate.length === 0) return;
    let okCount = 0;
    await Promise.all(
      rowsToUpdate.map(async (c) => {
        const res = await apiFetch<CustomerItem>(`/admin/api/v1/customers/${c.id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: nextStatus }),
        });
        if (res.ok) okCount += 1;
      }),
    );
    clear();
    showToast({
      variant: okCount > 0 ? 'success' : 'error',
      title: `${okCount} cliente(s) actualizados a ${STATUS_META[nextStatus].label}`,
    });
    await loadData();
  }

  async function handleBulkDelete(rowsToDelete: CustomerItem[], clear: () => void) {
    if (rowsToDelete.length === 0) return;
    const count = rowsToDelete.length;
    const previewNames =
      count <= 4
        ? rowsToDelete.map((c) => c.fullName).join(', ')
        : `${rowsToDelete
            .slice(0, 3)
            .map((c) => c.fullName)
            .join(', ')} y ${count - 3} más`;

    const ok = await confirm({
      title: `Eliminar ${count} cliente${count === 1 ? '' : 's'}`,
      description: `Se eliminarán permanentemente ${count} cliente${count === 1 ? '' : 's'} (${previewNames}) junto con sus registros asociados. Esta acción no se puede deshacer.`,
      confirmLabel: `Eliminar (${count})`,
      cancelLabel: 'Cancelar',
      destructive: true,
    });
    if (!ok) return;

    const ids = rowsToDelete.map((c) => c.id);
    const res = await apiFetch<{ deletedCount: number }>('/admin/api/v1/customers/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
    if (res.ok) {
      clear();
      if (selected && ids.includes(selected.id)) {
        setSelected(null);
      }
      showToast({
        variant: 'success',
        title: `${res.data.deletedCount} cliente${res.data.deletedCount === 1 ? '' : 's'} eliminado${res.data.deletedCount === 1 ? '' : 's'}`,
      });
      await loadData();
    } else {
      showToast({
        variant: 'error',
        title: 'Error al eliminar clientes',
        description: res.error.message,
      });
    }
  }

  function exportSelectedCsv(rowsToExport: CustomerItem[]) {
    const cols = ['Código', 'Nombre', 'Documento', 'Teléfono', 'Correo', 'PPPoE', 'ONU SN', 'Servicio', 'Estado'];
    const lines = [
      cols.join(','),
      ...rowsToExport.map((r) =>
        [
          r.code ?? '',
          r.fullName,
          `${r.documentType ?? ''} ${r.documentNumber ?? ''}`.trim(),
          r.phone ?? '',
          r.email ?? '',
          r.pppoeUsername ?? '',
          r.onuSerial ?? '',
          r.service?.name ?? '',
          STATUS_META[r.status].label,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'clientes-seleccion.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  const columns = useMemo<TableColumn<CustomerItem>[]>(
    () => [
      {
        key: 'fullName',
        label: 'Cliente',
        sortable: true,
        locked: true,
        csvValue: (row) => `${row.fullName} ${row.code ?? ''}`.trim(),
        render: (row) => {
          const stMeta = STATUS_META[row.status];
          const StatusIcon = stMeta.icon;
          const debtMonths = row.debtMonths ?? 0;
          const overdueMonths = row.overdueMonths ?? 0;
          return (
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                <span
                  className="w-9 h-9 rounded-2xl flex items-center justify-center text-xs font-semibold select-none"
                  style={{
                    backgroundColor:
                      row.type === 'BUSINESS' ? 'var(--md3-accent-container)' : 'var(--bg-subtle)',
                    color: row.type === 'BUSINESS' ? 'var(--brand-accent)' : 'var(--text-primary)',
                  }}
                >
                  {getInitials(row.fullName)}
                </span>
                <span
                  title={stMeta.label}
                  className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center ring-2 ring-[var(--bg-surface)]"
                  style={{ backgroundColor: stMeta.solid, color: '#ffffff' }}
                >
                  <StatusIcon className="w-2.5 h-2.5" strokeWidth={2.8} />
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap sm:flex-nowrap">
                  <span className="text-sm font-semibold truncate" title={row.fullName}>
                    {row.fullName}
                  </span>
                  <span
                    title={
                      debtMonths > 0
                        ? overdueMonths > 0
                          ? `${debtMonths} recibo(s) pendientes (${overdueMonths} vencido(s))`
                          : `${debtMonths} recibo(s) pendientes`
                        : 'Sin meses pendientes'
                    }
                    className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none whitespace-nowrap shrink-0 tabular-nums text-white shadow-xs"
                    style={{
                      backgroundColor:
                        debtMonths > 0
                          ? overdueMonths > 0
                            ? '#b91c1c'
                            : '#dc2626'
                          : '#16a34a',
                    }}
                  >
                    {formatDebtMonthsLabel(debtMonths)}
                  </span>
                </div>
                <div
                  className="text-[11px] font-mono tabular-nums truncate mt-0.5"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {row.code ?? 'Sin código'}
                  {row.documentNumber
                    ? ` · ${row.documentType ?? 'ID'} ${row.documentNumber}`
                    : ''}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        key: 'debtCents',
        label: 'Deuda',
        sortable: true,
        csvValue: (row) => {
          const cents = row.debtCents ?? 0;
          const currency = row.debtCurrency ?? row.service?.currency ?? 'PEN';
          return formatServicePrice(cents, currency);
        },
        render: (row) => {
          const cents = row.debtCents ?? 0;
          const currency = row.debtCurrency ?? row.service?.currency ?? 'PEN';
          const months = row.debtMonths ?? 0;
          const hasDebt = cents > 0;
          return (
            <span
              title={
                hasDebt
                  ? `${months} ${months === 1 ? 'recibo pendiente' : 'recibos pendientes'}`
                  : 'Cliente al día'
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums whitespace-nowrap text-white shadow-xs"
              style={{
                backgroundColor: hasDebt ? '#dc2626' : '#16a34a',
              }}
            >
              {formatServicePrice(cents, currency)}
            </span>
          );
        },
      },
      {
        key: 'documentNumber',
        label: 'Num. doc.',
        sortable: true,
        defaultVisible: false,
        csvValue: (row) => row.documentNumber ?? '',
        render: (row) =>
          row.documentNumber ? (
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-mono font-medium tabular-nums">
                {row.documentNumber}
              </div>
              <div className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>
                {row.documentType ?? 'DOC'}
              </div>
            </div>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'billingDay',
        label: 'Día/pago',
        sortable: true,
        align: 'center',
        defaultVisible: false,
        csvValue: (row) => (row.billingDay ? String(row.billingDay) : ''),
        render: (row) =>
          row.billingDay ? (
            <span
              className="inline-flex items-center justify-center min-w-[28px] h-6 px-2 rounded-full text-xs font-bold tabular-nums border"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              {row.billingDay}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'suspension',
        label: 'Suspensión',
        align: 'center',
        defaultVisible: false,
        csvValue: (row) => (row.status === 'SUSPENDED' ? 'Suspendido' : row.autoBillingEnabled ? `Día ${row.billingDay ?? 1} +${row.billingDueDays ?? 15}d` : ''),
        render: (row) =>
          row.status === 'SUSPENDED' ? (
            <span
              title="Cliente suspendido"
              className="inline-flex items-center justify-center w-7 h-7 rounded-xl"
              style={{
                backgroundColor: 'color-mix(in srgb, #dc2626 14%, transparent)',
                color: '#dc2626',
              }}
            >
              <Calendar className="w-3.5 h-3.5" />
            </span>
          ) : row.autoBillingEnabled ? (
            <span
              title={`Corte automático tras vencer (+${row.billingDueDays ?? 15} días desde el día ${row.billingDay ?? 1})`}
              className="inline-flex items-center justify-center w-7 h-7 rounded-xl"
              style={{
                backgroundColor: 'color-mix(in srgb, #f59e0b 15%, transparent)',
                color: '#d97706',
              }}
            >
              <Calendar className="w-3.5 h-3.5" />
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'router',
        label: 'Router',
        defaultVisible: false,
        csvValue: (row) =>
          netDevices.mikrotik.find((d) => d.id === row.mikrotikConnectionId)?.name ??
          diagCache[row.id]?.mikrotik?.deviceName ??
          '',
        render: (row) => {
          const name =
            netDevices.mikrotik.find((d) => d.id === row.mikrotikConnectionId)?.name ??
            diagCache[row.id]?.mikrotik?.deviceName ??
            null;
          return name ? (
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-mono font-medium px-2 py-0.5 rounded-full border max-w-[180px] truncate"
              title={name}
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <Router className="w-3 h-3 shrink-0" style={{ color: '#0284c7' }} />
              <span className="truncate">{name}</span>
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          );
        },
      },
      {
        key: 'serviceId',
        label: 'ID Servicio',
        defaultVisible: false,
        csvValue: (row) => row.service?.code ?? row.serviceId ?? '',
        render: (row) =>
          row.service?.code ? (
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {row.service.code}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'internetPlan',
        label: 'Internet',
        defaultVisible: false,
        csvValue: (row) => {
          const svc = row.service;
          if (!svc) return '';
          const hasInternet =
            svc.category === 'INTERNET' ||
            svc.category === 'BUNDLE' ||
            svc.categories?.includes('INTERNET') ||
            Boolean(svc.downloadMbps);
          if (!hasInternet) return '';
          return [svc.downloadMbps ? `${svc.downloadMbps} Mbps` : null, svc.name]
            .filter(Boolean)
            .join(' | ');
        },
        render: (row) => {
          const svc = row.service;
          const hasInternet =
            svc &&
            (svc.category === 'INTERNET' ||
              svc.category === 'BUNDLE' ||
              svc.categories?.includes('INTERNET') ||
              Boolean(svc.downloadMbps));
          if (!hasInternet || !svc) {
            return (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                —
              </span>
            );
          }
          return (
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
              style={{ color: 'var(--text-primary)' }}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" style={{ color: '#0284c7' }} />
              <span className="truncate max-w-[180px]">
                {svc.downloadMbps ? `${svc.downloadMbps} Mbps · ` : ''}
                {svc.name}
              </span>
            </span>
          );
        },
      },
      {
        key: 'tvPlan',
        label: 'TV',
        defaultVisible: false,
        csvValue: (row) => {
          const svc = row.service;
          const hasTv =
            svc &&
            (svc.category === 'TV' ||
              svc.category === 'BUNDLE' ||
              svc.categories?.includes('TV'));
          return hasTv && svc ? svc.name : '';
        },
        render: (row) => {
          const svc = row.service;
          const hasTv =
            svc &&
            (svc.category === 'TV' ||
              svc.category === 'BUNDLE' ||
              svc.categories?.includes('TV'));
          if (!hasTv || !svc) {
            return (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                —
              </span>
            );
          }
          return (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
              style={{
                backgroundColor: 'color-mix(in srgb, #7c3aed 13%, transparent)',
                color: '#7c3aed',
              }}
            >
              <Tv className="w-3 h-3 shrink-0" />
              TV Activo
            </span>
          );
        },
      },
      {
        key: 'smartolt',
        label: 'SmartOLT',
        defaultVisible: false,
        csvValue: (row) =>
          netDevices.smartolt.find((d) => d.id === row.smartoltConnectionId)?.name ??
          diagCache[row.id]?.olt?.deviceName ??
          '',
        render: (row) => {
          const name =
            netDevices.smartolt.find((d) => d.id === row.smartoltConnectionId)?.name ??
            diagCache[row.id]?.olt?.deviceName ??
            null;
          return name ? (
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded-full border max-w-[170px] truncate"
              title={name}
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <Wifi className="w-3 h-3 shrink-0" style={{ color: '#059669' }} />
              <span className="truncate">{name}</span>
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          );
        },
      },
      {
        key: 'onuSerial',
        label: 'ONU SN',
        defaultVisible: false,
        csvValue: (row) => row.onuSerial ?? diagCache[row.id]?.olt?.onuSerial ?? '',
        render: (row) => {
          const sn = row.onuSerial ?? diagCache[row.id]?.olt?.onuSerial ?? null;
          return sn ? (
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {sn}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          );
        },
      },
      {
        key: 'ipAddress',
        label: 'IP Address',
        defaultVisible: false,
        csvValue: (row) => diagCache[row.id]?.mikrotik?.ipAddress ?? '',
        render: (row) => {
          const ip = diagCache[row.id]?.mikrotik?.ipAddress ?? null;
          return ip ? (
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {ip}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          );
        },
      },
      {
        key: 'macAddress',
        label: 'MAC',
        defaultVisible: false,
        csvValue: (row) => diagCache[row.id]?.mikrotik?.callerId ?? '',
        render: (row) => {
          const mac = diagCache[row.id]?.mikrotik?.callerId ?? null;
          return mac ? (
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {mac}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          );
        },
      },
      {
        key: 'pppoeUsername',
        label: 'PPPoE',
        defaultVisible: false,
        csvValue: (row) => row.pppoeUsername ?? '',
        render: (row) =>
          row.pppoeUsername ? (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-full border max-w-[160px] truncate"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <Router className="w-3 h-3 shrink-0 text-emerald-500" />
              <span className="truncate">{row.pppoeUsername}</span>
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'address',
        label: 'Dirección',
        defaultVisible: false,
        csvValue: (row) => row.address ?? '',
        render: (row) => {
          const query = [row.address, row.zone, row.city].filter(Boolean).join(', ');
          return row.address ? (
            <div className="flex items-center gap-1.5 min-w-0 max-w-[240px]">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-rose-500" />
              <span className="text-xs truncate" title={row.address}>
                {row.address}
              </span>
              {query && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10.5px] font-semibold shrink-0 hover:underline inline-flex items-center gap-0.5"
                  style={{ color: 'var(--brand-accent)' }}
                >
                  Buscar
                  <Search className="w-2.5 h-2.5" />
                </a>
              )}
            </div>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          );
        },
      },
      {
        key: 'mapsLinks',
        label: 'Mapa',
        defaultVisible: false,
        csvValue: (row) => {
          const query = [row.address, row.zone, row.city].filter(Boolean).join(', ');
          return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
        },
        render: (row) => {
          const query = [row.address, row.zone, row.city].filter(Boolean).join(', ');
          if (!query) {
            return (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                —
              </span>
            );
          }
          const q = encodeURIComponent(query);
          return (
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${q}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 hover:underline"
                style={{ color: '#e11d48' }}
              >
                <MapPin className="w-3 h-3 shrink-0" />
                Maps
              </a>
              <span style={{ color: 'var(--border-strong)' }}>|</span>
              <a
                href={`https://waze.com/ul?q=${q}&navigate=yes`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 hover:underline"
                style={{ color: '#0284c7' }}
              >
                <Navigation className="w-3 h-3 shrink-0" />
                Waze
              </a>
            </div>
          );
        },
      },
      {
        key: 'notes',
        label: 'Observaciones',
        defaultVisible: false,
        csvValue: (row) => row.notes ?? '',
        render: (row) =>
          row.notes ? (
            <span
              className="text-xs truncate block max-w-[200px]"
              title={row.notes}
              style={{ color: 'var(--text-muted)' }}
            >
              {row.notes}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'phone',
        label: 'Teléfono',
        defaultVisible: false,
        csvValue: (row) => row.phone ?? '',
        render: (row) =>
          row.phone ? (
            <a
              href={`tel:${row.phone}`}
              className="text-xs font-medium tabular-nums inline-flex items-center gap-1 hover:underline whitespace-nowrap"
              style={{ color: 'var(--text-primary)' }}
            >
              <Phone className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />
              {row.phone}
            </a>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'contact',
        label: 'Contacto',
        csvValue: (row) => [row.phone, row.email].filter(Boolean).join(' / '),
        render: (row) => (
          <div className="space-y-0.5 min-w-0">
            {row.phone ? (
              <a
                href={`tel:${row.phone}`}
                className="text-xs font-medium tabular-nums truncate inline-flex items-center gap-1 hover:underline"
                style={{ color: 'var(--text-primary)' }}
              >
                <Phone className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                {row.phone}
              </a>
            ) : (
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                —
              </div>
            )}
            <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {row.email ?? 'Sin correo'}
            </div>
          </div>
        ),
      },
      {
        key: 'connection',
        label: 'Conexión',
        csvValue: (row) => {
          const d = diagCache[row.id];
          return d ? d.verdict.title : row.status;
        },
        render: (row) => (
          <ConnectionStatusDots customer={row} diagnostic={diagCache[row.id]} />
        ),
      },
      {
        key: 'network',
        label: 'Red / PPPoE / ONU',
        csvValue: (row) => [row.pppoeUsername, row.onuSerial].filter(Boolean).join(' / '),
        render: (row) =>
          row.pppoeUsername || row.onuSerial ? (
            <div className="space-y-1 min-w-0">
              {row.pppoeUsername && (
                <div className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-full border max-w-[160px] truncate" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                  <Router className="w-3 h-3 shrink-0 text-emerald-500" />
                  <span className="truncate">{row.pppoeUsername}</span>
                </div>
              )}
              {row.onuSerial && (
                <div className="text-[10.5px] font-mono truncate max-w-[160px]" style={{ color: 'var(--text-muted)' }}>
                  ONU: {row.onuSerial}
                </div>
              )}
            </div>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'billing',
        label: 'Facturación',
        csvValue: (row) =>
          row.autoBillingEnabled
            ? `Auto Día ${row.billingDay ?? 1}`
            : 'Manual',
        render: (row) => (
          <div className="space-y-0.5 min-w-0">
            <span
              className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: row.autoBillingEnabled
                  ? 'color-mix(in srgb, #10b981 13%, transparent)'
                  : 'var(--bg-subtle)',
                color: row.autoBillingEnabled ? '#059669' : 'var(--text-muted)',
              }}
            >
              {row.autoBillingEnabled ? `Día ${row.billingDay ?? 1} · Auto` : 'Manual'}
            </span>
            {row.billingDueDays && (
              <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Vence +{row.billingDueDays}d
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'location',
        label: 'Ubicación',
        csvValue: (row) => [row.city, row.zone, row.address].filter(Boolean).join(', '),
        render: (row) => {
          const mapsQuery = [row.address, row.zone, row.city].filter(Boolean).join(', ');
          return (
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs truncate flex items-center gap-1.5">
                <span className="truncate">
                  {[row.city, row.zone].filter(Boolean).join(' · ') || '—'}
                </span>
                {mapsQuery && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Ver ubicación en Google Maps"
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 hover:underline"
                    style={{ color: 'var(--brand-accent)' }}
                  >
                    <MapPin className="w-3 h-3" />
                    Mapa
                  </a>
                )}
              </div>
              {row.address && (
                <div
                  className="text-[11px] truncate max-w-[210px]"
                  title={row.address}
                  style={{ color: 'var(--text-muted)' }}
                >
                  {row.address}
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'type',
        label: 'Tipo',
        sortable: true,
        defaultVisible: false,
        csvValue: (row) => (row.type === 'BUSINESS' ? 'Empresa' : 'Residencial'),
        render: (row) => (
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border whitespace-nowrap"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            {row.type === 'BUSINESS' ? (
              <Building2 className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />
            ) : (
              <User className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
            )}
            {row.type === 'BUSINESS' ? 'Empresa' : 'Residencial'}
          </span>
        ),
      },
      {
        key: 'service',
        label: 'Servicio',
        csvValue: (row) =>
          row.service
            ? `${row.service.name} (${formatServicePrice(row.service.priceCents, row.service.currency)}${BILLING_SHORT[row.service.billingCycle]})`
            : '',
        render: (row) =>
          row.service ? (
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate max-w-[190px]" title={row.service.name}>
                {row.service.name}
              </div>
              <div
                className="text-[11px] font-mono tabular-nums truncate"
                style={{ color: 'var(--brand-accent)' }}
              >
                {formatServicePrice(row.service.priceCents, row.service.currency)}
                {BILLING_SHORT[row.service.billingCycle]}
              </div>
            </div>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              —
            </span>
          ),
      },
      {
        key: 'createdAt',
        label: 'Registro',
        sortable: true,
        defaultVisible: false,
        csvValue: (row) => new Date(row.createdAt).toLocaleDateString('es-PE'),
        render: (row) => (
          <span className="inline-flex items-center gap-1 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            <Calendar className="w-3 h-3 shrink-0" />
            {new Date(row.createdAt).toLocaleDateString('es-PE')}
          </span>
        ),
      },
      {
        key: 'status',
        label: 'Estado',
        sortable: true,
        csvValue: (row) => STATUS_META[row.status].label,
        render: (row) => {
          const meta = STATUS_META[row.status];
          const StatusIcon = meta.icon;
          return (
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border whitespace-nowrap"
              style={{
                backgroundColor: meta.bg,
                color: meta.color,
                borderColor: meta.border,
              }}
            >
              <StatusIcon className="w-3.5 h-3.5 shrink-0" />
              {meta.label}
            </span>
          );
        },
      },
      {
        key: 'actions',
        label: 'Acciones',
        align: 'right',
        locked: true,
        csvValue: () => '',
        render: (row) => (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setSelected(row)}
              title="Ver detalle"
              aria-label={`Ver detalle de ${row.fullName}`}
              className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.95] shrink-0"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            {canUpdate && (
              <button
                type="button"
                onClick={() => openEditModal(row)}
                title="Editar cliente"
                aria-label={`Editar ${row.fullName}`}
                className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all hover:border-[var(--border-strong)] active:scale-[0.95] shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => void handleDelete(row)}
                title="Eliminar cliente"
                aria-label={`Eliminar ${row.fullName}`}
                className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer transition-all hover:border-[var(--brand-danger)] active:scale-[0.95] shrink-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--brand-danger)',
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ),
      },
    ],
    [canDelete, canUpdate, diagCache, netDevices],
  );

  const modalFormId = 'customer-modal-form';
  const selectedFormService = useMemo(
    () => services.find((s) => s.id === form.serviceId) ?? null,
    [services, form.serviceId],
  );

  const groupByOptions = useMemo<TableGroupOption<CustomerItem>[]>(
    () => [
      { id: 'status', label: 'Estado', getValue: (r) => STATUS_META[r.status].label },
      { id: 'zone', label: 'Zona / Ciudad', getValue: (r) => r.zone || r.city || 'Sin zona' },
      { id: 'service', label: 'Servicio', getValue: (r) => r.service?.name || 'Sin servicio' },
      { id: 'type', label: 'Tipo', getValue: (r) => (r.type === 'BUSINESS' ? 'Empresa' : 'Residencial') },
    ],
    [],
  );

  return (
    <div className="space-y-6 pb-24 md:pb-6 min-w-0">

      {/* Filter Tabs + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0 flex-1">
          <GlobalTabs
            tabs={tabs}
            activeTab={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Filtrar clientes por estado"
          />
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[2.75rem] md:min-h-0 md:h-10 px-5 rounded-full inline-flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer transition-all active:scale-[0.98] shrink-0"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nuevo cliente</span>
          </button>
        )}
      </div>

      {/* Responsive Table (auto-collapsible cards on mobile) */}
      <div className="min-w-0">
        <GlobalDataTable
          rows={filteredRows}
          columns={columns}
          loading={loading}
          emptyMessage={
            statusFilter === 'ALL'
              ? 'Aún no tienes clientes registrados. Crea el primero con "Nuevo cliente".'
              : `No hay clientes en estado "${STATUS_META[statusFilter].label}".`
          }
          searchPlaceholder="Buscar por nombre, código, documento, teléfono, PPPoE, ONU o ciudad..."
          csvFilename="clientes-fastline.csv"
          pageSize={10}
          pageSizeOptions={[10, 25, 50]}
          enableColumnPicker
          columnStorageKey={`fastline.customers_cols.${activeTenantId ?? 'default'}`}
          groupByOptions={groupByOptions}
          selectable={canUpdate || canDelete}
          renderBulkActions={(selectedRows, clear) => (
            <>
              {canUpdate && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleBulkStatus(selectedRows, 'ACTIVE', clear)}
                    className="h-8 px-3 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors"
                    style={{
                      borderColor: 'color-mix(in srgb, #10b981 35%, transparent)',
                      backgroundColor: 'var(--bg-surface)',
                      color: '#059669',
                    }}
                  >
                    Activar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBulkStatus(selectedRows, 'SUSPENDED', clear)}
                    className="h-8 px-3 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors"
                    style={{
                      borderColor: 'color-mix(in srgb, #f59e0b 35%, transparent)',
                      backgroundColor: 'var(--bg-surface)',
                      color: '#d97706',
                    }}
                  >
                    Suspender
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => exportSelectedCsv(selectedRows)}
                className="h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Download className="w-3 h-3" />
                Exportar
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => void handleBulkDelete(selectedRows, clear)}
                  className="h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 border cursor-pointer transition-colors"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--brand-danger) 40%, transparent)',
                    backgroundColor: 'var(--md3-danger-container)',
                    color: 'var(--brand-danger)',
                  }}
                >
                  <Trash2 className="w-3 h-3" />
                  Eliminar ({selectedRows.length})
                </button>
              )}
            </>
          )}
          renderExpandedRow={(row) => {
            const mapsQuery = [row.address, row.zone, row.city].filter(Boolean).join(', ');
            return (
              <div className="space-y-3 text-xs min-w-0">
                <CustomerExpandedNetworkCard
                  customer={row}
                  cachedDiag={diagCache[row.id]}
                  onDiagnosticLoaded={(cid, diag) =>
                    setDiagCache((prev) => ({ ...prev, [cid]: diag }))
                  }
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
                  <div
                    className="rounded-2xl border p-3 space-y-1.5 min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Facturación y Dirección
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-muted)' }}>Cobro:</span>
                      <span className="font-medium tabular-nums">
                        {row.autoBillingEnabled ? `Auto · Día ${row.billingDay ?? 1}` : 'Manual'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="truncate">{row.address || 'Sin dirección'}</span>
                      {mapsQuery && (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold shrink-0 hover:underline"
                          style={{ color: 'var(--brand-accent)' }}
                        >
                          <ExternalLink className="w-3 h-3" />
                          Maps
                        </a>
                      )}
                    </div>
                  </div>

                  <div
                    className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2 min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <Link
                      to="/messages"
                      className="h-8 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 hover:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                      Ir a Mensajes
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSelected(row)}
                      className="h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--brand-primary)',
                        color: 'var(--brand-primary-foreground)',
                      }}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Ver ficha completa
                    </button>
                  </div>
                </div>
              </div>
            );
          }}
          summaryFooter={(list) => {
            const activeCount = list.filter((c) => c.status === 'ACTIVE').length;
            const suspCount = list.filter((c) => c.status === 'SUSPENDED').length;
            const mrrCents = list
              .filter((c) => c.status === 'ACTIVE' && c.service)
              .reduce((acc, c) => acc + (c.service?.priceCents ?? 0), 0);
            return (
              <>
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span>
                    Total: <strong style={{ color: 'var(--text-primary)' }}>{list.length}</strong>
                  </span>
                  <span>
                    Activos: <strong style={{ color: '#059669' }}>{activeCount}</strong>
                  </span>
                  <span>
                    Suspendidos: <strong style={{ color: '#d97706' }}>{suspCount}</strong>
                  </span>
                </div>
                <div className="tabular-nums">
                  Facturación mensual activa:{' '}
                  <strong style={{ color: 'var(--brand-accent)' }}>
                    {formatServicePrice(mrrCents, 'PEN')}
                  </strong>
                </div>
              </>
            );
          }}
          mobileVisibleFields={3}
        />
      </div>

      {/* Create / Edit Drawer (right side on desktop via GlobalOffCanvas, portaled outside any parent form) */}
      <GlobalOffCanvas
        open={modalOpen}
        onClose={() => {
          if (!submitting) setModalOpen(false);
        }}
        title={editing ? `Editar cliente · ${editing.code ?? editing.fullName}` : 'Nuevo cliente'}
        wide
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setModalOpen(false)}
              className="min-h-[2.75rem] md:min-h-0 md:h-9 px-4 rounded-full text-xs font-medium border cursor-pointer transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              form={modalFormId}
              disabled={submitting}
              className="min-h-[2.75rem] md:min-h-0 md:h-9 px-5 rounded-full text-xs font-semibold cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {submitting ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear cliente'}
            </button>
          </div>
        }
      >
        <form
          id={modalFormId}
          autoComplete="off"
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 min-w-0"
        >
          {/* Mode Switcher: Facturalo.pe Lookup vs Manual Entry (Create mode only) */}
          {!editing && (
            <div className="space-y-3 min-w-0">
              <div
                className="grid grid-cols-2 gap-1 p-1 rounded-full border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setEntryMode('lookup')}
                  className={`min-h-[2.5rem] px-3 rounded-full text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150 ${
                    entryMode === 'lookup' ? 'font-semibold' : 'font-medium opacity-70 hover:opacity-100'
                  }`}
                  style={
                    entryMode === 'lookup'
                      ? {
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }
                      : { color: 'var(--text-primary)' }
                  }
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Buscar Online</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('manual')}
                  className={`min-h-[2.5rem] px-3 rounded-full text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150 ${
                    entryMode === 'manual' ? 'font-semibold' : 'font-medium opacity-70 hover:opacity-100'
                  }`}
                  style={
                    entryMode === 'manual'
                      ? {
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          boxShadow: 'var(--md3-elevation-1)',
                        }
                      : { color: 'var(--text-primary)' }
                  }
                >
                  <UserPen className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Registro manual</span>
                </button>
              </div>

              {entryMode === 'lookup' && (
                <div
                  className="p-3.5 rounded-2xl border space-y-3 min-w-0"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--brand-accent) 28%, transparent)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Consulta rápida (RENIEC / SUNAT)</span>
                    <div
                      className="inline-flex p-0.5 rounded-full border"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      {(['DNI', 'RUC'] as const).map((dt) => {
                        const active = lookupDocType === dt;
                        return (
                          <button
                            key={dt}
                            type="button"
                            onClick={() => {
                              setLookupDocType(dt);
                              setLookupError(null);
                            }}
                            className="px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors"
                            style={
                              active
                                ? {
                                    backgroundColor: 'var(--brand-primary)',
                                    color: 'var(--brand-primary-foreground)',
                                  }
                                : { color: 'var(--text-muted)' }
                            }
                          >
                            {dt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {facturaloEnabled === false && (
                    <div
                      className="px-3 py-2 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>Facturalo.pe aún no está activo o falta el token.</span>
                      <Link
                        to="/settings"
                        onClick={() => setModalOpen(false)}
                        className="font-semibold underline underline-offset-2 shrink-0"
                        style={{ color: 'var(--brand-accent)' }}
                      >
                        Ir a Conexiones API
                      </Link>
                    </div>
                  )}

                  <div className="flex items-center gap-2 min-w-0">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        style={{ color: 'var(--text-muted)' }}
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={lookupDocType === 'RUC' ? 11 : 8}
                        value={lookupQuery}
                        {...NO_AUTOFILL_INPUT_PROPS}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '');
                          setLookupQuery(digits);
                          setLookupError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleFacturaloLookup();
                          }
                        }}
                        placeholder={
                          lookupDocType === 'RUC'
                            ? 'Ingresa 11 dígitos de RUC...'
                            : 'Ingresa 8 dígitos de DNI...'
                        }
                        className="w-full min-w-0 h-10 pl-9 pr-3 text-sm font-mono tabular-nums rounded-xl border outline-none transition-all focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={lookupLoading}
                      onClick={() => void handleFacturaloLookup()}
                      className="min-h-[2.75rem] md:min-h-0 md:h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50 shrink-0"
                      style={{
                        backgroundColor: 'var(--brand-accent)',
                        color: '#FFFFFF',
                      }}
                    >
                      {lookupLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>{lookupLoading ? 'Buscando...' : 'Buscar'}</span>
                    </button>
                  </div>

                  {lookupError && (
                    <div
                      className="px-3 py-2 rounded-xl text-[11px] font-medium border"
                      style={{
                        backgroundColor: 'var(--md3-danger-container)',
                        color: 'var(--brand-danger)',
                        borderColor: 'color-mix(in srgb, var(--brand-danger) 28%, transparent)',
                      }}
                    >
                      {lookupError}
                    </div>
                  )}

                  {lookupResult && (
                    <div
                      className="p-3 rounded-xl border flex items-start gap-2.5 text-xs"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        borderColor: 'color-mix(in srgb, var(--brand-accent) 28%, transparent)',
                      }}
                    >
                      <CheckCircle2
                        className="w-4 h-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--brand-accent)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold truncate">{lookupResult.fullName}</div>
                        <div className="text-[11px] opacity-80 tabular-nums mt-0.5">
                          {lookupResult.documentType} {lookupResult.documentNumber}
                          {lookupResult.statusLabel ? ` · ${lookupResult.statusLabel}` : ''}
                          {lookupResult.conditionLabel ? ` (${lookupResult.conditionLabel})` : ''}
                        </div>
                        {lookupResult.address ? (
                          <div className="text-[11px] opacity-80 mt-0.5 break-words">
                            Dirección: {lookupResult.address}
                          </div>
                        ) : (
                          <div className="text-[11px] opacity-70 mt-0.5">
                            La API no reportó dirección para este documento; complétala manualmente abajo.
                          </div>
                        )}
                        <div className="text-[11px] opacity-75 mt-0.5">
                          Datos autocompletados abajo. Agrega teléfono o correo si lo deseas.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {formError && (
            <div
              className="px-3.5 py-2.5 rounded-2xl text-xs font-medium border"
              style={{
                backgroundColor: 'var(--md3-danger-container)',
                color: 'var(--brand-danger)',
                borderColor: 'color-mix(in srgb, var(--brand-danger) 28%, transparent)',
              }}
            >
              {formError}
            </div>
          )}

          {/* Type & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Tipo de cliente
              </label>
              <select
                value={form.type}
                onChange={(e) =>
                  setForm((p) => ({ ...p, type: e.target.value as CustomerType }))
                }
                className="ui-select w-full min-w-0 h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="RESIDENTIAL">Residencial</option>
                <option value="BUSINESS">Empresa</option>
              </select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Estado
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value as CustomerStatus }))
                }
                className="ui-select w-full min-w-0 h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="ACTIVE">Activo</option>
                <option value="PENDING">Pendiente</option>
                <option value="SUSPENDED">Suspendido</option>
                <option value="INACTIVE">Inactivo</option>
              </select>
            </div>
          </div>

          <GlobalInputField
            label="Nombre completo o razón social"
            placeholder="Ej. María Fernanda Gómez"
            value={form.fullName}
            onChange={(v) => setForm((p) => ({ ...p, fullName: v }))}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Tipo doc.
              </label>
              <select
                value={form.documentType}
                onChange={(e) => setForm((p) => ({ ...p, documentType: e.target.value }))}
                className="ui-select w-full min-w-0 h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {DOCUMENT_TYPES.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 min-w-0">
              <GlobalInputField
                label="Número de documento"
                placeholder="Ej. 1020304050"
                value={form.documentNumber}
                onChange={(v) => setForm((p) => ({ ...p, documentNumber: v }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <GlobalInputField
              label="Código interno"
              placeholder="Automático (ej. CLI-0001)"
              value={form.code}
              onChange={(v) => setForm((p) => ({ ...p, code: v }))}
              hint="Opcional. Si lo dejas vacío se genera automáticamente."
            />
            <GlobalInputField
              label="Correo electrónico"
              type="email"
              placeholder="cliente@ejemplo.com"
              value={form.email}
              onChange={(v) => setForm((p) => ({ ...p, email: v }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <GlobalInputField
              label="Teléfono principal"
              type="tel"
              placeholder="Ej. +57 300 123 4567"
              value={form.phone}
              onChange={(v) => setForm((p) => ({ ...p, phone: v }))}
            />
            <GlobalInputField
              label="Teléfono secundario"
              type="tel"
              placeholder="Opcional"
              value={form.secondaryPhone}
              onChange={(v) => setForm((p) => ({ ...p, secondaryPhone: v }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <GlobalInputField
              label="Ciudad / Municipio"
              placeholder="Ej. Medellín"
              value={form.city}
              onChange={(v) => setForm((p) => ({ ...p, city: v }))}
            />
            <GlobalInputField
              label="Barrio / Zona"
              placeholder="Ej. El Poblado"
              value={form.zone}
              onChange={(v) => setForm((p) => ({ ...p, zone: v }))}
            />
          </div>

          <GlobalInputField
            label="Dirección de instalación / domicilio"
            placeholder="Ej. Calle 10 # 43A-25 Apto 302"
            value={form.address}
            onChange={(v) => setForm((p) => ({ ...p, address: v }))}
          />

          {/* Assigned Service Selector + Mini Preview Card */}
          <div className="space-y-2.5 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Servicio asignado
                </label>
                {services.length === 0 && (
                  <Link
                    to="/services"
                    onClick={() => setModalOpen(false)}
                    className="text-[11px] font-semibold underline underline-offset-2"
                    style={{ color: 'var(--brand-accent)' }}
                  >
                    Crear servicio
                  </Link>
                )}
              </div>
              <select
                value={form.serviceId}
                onChange={(e) => setForm((p) => ({ ...p, serviceId: e.target.value }))}
                className="ui-select w-full min-w-0 h-10 px-3 text-sm rounded-lg border outline-none focus:border-[var(--brand-accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Sin servicio asignado</option>
                {services.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.name} — {formatServicePrice(svc.priceCents, svc.currency)}
                    {BILLING_SHORT[svc.billingCycle]}
                  </option>
                ))}
              </select>
            </div>

            {selectedFormService && (() => {
              const SvcIcon = SERVICE_CATEGORY_ICON[selectedFormService.category] ?? Package;
              const hasSpeed = Boolean(
                selectedFormService.downloadMbps || selectedFormService.uploadMbps,
              );
              return (
                <div
                  className="p-3.5 rounded-2xl border space-y-2.5 min-w-0"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--brand-accent) 32%, transparent)',
                    backgroundColor: 'var(--md3-accent-container)',
                  }}
                >
                  <div className="flex items-center justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: 'var(--brand-accent)',
                          color: '#FFFFFF',
                        }}
                      >
                        <SvcIcon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {selectedFormService.name}
                        </div>
                        <div
                          className="text-[10.5px] font-mono tabular-nums truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {selectedFormService.code ?? 'Sin código'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold tabular-nums">
                        {formatServicePrice(
                          selectedFormService.priceCents,
                          selectedFormService.currency,
                        )}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {BILLING_SHORT[selectedFormService.billingCycle]}
                      </div>
                    </div>
                  </div>
                  {hasSpeed && (
                    <div className="flex items-center gap-3 text-[11px] font-medium tabular-nums pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <ArrowDown className="w-3 h-3" style={{ color: 'var(--brand-accent)' }} />
                        {selectedFormService.downloadMbps ?? 0} Mbps
                      </span>
                      <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                        <ArrowUp className="w-3 h-3" />
                        {selectedFormService.uploadMbps ?? 0} Mbps
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Automatic Receipt Scheduling */}
          <div
            className="rounded-2xl border p-4 space-y-3"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <Md3Switch
              checked={form.autoBillingEnabled}
              onChange={(next) => setForm((p) => ({ ...p, autoBillingEnabled: next }))}
              label="Emitir recibo automáticamente"
              description="Genera el recibo mensual con IGV (18%) y velocidad garantizada (70%)."
            />

            {form.autoBillingEnabled && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      Día de emisión (1 – 28)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={28}
                      value={form.billingDay}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          billingDay: Math.min(28, Math.max(1, Number(e.target.value) || 1)),
                        }))
                      }
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums rounded-full border outline-none focus:border-[var(--brand-accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      Plazo vencimiento (días)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={form.billingDueDays}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          billingDueDays: Math.min(60, Math.max(1, Number(e.target.value) || 15)),
                        }))
                      }
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums rounded-full border outline-none focus:border-[var(--brand-accent)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Próxima emisión:{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {(() => {
                      const now = new Date();
                      const day = Math.min(28, Math.max(1, form.billingDay || 1));
                      const next = new Date(
                        now.getFullYear(),
                        now.getDate() > day ? now.getMonth() + 1 : now.getMonth(),
                        day,
                      );
                      return new Intl.DateTimeFormat('es-PE', {
                        day: '2-digit',
                        month: 'long',
                        year: 'numeric',
                      }).format(next);
                    })()}
                  </strong>
                </p>
              </div>
            )}
          </div>

          {/* Conexión de Red (MikroTik / OLT) */}
          <div
            className="rounded-2xl border p-3.5 space-y-3"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
              <div>
                <div className="text-xs font-semibold">Conexión de Red (MikroTik / OLT)</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Vincula al cliente para diagnosticar su señal y sesión en vivo desde Mensajes.
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Usuario PPPoE (MikroTik)
                </label>
                <GlobalInputField
                  value={form.pppoeUsername}
                  {...NO_AUTOFILL_INPUT_PROPS}
                  onChange={(val) => setForm((p) => ({ ...p, pppoeUsername: val }))}
                  placeholder="ej. cliente_jperez"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Serial ONU / ONT (SmartOLT)
                </label>
                <GlobalInputField
                  value={form.onuSerial}
                  {...NO_AUTOFILL_INPUT_PROPS}
                  onChange={(val) => setForm((p) => ({ ...p, onuSerial: val }))}
                  placeholder="ej. ZTEG12345678 / HWTC..."
                />
              </div>

              {netDevices.mikrotik.length > 0 && (
                <div className="min-w-0">
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                    Equipo MikroTik
                  </label>
                  <select
                    value={form.mikrotikConnectionId}
                    onChange={(e) => setForm((p) => ({ ...p, mikrotikConnectionId: e.target.value }))}
                    className="ui-select w-full min-w-0"
                  >
                    <option value="">Automático (predeterminado)</option>
                    {netDevices.mikrotik.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {netDevices.smartolt.length > 0 && (
                <div className="min-w-0">
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                    SmartOLT / OLT
                  </label>
                  <select
                    value={form.smartoltConnectionId}
                    onChange={(e) => setForm((p) => ({ ...p, smartoltConnectionId: e.target.value }))}
                    className="ui-select w-full min-w-0"
                  >
                    <option value="">Automático (predeterminado)</option>
                    {netDevices.smartolt.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Tipo de acceso
                </label>
                <select
                  value={form.networkAccessType}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      networkAccessType: e.target.value as 'PPPOE' | 'ARP' | 'STATIC',
                    }))
                  }
                  className="ui-select w-full min-w-0"
                >
                  <option value="PPPOE">PPPoE</option>
                  <option value="ARP">ARP / Simple Queue</option>
                  <option value="STATIC">IP Estática</option>
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Contraseña PPPoE {editing?.hasPppoePassword ? '(guardada)' : ''}
                </label>
                <GlobalInputField
                  type="password"
                  value={form.pppoePassword}
                  {...NO_AUTOFILL_INPUT_PROPS}
                  onChange={(val) => setForm((p) => ({ ...p, pppoePassword: val }))}
                  placeholder={editing?.hasPppoePassword ? 'Dejar vacío para conservar' : 'Clave PPPoE'}
                />
              </div>

              {routerSubnets.length > 0 && (
                <div className="min-w-0">
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                    Subred IPAM
                  </label>
                  <select
                    value={form.subnetId}
                    onChange={(e) => setForm((p) => ({ ...p, subnetId: e.target.value, ipAddress: '' }))}
                    className="ui-select w-full min-w-0"
                  >
                    <option value="">Sin subred asignada</option>
                    {routerSubnets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.networkId}/{s.prefix} · {s.accessType} ({s.stats.available} libres)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Dirección IP asignada
                </label>
                <div className="flex gap-1.5">
                  <div className="flex-1 min-w-0">
                    <GlobalInputField
                      value={form.ipAddress}
                      {...NO_AUTOFILL_INPUT_PROPS}
                      onChange={(val) => setForm((p) => ({ ...p, ipAddress: val }))}
                      placeholder="192.168.101.2"
                    />
                  </div>
                  {form.subnetId && (
                    <button
                      type="button"
                      disabled={assigningIp}
                      onClick={async () => {
                        setAssigningIp(true);
                        const r = await apiFetch<{ host: { ipAddress: string } }>(
                          `/admin/api/v1/network/subnets/${form.subnetId}/next-available-ip`,
                        );
                        setAssigningIp(false);
                        if (r.ok) {
                          setForm((p) => ({ ...p, ipAddress: r.data.host.ipAddress }));
                          showToast({ variant: 'success', title: `IP libre: ${r.data.host.ipAddress}` });
                        } else {
                          showToast({ variant: 'error', title: 'Sin IPs libres', description: r.error.message });
                        }
                      }}
                      className="h-10 px-3 rounded-xl border text-[11px] font-semibold shrink-0 cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      {assigningIp ? '...' : 'Auto IP'}
                    </button>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  MAC Address
                </label>
                <GlobalInputField
                  value={form.macAddress}
                  {...NO_AUTOFILL_INPUT_PROPS}
                  onChange={(val) => setForm((p) => ({ ...p, macAddress: val }))}
                  placeholder="AA:BB:CC:DD:EE:FF"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Equipo CPE / Propiedad
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="col-span-2 min-w-0">
                    <GlobalInputField
                      value={form.cpeModel}
                      {...NO_AUTOFILL_INPUT_PROPS}
                      onChange={(val) => setForm((p) => ({ ...p, cpeModel: val }))}
                      placeholder="ONT ZTE F670L"
                    />
                  </div>
                  <select
                    value={form.cpeOwnership}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, cpeOwnership: e.target.value as 'ISP' | 'CLIENT' }))
                    }
                    className="ui-select h-10 px-2 rounded-xl border text-[11px]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <option value="ISP">ISP</option>
                    <option value="CLIENT">Cliente</option>
                  </select>
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Red WiFi (SSID)
                </label>
                <GlobalInputField
                  value={form.wifiSsid}
                  {...NO_AUTOFILL_INPUT_PROPS}
                  onChange={(val) => setForm((p) => ({ ...p, wifiSsid: val }))}
                  placeholder="MI_FIBRA_5G"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Clave WiFi {editing?.hasWifiPassword ? '(guardada)' : ''}
                </label>
                <GlobalInputField
                  type="password"
                  value={form.wifiPassword}
                  {...NO_AUTOFILL_INPUT_PROPS}
                  onChange={(val) => setForm((p) => ({ ...p, wifiPassword: val }))}
                  placeholder="Clave WiFi"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.ttlChange}
                    onChange={(e) => setForm((p) => ({ ...p, ttlChange: e.target.checked }))}
                  />
                  Cambiar TTL
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.dnsFilter}
                    onChange={(e) => setForm((p) => ({ ...p, dnsFilter: e.target.checked }))}
                  />
                  Filtro DNS
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={form.autoProvisionMikrotik}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, autoProvisionMikrotik: e.target.checked }))
                    }
                  />
                  Aplicar en MikroTik al guardar
                </label>
              </div>

              {editing && editing.mikrotikConnectionId && (
                <button
                  type="button"
                  disabled={provisioning}
                  onClick={async () => {
                    setProvisioning(true);
                    const prev = await apiFetch<{ commands: string[]; routerName: string }>(
                      `/admin/api/v1/network/customers/${editing.id}/provision`,
                      { method: 'POST', body: JSON.stringify({ mode: 'apply' }) },
                    );
                    setProvisioning(false);
                    if (prev.ok) {
                      showToast({
                        variant: 'success',
                        title: `Aprovisionado en ${prev.data.routerName}`,
                        description: prev.data.commands[0],
                      });
                    } else {
                      showToast({
                        variant: 'error',
                        title: 'Error aprovisionando',
                        description: prev.error.message,
                      });
                    }
                  }}
                  className="h-8 px-3 rounded-full border text-[11px] font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--brand-accent)', color: 'var(--brand-accent)' }}
                >
                  {provisioning ? 'Aplicando...' : 'Aprovisionar ahora en MikroTik'}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Notas internas
            </label>
            <textarea
              rows={3}
              value={form.notes}
              {...NO_AUTOFILL_INPUT_PROPS}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Referencias de ubicación, horario preferido de visita o observaciones..."
              className="w-full min-w-0 px-3 py-2.5 text-sm rounded-xl border outline-none transition-all duration-150 focus:border-[var(--brand-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--brand-accent)_22%,transparent)] resize-none"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </form>
      </GlobalOffCanvas>

      {/* Customer Detail Off-Canvas Drawer */}
      <GlobalOffCanvas
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.fullName ?? 'Detalle del cliente'}
        footer={
          selected && (
            <div className="flex items-center justify-between gap-2 w-full">
              {canDelete ? (
                <button
                  type="button"
                  onClick={() => void handleDelete(selected)}
                  className="min-h-[2.75rem] md:min-h-0 md:h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-[var(--md3-danger-container)]"
                  style={{ color: 'var(--brand-danger)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar</span>
                </button>
              ) : (
                <span />
              )}
              {canUpdate && (
                <button
                  type="button"
                  onClick={() => openEditModal(selected)}
                  className="min-h-[2.75rem] md:min-h-0 md:h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-[0.98]"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar cliente</span>
                </button>
              )}
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-5 min-w-0">
            {/* Hero identity card */}
            <div
              className="p-4 rounded-2xl border flex items-center gap-3.5 min-w-0"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-sm font-semibold shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                {getInitials(selected.fullName)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate">{selected.fullName}</div>
                <div
                  className="text-xs font-mono tabular-nums mt-0.5 truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {selected.code ?? 'Sin código'}
                  {selected.documentNumber
                    ? ` · ${selected.documentType ?? 'ID'} ${selected.documentNumber}`
                    : ''}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                    style={{
                      backgroundColor: STATUS_META[selected.status].bg,
                      color: STATUS_META[selected.status].color,
                      borderColor: STATUS_META[selected.status].border,
                    }}
                  >
                    {STATUS_META[selected.status].label}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {selected.type === 'BUSINESS' ? 'Empresa' : 'Residencial'}
                  </span>
                </div>
              </div>
            </div>

            {/* Assigned Service Card */}
            <div className="space-y-2">
              <div
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Servicio asignado
              </div>
              {selected.service ? (() => {
                const svc = selected.service;
                const SvcIcon = SERVICE_CATEGORY_ICON[svc.category] ?? Package;
                const hasSpeed = Boolean(svc.downloadMbps || svc.uploadMbps);
                return (
                  <div
                    className="rounded-2xl border overflow-hidden min-w-0"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--brand-accent) 32%, transparent)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div
                      className="p-3.5 flex items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--brand-accent)',
                            color: '#FFFFFF',
                          }}
                        >
                          <SvcIcon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{svc.name}</div>
                          <div
                            className="text-[11px] font-mono tabular-nums truncate"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {svc.code ?? 'Sin código'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-base font-bold tabular-nums">
                          {formatServicePrice(svc.priceCents, svc.currency)}
                        </div>
                        <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                          {BILLING_SHORT[svc.billingCycle]}
                        </div>
                      </div>
                    </div>
                    {hasSpeed && (
                      <div
                        className="px-3.5 py-2.5 border-t grid grid-cols-2 gap-2 text-xs font-medium tabular-nums"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex items-center gap-1.5">
                          <ArrowDown className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                          <span>{svc.downloadMbps ?? 0} Mbps bajada</span>
                        </div>
                        <div className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                          <ArrowUp className="w-3.5 h-3.5" />
                          <span>{svc.uploadMbps ?? 0} Mbps subida</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })() : (
                <div
                  className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>Sin servicio asignado todavía.</span>
                  {canUpdate && (
                    <button
                      type="button"
                      onClick={() => openEditModal(selected)}
                      className="font-semibold underline underline-offset-2 cursor-pointer shrink-0"
                      style={{ color: 'var(--brand-accent)' }}
                    >
                      Asignar
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Linked Acta & Contract cards (when installation is finalized) */}
            <CustomerDocumentsSection customer={selected} />

            {/* Quick status change */}
            {canUpdate && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Cambio rápido de estado
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['ACTIVE', 'PENDING', 'SUSPENDED', 'INACTIVE'] as CustomerStatus[]).map((st) => {
                    const isCurrent = selected.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={isCurrent}
                        onClick={() => void handleQuickStatus(selected, st)}
                        className="px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-all disabled:opacity-60 disabled:cursor-default"
                        style={{
                          backgroundColor: isCurrent ? STATUS_META[st].bg : 'var(--bg-canvas)',
                          color: isCurrent ? STATUS_META[st].color : 'var(--text-primary)',
                          borderColor: isCurrent ? STATUS_META[st].border : 'var(--border-subtle)',
                        }}
                      >
                        {STATUS_META[st].label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Contact info (Modern Card) */}
            <div className="space-y-2.5">
              <div
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Contacto
              </div>
              <div
                className="rounded-3xl border p-2 space-y-1.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                {/* Phone Row */}
                <div
                  className="p-2.5 rounded-2xl flex items-center justify-between gap-3 transition-colors"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'color-mix(in srgb, #10b981 13%, transparent)',
                        color: '#059669',
                      }}
                    >
                      <Phone className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className="text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Teléfono
                      </div>
                      <div className="text-xs font-semibold tabular-nums truncate">
                        {selected.phone ?? 'Sin teléfono principal'}
                      </div>
                      {selected.secondaryPhone && (
                        <div
                          className="text-[10.5px] tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Alterno: {selected.secondaryPhone}
                        </div>
                      )}
                    </div>
                  </div>
                  {selected.phone && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(selected.phone || '');
                          showToast({ variant: 'success', title: 'Teléfono copiado' });
                        }}
                        title="Copiar teléfono"
                        className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={`tel:${selected.phone.replace(/\s+/g, '')}`}
                        title="Llamar"
                        className="h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
                          color: '#059669',
                        }}
                      >
                        <Phone className="w-3 h-3" />
                        <span>Llamar</span>
                      </a>
                    </div>
                  )}
                </div>

                {/* Email Row */}
                <div
                  className="p-2.5 rounded-2xl flex items-center justify-between gap-3 transition-colors"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--brand-accent) 13%, transparent)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <Mail className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className="text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Correo electrónico
                      </div>
                      <div className="text-xs font-semibold truncate">
                        {selected.email ?? 'Sin correo registrado'}
                      </div>
                    </div>
                  </div>
                  {selected.email && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(selected.email || '');
                          showToast({ variant: 'success', title: 'Correo copiado' });
                        }}
                        title="Copiar correo"
                        className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={`mailto:${selected.email}`}
                        title="Enviar correo"
                        className="h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        <Mail className="w-3 h-3" />
                        <span>Enviar</span>
                      </a>
                    </div>
                  )}
                </div>

                {/* Address Row */}
                <div
                  className="p-2.5 rounded-2xl flex items-start justify-between gap-3 transition-colors"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'color-mix(in srgb, #f59e0b 14%, transparent)',
                        color: '#b45309',
                      }}
                    >
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div
                        className="text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Dirección
                      </div>
                      <div className="text-xs font-semibold break-words leading-snug">
                        {selected.address ?? 'Sin dirección registrada'}
                      </div>
                      {(selected.city || selected.zone) && (
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {[selected.zone, selected.city].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                  {selected.address && (
                    <button
                      type="button"
                      onClick={() => {
                        const full = [selected.address, selected.zone, selected.city]
                          .filter(Boolean)
                          .join(', ');
                        void navigator.clipboard.writeText(full);
                        showToast({ variant: 'success', title: 'Dirección copiada' });
                      }}
                      title="Copiar dirección"
                      className="h-8 w-8 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0 hover:border-[var(--brand-accent)] transition-colors"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Notas internas
              </div>
              <div
                className="p-3.5 rounded-2xl border text-xs leading-relaxed whitespace-pre-wrap break-words"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: selected.notes ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {selected.notes ?? 'Sin notas registradas para este cliente.'}
              </div>
            </div>

            {/* Metadata */}
            <div
              className="pt-3 border-t flex items-center justify-between text-[11px] tabular-nums"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <span>Creado: {formatDate(selected.createdAt)}</span>
              <span>Actualizado: {formatDate(selected.updatedAt)}</span>
            </div>
          </div>
        )}
      </GlobalOffCanvas>
      <CustomerOnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        services={services}
        onCreated={() => void loadData()}
      />
    </div>
  );
}
