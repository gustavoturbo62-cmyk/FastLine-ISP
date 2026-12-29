import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Barcode,
  Boxes,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  History,
  Layers,
  Package,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Tag,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { GlobalDataTable, type TableColumn } from '../components/GlobalDataTable.js';
import { GlobalInputField } from '../components/GlobalInputField.js';
import { GlobalNumberField } from '../components/GlobalNumberField.js';
import { GlobalContentModal } from '../components/GlobalContentModal.js';
import { BarcodeSvg, generateCode128SvgString } from '../components/inventory/BarcodeSvg.js';
import {
  InventoryCategoriesDrawer,
  type InventoryCategoryItem,
} from '../components/inventory/InventoryCategoriesDrawer.js';
import {
  InventoryProductModal,
  type InventoryProductItem,
} from '../components/inventory/InventoryProductModal.js';

type InvTab = 'catalog' | 'history' | 'assign' | 'requests' | 'barcodes';

interface InventoryStats {
  totalProducts: number;
  totalUnits: number;
  totalValue: number;
  lowStock: number;
  outOfStock: number;
  pendingRequests: number;
}

interface MovementItem {
  id: string;
  productId: string;
  kind: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  status: string;
  supplier: string;
  invoiceNo: string;
  clientName: string;
  contractCode: string;
  serialMac: string;
  staffName: string;
  variantName: string;
  notes: string;
  occurredAt: string;
  product?: { id: string; code: string; name: string; unit: string; currency: string };
}

interface RequestItem {
  id: string;
  kind: 'REQUEST_MORE' | 'RETURN_REQUEST';
  status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  userId: string;
  userName: string;
  productId: string;
  productName: string;
  productCode: string;
  unit: string;
  variantName: string;
  serialMac: string;
  quantity: number;
  condition?: string | null;
  notes: string;
  evidences: Array<{ type: 'image' | 'video'; dataUrl: string; name?: string }>;
  reviewedBy?: string | null;
  reviewNote?: string | null;
  createdAt: string;
}

interface StaffUser {
  id: string;
  fullName: string;
  email: string;
  role: { name: string; slug: string };
}

const MOVEMENT_LABELS: Record<string, { label: string; color: string }> = {
  PURCHASE: { label: 'Compra / Ingreso', color: '#059669' },
  INSTALLATION: { label: 'Instalación', color: '#0284c7' },
  ASSIGNMENT: { label: 'Asignado a mochila', color: '#7c3aed' },
  RETURN: { label: 'Devolución', color: '#0d9488' },
  DAMAGED: { label: 'Dañado / Merma', color: 'var(--brand-danger)' },
  OBSERVATION: { label: 'Observación', color: '#d97706' },
  ADJUSTMENT: { label: 'Ajuste', color: 'var(--text-muted)' },
};

function formatCurrency(val: number, currency = 'PEN') {
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : 'S/';
  return `${sym} ${val.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function InventoryPage() {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [tab, setTab] = useState<InvTab>('catalog');
  const [stats, setStats] = useState<InventoryStats>({
    totalProducts: 0,
    totalUnits: 0,
    totalValue: 0,
    lowStock: 0,
    outOfStock: 0,
    pendingRequests: 0,
  });

  const [products, setProducts] = useState<InventoryProductItem[]>([]);
  const [categories, setCategories] = useState<InventoryCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Todos');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [typeFilter, setTypeFilter] = useState('');

  // Modals / Drawers
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<InventoryProductItem | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  // History / Kardex state
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<InventoryProductItem | null>(null);
  const [movements, setMovements] = useState<MovementItem[]>([]);
  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movForm, setMovForm] = useState({
    productId: '',
    kind: 'PURCHASE' as 'PURCHASE' | 'INSTALLATION' | 'ASSIGNMENT' | 'DAMAGED' | 'OBSERVATION',
    quantity: 1,
    unitCost: 0,
    supplier: '',
    invoiceNo: '',
    serialMac: '',
    staffName: '',
    notes: '',
  });
  const [savingMov, setSavingMov] = useState(false);

  // Assign tab state
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [assignForm, setAssignForm] = useState({
    userId: '',
    productId: '',
    quantity: 1,
    serialMac: '',
    variantName: '',
    notes: '',
  });
  const [assigning, setAssigning] = useState(false);

  // Requests tab state
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  // Barcode tab state
  const [barcodeProductId, setBarcodeProductId] = useState('');
  const [barcodeCopies, setBarcodeCopies] = useState(6);

  const loadCore = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ pageSize: '100' });
    if (search.trim()) params.set('q', search.trim());
    if (categoryFilter !== 'Todos') params.set('category', categoryFilter);
    if (statusFilter !== 'Todos') params.set('status', statusFilter);
    if (typeFilter) params.set('productType', typeFilter);

    const [statsRes, prodRes, catRes] = await Promise.all([
      apiFetch<InventoryStats>('/admin/api/v1/inventory/stats'),
      apiFetch<{ items: InventoryProductItem[] }>(`/admin/api/v1/inventory/products?${params.toString()}`),
      apiFetch<{ categories: InventoryCategoryItem[] }>('/admin/api/v1/inventory/categories'),
    ]);

    if (statsRes.ok) setStats(statsRes.data);
    if (prodRes.ok) {
      setProducts(prodRes.data.items);
      if (!barcodeProductId && prodRes.data.items[0]) {
        setBarcodeProductId(prodRes.data.items[0].id);
      }
    }
    if (catRes.ok) setCategories(catRes.data.categories);
    setLoading(false);
  }, [search, categoryFilter, statusFilter, typeFilter, barcodeProductId]);

  const loadHistory = useCallback(async (q = '') => {
    setHistoryLoading(true);
    const res = await apiFetch<{
      product: InventoryProductItem | null;
      movements: MovementItem[];
    }>(`/admin/api/v1/inventory/history${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
    if (res.ok) {
      setHistoryProduct(res.data.product);
      setMovements(res.data.movements);
    } else if (q.trim()) {
      setHistoryProduct(null);
      setMovements([]);
      showToast({ variant: 'error', title: 'Sin resultados', description: res.error.message });
    }
    setHistoryLoading(false);
  }, [showToast]);

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    const res = await apiFetch<{ requests: RequestItem[] }>('/admin/api/v1/inventory-requests');
    if (res.ok) setRequests(res.data.requests);
    setRequestsLoading(false);
  }, []);

  const loadUsers = useCallback(async () => {
    const res = await apiFetch<StaffUser[]>('/admin/api/v1/users');
    if (res.ok) setStaffUsers(res.data);
  }, []);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (tab === 'history') void loadHistory(historyQuery);
    if (tab === 'requests') void loadRequests();
    if (tab === 'assign') void loadUsers();
  }, [tab, loadHistory, loadRequests, loadUsers]);

  const TABS: ReadonlyArray<GlobalTabItem<InvTab>> = useMemo(
    () => [
      { id: 'catalog', label: 'Catálogo', icon: Boxes, badge: stats.totalProducts },
      { id: 'history', label: 'Kardex', icon: History },
      { id: 'assign', label: 'Asignar a Mochila', icon: UserPlus },
      { id: 'requests', label: 'Solicitudes', icon: ClipboardList, badge: stats.pendingRequests || undefined },
      { id: 'barcodes', label: 'Códigos de barra', icon: Barcode },
    ],
    [stats.totalProducts, stats.pendingRequests],
  );

  async function handleDeleteProduct(p: InventoryProductItem) {
    const ok = await confirm({
      title: 'Eliminar producto',
      description: `¿Eliminar "${p.name}" (${p.code}) del inventario? Esta acción borrará su historial.`,
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/inventory/products/${p.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast({ variant: 'success', title: 'Producto eliminado' });
      void loadCore();
    } else {
      showToast({ variant: 'error', title: 'Error', description: res.error.message });
    }
  }

  async function handleCreateMovement(e: FormEvent) {
    e.preventDefault();
    if (!movForm.productId) {
      showToast({ variant: 'error', title: 'Selecciona un producto' });
      return;
    }
    setSavingMov(true);
    try {
      const res = await apiFetch('/admin/api/v1/inventory/history', {
        method: 'POST',
        body: JSON.stringify(movForm),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Movimiento registrado en Kardex' });
        setMovModalOpen(false);
        void loadCore();
        void loadHistory(historyQuery);
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSavingMov(false);
    }
  }

  async function handleAssignSubmit(e: FormEvent) {
    e.preventDefault();
    if (!assignForm.userId || !assignForm.productId) {
      showToast({ variant: 'error', title: 'Selecciona técnico y producto' });
      return;
    }
    setAssigning(true);
    try {
      const res = await apiFetch('/admin/api/v1/inventory/assign', {
        method: 'POST',
        body: JSON.stringify(assignForm),
      });
      if (res.ok) {
        showToast({ variant: 'success', title: 'Material asignado a la mochila del técnico' });
        setAssignForm((prev) => ({ ...prev, quantity: 1, serialMac: '', variantName: '', notes: '' }));
        void loadCore();
      } else {
        showToast({ variant: 'error', title: 'No se pudo asignar', description: res.error.message });
      }
    } finally {
      setAssigning(false);
    }
  }

  async function handleDecideRequest(reqItem: RequestItem, decision: 'APPROVE' | 'REJECT') {
    setDecidingId(reqItem.id);
    try {
      const res = await apiFetch(`/admin/api/v1/inventory-requests/${reqItem.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        showToast({
          variant: 'success',
          title: decision === 'APPROVE' ? 'Solicitud aprobada' : 'Solicitud rechazada',
        });
        void loadRequests();
        void loadCore();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setDecidingId(null);
    }
  }

  function handlePrintBarcodes() {
    const prod = products.find((p) => p.id === barcodeProductId);
    if (!prod) return;
    const codeValue = prod.barcode || prod.code;
    const svg = generateCode128SvgString(codeValue, 44);
    const labelsHtml = Array.from({ length: Math.max(1, Math.min(60, barcodeCopies)) })
      .map(
        () => `
        <div class="lbl">
          <div class="name">${prod.name}</div>
          <div class="bar">${svg}</div>
          <div class="code">${codeValue} · ${prod.code}</div>
        </div>`,
      )
      .join('');

    const win = window.open('', '_blank', 'width=820,height=640');
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>Etiquetas ${prod.code}</title><style>
      body { font-family: system-ui, sans-serif; margin: 16px; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
      .lbl { border: 1px dashed #cbd5e1; border-radius: 8px; padding: 10px; text-align: center; page-break-inside: avoid; }
      .name { font-size: 11px; font-weight: 600; margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bar { height: 42px; }
      .code { font-family: monospace; font-size: 11px; margin-top: 4px; }
      @media print { .lbl { border-color: #e2e8f0; } }
    </style></head><body><div class="grid">${labelsHtml}</div><script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  }

  const productColumns: TableColumn<InventoryProductItem>[] = [
    {
      key: 'name',
      label: 'Producto',
      render: (p) => (
        <div className="flex items-center gap-2.5 min-w-0">
          {p.photos[0] ? (
            <img
              src={p.photos[0]}
              alt=""
              className="w-9 h-9 rounded-xl object-cover border shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          ) : (
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              <Package className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{p.name}</div>
            <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
              {p.code}
              {p.brand ? ` · ${p.brand}` : ''}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Categoría',
      render: (p) => (
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium"
          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
        >
          {p.category}
        </span>
      ),
    },
    {
      key: 'stock',
      label: 'Stock',
      render: (p) => (
        <div className="tabular-nums text-sm font-semibold">
          {p.stock}{' '}
          <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
            {p.unit}
          </span>
        </div>
      ),
    },
    {
      key: 'price',
      label: 'Costo / Venta',
      render: (p) => (
        <div className="tabular-nums text-xs">
          <div className="font-semibold">{formatCurrency(p.purchasePrice, p.currency)}</div>
          {p.salePrice > 0 && (
            <div style={{ color: 'var(--text-muted)' }}>Venta: {formatCurrency(p.salePrice, p.currency)}</div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Estado',
      render: (p) => {
        const isOut = p.status === 'Agotado' || p.stock <= 0;
        const isLow = p.status === 'Bajo stock';
        const color = isOut ? 'var(--brand-danger)' : isLow ? '#d97706' : '#059669';
        const bg = isOut
          ? 'var(--md3-danger-container)'
          : isLow
          ? 'color-mix(in srgb, #d97706 14%, transparent)'
          : 'color-mix(in srgb, #059669 14%, transparent)';
        return (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
            style={{ backgroundColor: bg, color }}
          >
            {p.status}
          </span>
        );
      },
    },
    {
      key: 'actions',
      label: 'Acciones',
      render: (p) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setEditingProduct(p);
              setProductModalOpen(true);
            }}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
            title="Editar"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteProduct(p)}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--md3-danger-container)] cursor-pointer"
            style={{ color: 'var(--brand-danger)' }}
            title="Eliminar"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const movementColumns: TableColumn<MovementItem>[] = [
    {
      key: 'date',
      label: 'Fecha',
      render: (m) => (
        <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {new Date(m.occurredAt).toLocaleString('es-PE', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      ),
    },
    {
      key: 'kind',
      label: 'Movimiento',
      render: (m) => {
        const meta = MOVEMENT_LABELS[m.kind] || { label: m.kind, color: 'var(--text-primary)' };
        return (
          <span className="text-xs font-semibold" style={{ color: meta.color }}>
            {meta.label}
          </span>
        );
      },
    },
    {
      key: 'product',
      label: 'Producto',
      render: (m) => (
        <div className="text-xs font-medium truncate">
          {m.product?.name || historyProduct?.name || '—'}
        </div>
      ),
    },
    {
      key: 'qty',
      label: 'Cantidad',
      render: (m) => <span className="text-sm font-semibold tabular-nums">{m.quantity}</span>,
    },
    {
      key: 'detail',
      label: 'Responsable / Detalle',
      render: (m) => (
        <div className="text-xs truncate max-w-[260px]" title={m.notes}>
          {m.staffName || m.supplier || m.clientName || '—'}
          {m.serialMac ? ` · SN: ${m.serialMac}` : ''}
        </div>
      ),
    },
  ];

  const selectedBarcodeProd = products.find((p) => p.id === barcodeProductId) || products[0] || null;
  const selectedAssignProd = products.find((p) => p.id === assignForm.productId) || null;

  return (
    <div className="space-y-5 min-w-0">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Productos registrados',
            value: String(stats.totalProducts),
            sub: `${stats.totalUnits} unidades en almacén`,
            icon: Boxes,
            color: 'var(--brand-accent)',
          },
          {
            label: 'Valor del inventario',
            value: formatCurrency(stats.totalValue),
            sub: 'Costo acumulado en stock',
            icon: DollarSign,
            color: '#059669',
          },
          {
            label: 'Stock bajo / agotado',
            value: `${stats.lowStock + stats.outOfStock}`,
            sub: `${stats.outOfStock} agotados · ${stats.lowStock} bajos`,
            icon: AlertTriangle,
            color: stats.outOfStock > 0 ? 'var(--brand-danger)' : '#d97706',
          },
          {
            label: 'Solicitudes pendientes',
            value: String(stats.pendingRequests),
            sub: 'Reposición y devoluciones',
            icon: ClipboardList,
            color: '#7c3aed',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border p-4 flex items-start justify-between gap-3 min-w-0"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                {kpi.label}
              </div>
              <div className="text-xl font-bold tabular-nums mt-1 truncate">{kpi.value}</div>
              <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {kpi.sub}
              </div>
            </div>
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `color-mix(in srgb, ${kpi.color} 14%, transparent)`,
                color: kpi.color,
              }}
            >
              <kpi.icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </div>

      {/* Tabs + Primary Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 min-w-0">
        <GlobalTabs tabs={TABS} activeTab={tab} onChange={setTab} />
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCategoriesOpen(true)}
            className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Tag className="w-3.5 h-3.5" />
            Categorías
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setProductModalOpen(true);
            }}
            className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Plus className="w-4 h-4" />
            Nuevo producto
          </button>
        </div>
      </div>

      {/* TAB: CATALOG */}
      {tab === 'catalog' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <GlobalInputField
              label=""
              value={search}
              onChange={setSearch}
              placeholder="Buscar por nombre, SKU, marca..."
              leadingIcon={<Search className="w-4 h-4" />}
            />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="ui-select h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="Todos">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="ui-select h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="Todos">Todos los estados</option>
              <option value="Activo">Activo</option>
              <option value="Bajo stock">Bajo stock</option>
              <option value="Agotado">Agotado</option>
              <option value="Inactivo">Inactivo</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="ui-select h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Todos los tipos</option>
              <option value="SIMPLE">Equipo / Simple</option>
              <option value="BULK">Granel / Metros</option>
              <option value="EPP">EPP / Tallas</option>
            </select>
          </div>

          <GlobalDataTable
            columns={productColumns}
            rows={products}
            loading={loading}
            emptyMessage="No hay productos registrados en el inventario."
          />
        </div>
      )}

      {/* TAB: KARDEX / HISTORY */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1 min-w-0">
              <GlobalInputField
                label=""
                value={historyQuery}
                onChange={setHistoryQuery}
                placeholder="Buscar producto por SKU, código de barras o nombre..."
                leadingIcon={<Search className="w-4 h-4" />}
              />
            </div>
            <button
              type="button"
              onClick={() => void loadHistory(historyQuery)}
              className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              Consultar
            </button>
            <button
              type="button"
              onClick={() => {
                setMovForm((prev) => ({
                  ...prev,
                  productId: historyProduct?.id || products[0]?.id || '',
                }));
                setMovModalOpen(true);
              }}
              className="h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
              Registrar movimiento
            </button>
          </div>

          <GlobalDataTable
            columns={movementColumns}
            rows={movements}
            loading={historyLoading}
            emptyMessage="No hay movimientos registrados todavía."
          />
        </div>
      )}

      {/* TAB: ASSIGN TO BACKPACK */}
      {tab === 'assign' && (
        <form
          onSubmit={handleAssignSubmit}
          autoComplete="off"
          className="rounded-3xl border p-5 space-y-4 max-w-2xl"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
            >
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold">Asignar material / equipo a mochila</div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Descuenta del almacén principal y acredita en custodia al técnico seleccionado.
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                Técnico / Personal *
              </label>
              <select
                required
                value={assignForm.userId}
                onChange={(e) => setAssignForm((p) => ({ ...p, userId: e.target.value }))}
                className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Seleccionar usuario...</option>
                {staffUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role.name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                Producto en almacén *
              </label>
              <select
                required
                value={assignForm.productId}
                onChange={(e) => setAssignForm((p) => ({ ...p, productId: e.target.value }))}
                className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="">Seleccionar producto...</option>
                {products
                  .filter((p) => p.stock > 0)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.stock} {p.unit} disp.)
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GlobalNumberField
              label="Cantidad *"
              value={assignForm.quantity}
              onChange={(v) => setAssignForm((p) => ({ ...p, quantity: v }))}
              min={0.1}
              max={selectedAssignProd?.stock || undefined}
              step={selectedAssignProd?.productType === 'BULK' ? 0.5 : 1}
            />
            <GlobalInputField
              label="Serie / MAC (opcional)"
              value={assignForm.serialMac}
              onChange={(v) => setAssignForm((p) => ({ ...p, serialMac: v }))}
              placeholder="Ej. HWTC123456"
            />
            <GlobalInputField
              label="Talla / Variante"
              value={assignForm.variantName}
              onChange={(v) => setAssignForm((p) => ({ ...p, variantName: v }))}
              placeholder="Solo si aplica"
            />
          </div>

          <GlobalInputField
            label="Observación"
            value={assignForm.notes}
            onChange={(v) => setAssignForm((p) => ({ ...p, notes: v }))}
            placeholder="Nota de entrega para el técnico"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={assigning}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Send className="w-3.5 h-3.5" />
              {assigning ? 'Asignando...' : 'Asignar a mochila'}
            </button>
          </div>
        </form>
      )}

      {/* TAB: REQUESTS */}
      {tab === 'requests' && (
        <div className="space-y-3">
          {requestsLoading ? (
            <div className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>
              Cargando solicitudes...
            </div>
          ) : requests.length === 0 ? (
            <div
              className="rounded-3xl border p-8 text-center text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-muted)',
              }}
            >
              No hay solicitudes de reposición o devolución registradas.
            </div>
          ) : (
            requests.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                      style={{
                        backgroundColor:
                          r.kind === 'REQUEST_MORE'
                            ? 'var(--md3-accent-container)'
                            : 'color-mix(in srgb, #d97706 14%, transparent)',
                        color: r.kind === 'REQUEST_MORE' ? 'var(--brand-accent)' : '#d97706',
                      }}
                    >
                      {r.kind === 'REQUEST_MORE' ? 'Reposición' : `Devolución (${r.condition || 'BUENO'})`}
                    </span>
                    <span className="text-sm font-semibold">{r.productName}</span>
                    <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                      {r.productCode}
                    </span>
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Técnico: <strong>{r.userName}</strong> · Cantidad:{' '}
                    <strong className="tabular-nums">
                      {r.quantity} {r.unit}
                    </strong>
                    {r.serialMac ? ` · SN: ${r.serialMac}` : ''}
                  </div>
                  {r.notes && <div className="text-xs italic">{r.notes}</div>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {r.status === 'PENDIENTE' ? (
                    <>
                      <button
                        type="button"
                        disabled={decidingId === r.id}
                        onClick={() => void handleDecideRequest(r, 'REJECT')}
                        className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--brand-danger)' }}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Rechazar
                      </button>
                      <button
                        type="button"
                        disabled={decidingId === r.id}
                        onClick={() => void handleDecideRequest(r, 'APPROVE')}
                        className="h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aprobar
                      </button>
                    </>
                  ) : (
                    <span
                      className="px-3 py-1 rounded-full text-xs font-semibold"
                      style={{
                        backgroundColor:
                          r.status === 'APROBADA'
                            ? 'color-mix(in srgb, #059669 14%, transparent)'
                            : 'var(--md3-danger-container)',
                        color: r.status === 'APROBADA' ? '#059669' : 'var(--brand-danger)',
                      }}
                    >
                      {r.status}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: BARCODES */}
      {tab === 'barcodes' && (
        <div
          className="rounded-3xl border p-5 space-y-4 max-w-2xl"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                Producto
              </label>
              <select
                value={barcodeProductId}
                onChange={(e) => setBarcodeProductId(e.target.value)}
                className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <GlobalNumberField
              label="Copias"
              value={barcodeCopies}
              onChange={setBarcodeCopies}
              min={1}
              max={60}
            />
          </div>

          {selectedBarcodeProd && (
            <div className="rounded-2xl border p-6 bg-white text-black flex flex-col items-center gap-2">
              <div className="text-xs font-semibold text-center">{selectedBarcodeProd.name}</div>
              <div className="w-64 h-16">
                <BarcodeSvg value={selectedBarcodeProd.barcode || selectedBarcodeProd.code} />
              </div>
              <div className="text-xs font-mono">
                {selectedBarcodeProd.barcode || selectedBarcodeProd.code} · {selectedBarcodeProd.code}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!selectedBarcodeProd}
              onClick={handlePrintBarcodes}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Printer className="w-4 h-4" />
              Imprimir etiquetas ({barcodeCopies})
            </button>
          </div>
        </div>
      )}

      {/* Modals & Drawers */}
      <InventoryProductModal
        open={productModalOpen}
        product={editingProduct}
        categories={categories}
        onClose={() => setProductModalOpen(false)}
        onSaved={() => void loadCore()}
      />

      <InventoryCategoriesDrawer
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={() => void loadCore()}
      />

      <GlobalContentModal
        open={movModalOpen}
        onClose={() => setMovModalOpen(false)}
        title="Registrar movimiento de Kardex"
      >
        <form onSubmit={handleCreateMovement} autoComplete="off" className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Producto *
            </label>
            <select
              required
              value={movForm.productId}
              onChange={(e) => setMovForm((p) => ({ ...p, productId: e.target.value }))}
              className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Seleccionar producto...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name} (Stock: {p.stock})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                Tipo
              </label>
              <select
                value={movForm.kind}
                onChange={(e) => setMovForm((p) => ({ ...p, kind: e.target.value as any }))}
                className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="PURCHASE">Compra / Ingreso (+)</option>
                <option value="INSTALLATION">Instalación (-)</option>
                <option value="DAMAGED">Dañado / Merma (-)</option>
                <option value="OBSERVATION">Observación (-)</option>
              </select>
            </div>
            <GlobalNumberField
              label="Cantidad *"
              value={movForm.quantity}
              onChange={(v) => setMovForm((p) => ({ ...p, quantity: v }))}
              min={0.1}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <GlobalInputField
              label="Proveedor / Responsable"
              value={movForm.supplier}
              onChange={(v) => setMovForm((p) => ({ ...p, supplier: v }))}
            />
            <GlobalInputField
              label="Factura / Serie"
              value={movForm.invoiceNo}
              onChange={(v) => setMovForm((p) => ({ ...p, invoiceNo: v }))}
            />
          </div>
          <GlobalInputField
            label="Notas"
            value={movForm.notes}
            onChange={(v) => setMovForm((p) => ({ ...p, notes: v }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMovModalOpen(false)}
              className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingMov}
              className="h-10 px-5 rounded-full text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {savingMov ? 'Guardando...' : 'Registrar'}
            </button>
          </div>
        </form>
      </GlobalContentModal>
    </div>
  );
}
