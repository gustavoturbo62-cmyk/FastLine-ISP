import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpDown,
  ArrowUpRight,
  Barcode,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  History,
  Package,
  Pencil,
  Plus,
  Printer,
  ScanLine,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  TrendingUp,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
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

type InvTab = 'catalog' | 'barcodes' | 'assign' | 'fixed_assets' | 'history' | 'requests';
type AssignSubMode = 'assign' | 'unassign' | 'transfer';
type KardexSubTab = 'timeline' | 'purchases' | 'installations' | 'staff';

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

interface BackpackHeldItem {
  productId: string;
  code: string;
  name: string;
  unit: string;
  variantName: string;
  serialMac: string;
  quantity: number;
  unitCost: number;
  totalValue: number;
  currency: string;
}

interface BackpackSummary {
  userId: string;
  name: string;
  totalItems: number;
  totalValue: number;
  items: BackpackHeldItem[];
}

const MOVEMENT_LABELS: Record<string, { label: string; color: string }> = {
  PURCHASE: { label: 'Compra / Ingreso', color: '#059669' },
  INSTALLATION: { label: 'Instalación', color: '#0284c7' },
  ASSIGNMENT: { label: 'Asignado a mochila', color: '#7c3aed' },
  RETURN: { label: 'Devolución', color: '#0d9488' },
  DAMAGED: { label: 'Malogrado / Baja', color: 'var(--brand-danger)' },
  OBSERVATION: { label: 'Observación', color: '#d97706' },
  ADJUSTMENT: { label: 'Ajuste', color: 'var(--text-muted)' },
};

function formatCurrency(val: number | null | undefined, currency = 'PEN') {
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : 'S/';
  const num = Number(val);
  const safe = Number.isFinite(num) ? num : 0;
  return `${sym} ${safe.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'US';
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

  // Catalog filters & pagination
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('Todos');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [typeFilter, setTypeFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'code' | 'name' | 'category' | 'stock' | 'price' | 'status'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals / Drawers
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<InventoryProductItem | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [expandedProductIds, setExpandedProductIds] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<{
    productName: string;
    code: string;
    photos: string[];
    index: number;
  } | null>(null);

  // Barcodes tab state
  const [barcodeSearch, setBarcodeSearch] = useState('');
  const [barcodeSelected, setBarcodeSelected] = useState<Record<string, number>>({});
  const [barcodeSettingsOpen, setBarcodeSettingsOpen] = useState(false);
  const [labelWidthMm, setLabelWidthMm] = useState(50);
  const [labelHeightMm, setLabelHeightMm] = useState(25);
  const [labelCols, setLabelCols] = useState(2);
  const [labelGapMm, setLabelGapMm] = useState(2);

  // Assign / Unassign / Transfer tab state
  const [assignMode, setAssignMode] = useState<AssignSubMode>('assign');
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [backpacks, setBackpacks] = useState<BackpackSummary[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [transferToUserId, setTransferToUserId] = useState('');
  const [scannerInput, setScannerInput] = useState('');
  const [assignProductSearch, setAssignProductSearch] = useState('');
  const [assignProductId, setAssignProductId] = useState('');
  const [assignQty, setAssignQty] = useState(1);
  const [assignSerial, setAssignSerial] = useState('');
  const [assignCondition, setAssignCondition] = useState<'BUENO' | 'DANADO' | 'EXTRAVIADO'>('BUENO');
  const [assignNotes, setAssignNotes] = useState('');
  const [assigning, setAssigning] = useState(false);

  // History / Kardex state
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<InventoryProductItem | null>(null);
  const [movements, setMovements] = useState<MovementItem[]>([]);
  const [kardexSubTab, setKardexSubTab] = useState<KardexSubTab>('timeline');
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

  // Requests tab state
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const loadCore = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ pageSize: '200' });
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
        setHistoryProduct((prev) => {
          if (prev) return prev;
          const first = prodRes.data.items[0] ?? null;
          if (first) setHistoryQuery((q) => q || first.code);
          return first;
        });
      } else if (prodRes.error.code !== 'ABORTED') {
        showToast({
          variant: 'error',
          title: 'Error cargando inventario',
          description: prodRes.error.message,
        });
      }
      if (catRes.ok) setCategories(catRes.data.categories);
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, statusFilter, typeFilter, showToast]);

  const loadHistory = useCallback(
    async (queryText?: string, targetProduct?: InventoryProductItem | null) => {
      setHistoryLoading(true);
      const q = (queryText ?? historyQuery).trim();
      const matched =
        targetProduct ??
        products.find(
          (p) =>
            p.code.toLowerCase() === q.toLowerCase() ||
            p.barcode.toLowerCase() === q.toLowerCase() ||
            p.name.toLowerCase().includes(q.toLowerCase()),
        ) ??
        null;

      if (matched) setHistoryProduct(matched);

      const params = new URLSearchParams();
      if (matched) params.set('q', matched.code);
      else if (q) params.set('q', q);

      const res = await apiFetch<{ movements: MovementItem[] }>(
        `/admin/api/v1/inventory/history?${params.toString()}`,
      );
      if (res.ok) setMovements(res.data.movements);
      setHistoryLoading(false);
    },
    [historyQuery, products],
  );

  const loadAssignData = useCallback(async () => {
    const [usersRes, bpRes] = await Promise.all([
      apiFetch<StaffUser[]>('/admin/api/v1/users?limit=100'),
      apiFetch<{ backpacks: BackpackSummary[] }>('/admin/api/v1/inventory/backpack'),
    ]);
    if (usersRes.ok && Array.isArray(usersRes.data)) {
      setStaffUsers(usersRes.data);
      setSelectedUserId((prev) => prev || usersRes.data[0]?.id || '');
      setTransferToUserId((prev) => prev || usersRes.data[1]?.id || '');
    }
    if (bpRes.ok) {
      setBackpacks(bpRes.data.backpacks || []);
    }
  }, []);

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    try {
      const res = await apiFetch<{ requests: RequestItem[] }>('/admin/api/v1/inventory-requests');
      if (res.ok) setRequests(res.data.requests);
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  useEffect(() => {
    const delay = search.trim() ? 300 : 0;
    const timer = setTimeout(() => {
      void loadCore();
    }, delay);
    return () => clearTimeout(timer);
  }, [loadCore, search]);

  useEffect(() => {
    if (tab === 'history') void loadHistory(historyQuery, historyProduct);
    if (tab === 'assign') void loadAssignData();
    if (tab === 'requests') void loadRequests();
  }, [tab, loadHistory, loadAssignData, loadRequests, historyQuery, historyProduct]);

  // Catalog sorting & pagination
  const sortedProducts = useMemo(() => {
    const list = [...products];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'code') cmp = a.code.localeCompare(b.code);
      else if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortBy === 'category') cmp = a.category.localeCompare(b.category);
      else if (sortBy === 'stock') cmp = a.stock - b.stock;
      else if (sortBy === 'price') cmp = a.salePrice - b.salePrice;
      else if (sortBy === 'status') cmp = a.status.localeCompare(b.status);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [products, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedProducts.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedProducts = useMemo(
    () => sortedProducts.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedProducts, safePage, pageSize],
  );

  function toggleSort(col: typeof sortBy) {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
  }

  async function handleDeleteProduct(p: InventoryProductItem) {
    const ok = await confirm({
      title: 'Eliminar producto',
      description: `¿Eliminar "${p.name}" (${p.code}) del inventario? Esta acción borrará su historial.`,
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/inventory/products/${p.id}`, { method: 'DELETE' });
    if (!res.ok) {
      showToast({ variant: 'error', title: 'No se pudo eliminar', description: res.error.message });
      return;
    }
    showToast({ variant: 'success', title: 'Producto eliminado' });
    void loadCore();
  }

  // Barcode helpers
  const filteredBarcodeProducts = useMemo(() => {
    const q = barcodeSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q),
    );
  }, [products, barcodeSearch]);

  const selectedBarcodeCount = Object.values(barcodeSelected).reduce((sum, n) => sum + n, 0);
  const selectedProductCount = Object.keys(barcodeSelected).length;
  const allBarcodesSelected =
    filteredBarcodeProducts.length > 0 &&
    filteredBarcodeProducts.every((p) => (barcodeSelected[p.id] ?? 0) > 0);

  function toggleAllBarcodes() {
    if (allBarcodesSelected) {
      setBarcodeSelected({});
    } else {
      const next: Record<string, number> = {};
      for (const p of filteredBarcodeProducts) next[p.id] = 1;
      setBarcodeSelected(next);
    }
  }

  function handlePrintBarcodes() {
    const labels: InventoryProductItem[] = [];
    for (const [pid, qty] of Object.entries(barcodeSelected)) {
      const p = products.find((x) => x.id === pid);
      if (!p || qty <= 0) continue;
      for (let i = 0; i < qty; i++) labels.push(p);
    }
    if (labels.length === 0) return;

    const cards = labels
      .map((p) => {
        const codeValue = p.barcode || p.code;
        const svg = generateCode128SvgString(codeValue);
        return `
          <div style="width:${labelWidthMm}mm;height:${labelHeightMm}mm;border:1px dashed #d4d4d8;border-radius:4px;padding:2mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;box-sizing:border-box;page-break-inside:avoid;">
            <div style="font-size:8px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p.name}</div>
            <div style="margin-top:2px;max-width:100%;overflow:hidden;">${svg}</div>
            <div style="font-size:8px;font-family:monospace;color:#27272a;margin-top:1px;">${codeValue} · ${formatCurrency(p.salePrice, p.currency)}</div>
          </div>`;
      })
      .join('');

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>Etiquetas de Código de Barras</title>
      <style>body{font-family:system-ui,sans-serif;padding:8mm;margin:0;} .grid{display:grid;grid-template-columns:repeat(${labelCols}, ${labelWidthMm}mm);gap:${labelGapMm}mm;} @media print{body{padding:2mm;}}</style>
      </head><body><div class="grid">${cards}</div><script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  }

  // Assign / Unassign / Transfer helpers
  const selectedUser = staffUsers.find((u) => u.id === selectedUserId) ?? null;
  const selectedBackpack = backpacks.find((b) => b.userId === selectedUserId) ?? null;

  const availableWarehouseProducts = useMemo(() => {
    const q = assignProductSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (p.stock <= 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [products, assignProductSearch]);

  const userHeldItems = useMemo(() => {
    const items = selectedBackpack?.items ?? [];
    const q = assignProductSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        (i.name || '').toLowerCase().includes(q) ||
        (i.code || '').toLowerCase().includes(q) ||
        (i.serialMac || '').toLowerCase().includes(q),
    );
  }, [selectedBackpack, assignProductSearch]);

  function handleQuickScan() {
    const q = scannerInput.trim().toLowerCase();
    if (!q) return;
    const match = products.find(
      (p) =>
        p.barcode.toLowerCase() === q ||
        p.code.toLowerCase() === q ||
        p.name.toLowerCase().includes(q),
    );
    if (!match) {
      showToast({ variant: 'error', title: 'No encontrado', description: `No se halló "${scannerInput}".` });
      return;
    }
    setAssignProductId(match.id);
    setAssignProductSearch(match.code);
    showToast({ variant: 'success', title: `Seleccionado: ${match.name}` });
    setScannerInput('');
  }

  async function handleAssignSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedUserId || !assignProductId) {
      showToast({ variant: 'error', title: 'Selecciona usuario y producto' });
      return;
    }
    setAssigning(true);
    try {
      let endpoint = '/admin/api/v1/inventory/assign';
      let payload: Record<string, unknown> = {
        userId: selectedUserId,
        productId: assignProductId,
        quantity: assignQty,
        serialMac: assignSerial,
        notes: assignNotes,
      };
      if (assignMode === 'unassign') {
        endpoint = '/admin/api/v1/inventory/unassign';
        payload = {
          userId: selectedUserId,
          productId: assignProductId,
          quantity: assignQty,
          serialMac: assignSerial,
          condition: assignCondition,
          notes: assignNotes,
        };
      } else if (assignMode === 'transfer') {
        endpoint = '/admin/api/v1/inventory/transfer';
        payload = {
          fromUserId: selectedUserId,
          toUserId: transferToUserId,
          productId: assignProductId,
          quantity: assignQty,
          serialMac: assignSerial,
          notes: assignNotes,
        };
      }

      const res = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (!res.ok) {
        showToast({ variant: 'error', title: 'Operación fallida', description: res.error.message });
        return;
      }
      showToast({
        variant: 'success',
        title:
          assignMode === 'assign'
            ? 'Asignado a mochila'
            : assignMode === 'unassign'
              ? 'Devuelto a almacén'
              : 'Transferencia completada',
      });
      setAssignQty(1);
      setAssignSerial('');
      setAssignNotes('');
      await Promise.all([loadCore(), loadAssignData()]);
    } finally {
      setAssigning(false);
    }
  }

  // Kardex KPIs
  const kardexKpis = useMemo(() => {
    const purchases = movements
      .filter((m) => m.kind === 'PURCHASE')
      .reduce((s, m) => s + m.quantity, 0);
    const installations = movements
      .filter((m) => m.kind === 'INSTALLATION')
      .reduce((s, m) => s + m.quantity, 0);
    const damaged = movements
      .filter((m) => m.kind === 'DAMAGED')
      .reduce((s, m) => s + m.quantity, 0);
    const observation = movements
      .filter((m) => m.kind === 'OBSERVATION')
      .reduce((s, m) => s + m.quantity, 0);
    const assigned = movements
      .filter((m) => m.kind === 'ASSIGNMENT')
      .reduce((s, m) => s + m.quantity, 0);
    const returned = movements
      .filter((m) => m.kind === 'RETURN')
      .reduce((s, m) => s + m.quantity, 0);
    const inStaff = Math.max(0, assigned - returned);
    const stockAvailable = historyProduct?.stock ?? 0;
    const totalRegistered = Math.max(stockAvailable + installations + inStaff + damaged, purchases);
    return { totalRegistered, stockAvailable, installations, damaged, observation, inStaff };
  }, [movements, historyProduct]);

  const filteredKardexMovements = useMemo(() => {
    if (kardexSubTab === 'purchases') return movements.filter((m) => m.kind === 'PURCHASE');
    if (kardexSubTab === 'installations') return movements.filter((m) => m.kind === 'INSTALLATION');
    if (kardexSubTab === 'staff') {
      return movements.filter((m) => m.kind === 'ASSIGNMENT' || m.kind === 'RETURN');
    }
    return movements;
  }, [movements, kardexSubTab]);

  async function handleSaveMovement(e: FormEvent) {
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
      if (!res.ok) {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
        return;
      }
      showToast({ variant: 'success', title: 'Movimiento registrado' });
      setMovModalOpen(false);
      await Promise.all([loadCore(), loadHistory(historyQuery, historyProduct)]);
    } finally {
      setSavingMov(false);
    }
  }

  async function handleDecideRequest(reqItem: RequestItem, action: 'approve' | 'reject') {
    setDecidingId(reqItem.id);
    try {
      const res = await apiFetch(`/admin/api/v1/inventory-requests/${reqItem.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision: action === 'approve' ? 'APPROVE' : 'REJECT' }),
      });
      if (!res.ok) {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
        return;
      }
      showToast({
        variant: 'success',
        title: action === 'approve' ? 'Solicitud aprobada' : 'Solicitud rechazada',
      });
      await Promise.all([loadRequests(), loadCore()]);
    } finally {
      setDecidingId(null);
    }
  }

  const fixedAssets = useMemo(() => products.filter((p) => p.isFixedAsset), [products]);

  const TOP_TABS: Array<{ id: InvTab; label: string; icon: typeof Boxes; badge?: number }> = [
    { id: 'catalog', label: 'Catálogo', icon: Boxes },
    { id: 'barcodes', label: 'Código de barras', icon: Barcode },
    { id: 'assign', label: 'Asignar / Desasignar', icon: ArrowLeftRight },
    { id: 'fixed_assets', label: 'Activos fijos', icon: Building2 },
    { id: 'history', label: 'Historial', icon: History },
    { id: 'requests', label: 'Solicitudes', icon: ClipboardList, badge: stats.pendingRequests || undefined },
  ];

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Inventario</h1>

      {/* Top Material Design 3 Pill Navigation Bar */}
      <nav
        aria-label="Secciones de inventario"
        className="rounded-full border p-1.5 inline-flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--shadow-xs)',
        }}
      >
        {TOP_TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className="h-9 px-4 rounded-full text-xs inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all"
              style={
                active
                  ? {
                      backgroundColor: 'var(--md3-accent-container)',
                      color: 'var(--brand-accent)',
                      fontWeight: 700,
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: 'var(--text-muted)',
                      fontWeight: 500,
                    }
              }
            >
              <item.icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
              {item.badge ? (
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-bold text-white"
                  style={{ backgroundColor: 'var(--brand-danger)' }}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* ==================== TAB 1: CATÁLOGO ==================== */}
      {tab === 'catalog' && (
        <section
          className="rounded-[28px] border overflow-hidden"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {/* Search + Filters + Categories + New Product (MD3 Pills) */}
          <div className="p-4 flex flex-wrap items-center gap-2.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                aria-label="Buscar producto"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar producto..."
                className="w-full h-10 pl-10 pr-4 text-xs rounded-full border outline-none transition-colors focus:border-[var(--brand-primary)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-all"
              style={{
                borderColor: filtersOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor: filtersOpen ? 'var(--md3-accent-container)' : 'var(--bg-surface)',
                color: filtersOpen ? 'var(--brand-accent)' : 'var(--text-primary)',
              }}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filtros</span>
            </button>

            <button
              type="button"
              onClick={() => setCategoriesOpen(true)}
              className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Categorías</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setProductModalOpen(true);
              }}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all hover:brightness-105 active:scale-[0.98]"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
                boxShadow: '0 6px 16px -6px color-mix(in srgb, var(--brand-primary) 50%, transparent)',
              }}
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo producto</span>
            </button>
          </div>

          {filtersOpen && (
            <div
              className="px-4 py-3 border-b flex flex-wrap items-center gap-2.5"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-subtle)',
              }}
            >
              <select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 px-3.5 text-xs rounded-full border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="Todos">Todas las categorías</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por estado"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 px-3.5 text-xs rounded-full border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="Todos">Todos los estados</option>
                <option value="Activo">Activo</option>
                <option value="Bajo stock">Bajo stock</option>
                <option value="Agotado">Agotado</option>
                <option value="Inactivo">Inactivo</option>
              </select>

              <select
                aria-label="Filtrar por tipo"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 px-3.5 text-xs rounded-full border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="">Todos los tipos</option>
                <option value="SIMPLE">Simple</option>
                <option value="BULK">Granel</option>
                <option value="EPP">EPP</option>
              </select>
            </div>
          )}

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  className="border-b text-[11px] font-semibold"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      aria-label="Seleccionar todos los productos"
                      checked={pagedProducts.length > 0 && pagedProducts.every((p) => selectedIds.includes(p.id))}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? pagedProducts.map((p) => p.id) : [])
                      }
                      className="rounded cursor-pointer"
                    />
                  </th>
                  {(
                    [
                      ['code', 'Código'],
                      ['name', 'Producto'],
                      ['category', 'Categoría'],
                    ] as const
                  ).map(([key, label]) => (
                    <th key={key} className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                      >
                        {label}
                        <ArrowUpDown className="w-3 h-3 opacity-50" />
                      </button>
                    </th>
                  ))}
                  <th className="py-3 px-3">Marca / Modelo</th>
                  <th className="py-3 px-3">Cód. Barras</th>
                  <th className="py-3 px-3">Ubicación</th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('stock')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                    >
                      Stock <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </button>
                  </th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('price')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                    >
                      Precio <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </button>
                  </th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                    >
                      Estado <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right uppercase text-[10px] tracking-wider">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center" style={{ color: 'var(--text-muted)' }}>
                      Cargando productos...
                    </td>
                  </tr>
                ) : pagedProducts.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-16 text-center">
                      <div className="flex flex-col items-center justify-center max-w-xs mx-auto space-y-2.5">
                        <span
                          className="w-11 h-11 rounded-2xl inline-flex items-center justify-center"
                          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          <Package className="w-5 h-5" />
                        </span>
                        <div className="text-sm font-semibold">Aún no hay productos registrados</div>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Agrega equipos, materiales y productos para controlar tu inventario.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProduct(null);
                            setProductModalOpen(true);
                          }}
                          className="mt-1 h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all hover:brightness-105 active:scale-[0.98]"
                          style={{
                            backgroundColor: 'var(--brand-primary)',
                            color: 'var(--brand-primary-foreground)',
                          }}
                        >
                          <Plus className="w-4 h-4" />
                          <span>Crear primer producto</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pagedProducts.map((p) => {
                    const isLow = p.stock > 0 && p.stock <= p.minStock;
                    const isOut = p.stock <= 0;
                    const thumb = p.photos?.[0];
                    return (
                      <tr
                        key={p.id}
                        className="border-b last:border-b-0 hover:bg-[var(--bg-subtle)]/50 transition-colors"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(p.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                              )
                            }
                            className="rounded cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-[11px]">{p.code}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {thumb ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightbox({
                                    productName: p.name,
                                    code: p.code,
                                    photos: p.photos ?? [thumb],
                                    index: 0,
                                  })
                                }
                                title="Ver imágenes del producto"
                                className="w-9 h-9 rounded-lg overflow-hidden border shrink-0 cursor-zoom-in hover:opacity-90 transition-opacity"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                <img src={thumb} alt={p.name} className="w-full h-full object-cover" />
                              </button>
                            ) : (
                              <span
                                className="w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0"
                                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                              >
                                <Package className="w-4 h-4" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="font-medium truncate max-w-[220px]">{p.name}</div>
                              <div className="mt-0.5 flex items-center gap-1.5">
                                <span
                                  className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold"
                                  style={{
                                    backgroundColor:
                                      p.productType === 'BULK'
                                        ? 'color-mix(in srgb, #6366f1 14%, transparent)'
                                        : p.productType === 'EPP'
                                          ? 'color-mix(in srgb, #ea580c 14%, transparent)'
                                          : 'color-mix(in srgb, var(--brand-accent) 14%, transparent)',
                                    color:
                                      p.productType === 'BULK'
                                        ? '#4f46e5'
                                        : p.productType === 'EPP'
                                          ? '#ea580c'
                                          : 'var(--brand-accent)',
                                  }}
                                >
                                  {p.productType === 'BULK'
                                    ? 'Granel'
                                    : p.productType === 'EPP'
                                      ? 'EPP'
                                      : 'Simple'}
                                </span>
                                {p.photos && p.photos.length > 1 && (
                                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                    {p.photos.length} fotos
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                          >
                            {p.category}
                          </span>
                        </td>
                        <td className="py-3 px-3" style={{ color: 'var(--text-muted)' }}>
                          {[p.brand, p.model].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {p.barcode || '—'}
                        </td>
                        <td className="py-3 px-3" style={{ color: 'var(--text-muted)' }}>
                          {p.location || '—'}
                        </td>
                        <td className="py-3 px-3 font-semibold tabular-nums">
                          {p.stock}{' '}
                          <span className="text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                            {p.unit}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-semibold tabular-nums">
                          {formatCurrency(p.salePrice, p.currency)}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{
                              backgroundColor: isOut
                                ? 'color-mix(in srgb, var(--brand-danger) 14%, transparent)'
                                : isLow
                                  ? 'color-mix(in srgb, #f59e0b 16%, transparent)'
                                  : 'color-mix(in srgb, #10b981 14%, transparent)',
                              color: isOut ? 'var(--brand-danger)' : isLow ? '#d97706' : '#059669',
                            }}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Editar ${p.name}`}
                              title="Editar"
                              onClick={() => {
                                setEditingProduct(p);
                                setProductModalOpen(true);
                              }}
                              className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Eliminar ${p.name}`}
                              title="Eliminar"
                              onClick={() => void handleDeleteProduct(p)}
                              className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                              style={{ color: 'var(--brand-danger)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Collapsible Cards with visual hierarchy */}
          <div className="md:hidden p-3 space-y-2.5">
            {loading ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Cargando productos...
              </div>
            ) : pagedProducts.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Package className="w-6 h-6 mx-auto opacity-50" />
                <div className="text-xs font-semibold">Aún no hay productos registrados</div>
              </div>
            ) : (
              pagedProducts.map((p) => {
                const isOpen = Boolean(expandedProductIds[p.id]);
                const thumb = p.photos?.[0];
                const isLow = p.stock > 0 && p.stock <= p.minStock;
                const isOut = p.stock <= 0;
                const typeLabel =
                  p.productType === 'BULK' ? 'Granel' : p.productType === 'EPP' ? 'EPP' : 'Simple';
                return (
                  <article
                    key={p.id}
                    className="rounded-2xl border overflow-hidden transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: isOpen ? 'var(--border-strong)' : 'var(--border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedProductIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                      }
                      aria-expanded={isOpen}
                      className="w-full p-3 flex items-center gap-3 text-left cursor-pointer"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={p.name}
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightbox({
                              productName: p.name,
                              code: p.code,
                              photos: p.photos ?? [thumb],
                              index: 0,
                            });
                          }}
                          className="w-11 h-11 rounded-xl object-cover border shrink-0"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        />
                      ) : (
                        <span
                          className="w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0"
                          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          <Package className="w-5 h-5" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{p.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                            {p.code}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded-md font-semibold"
                            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--brand-accent)' }}
                          >
                            {typeLabel}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded-full font-semibold"
                            style={{
                              color: isOut ? 'var(--brand-danger)' : isLow ? '#d97706' : '#059669',
                              backgroundColor: isOut
                                ? 'color-mix(in srgb, var(--brand-danger) 12%, transparent)'
                                : isLow
                                  ? 'color-mix(in srgb, #f59e0b 14%, transparent)'
                                  : 'color-mix(in srgb, #10b981 12%, transparent)',
                            }}
                          >
                            {p.status}
                          </span>
                        </div>
                      </div>
                      <span
                        className="w-7 h-7 rounded-full border inline-flex items-center justify-center shrink-0"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </span>
                    </button>

                    {isOpen && (
                      <div
                        className="px-3.5 pb-3 pt-2.5 border-t space-y-2.5 text-xs"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Categoría</div>
                            <div className="font-medium mt-0.5">{p.category}</div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Stock</div>
                            <div className="font-semibold tabular-nums mt-0.5">{p.stock} {p.unit}</div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Precio</div>
                            <div className="font-semibold tabular-nums mt-0.5">{formatCurrency(p.salePrice, p.currency)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Ubicación</div>
                            <div className="font-medium mt-0.5">{p.location || '—'}</div>
                          </div>
                          <div className="col-span-2">
                            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Marca / Modelo</div>
                            <div className="font-medium mt-0.5">{[p.brand, p.model].filter(Boolean).join(' · ') || '—'}</div>
                          </div>
                          <div className="col-span-2">
                            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Cód. Barras</div>
                            <div className="font-mono text-[11px] break-all mt-0.5">{p.barcode || '—'}</div>
                          </div>
                        </div>
                        <div
                          className="pt-2.5 border-t flex items-center justify-end gap-2"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(p);
                              setProductModalOpen(true);
                            }}
                            className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <Pencil className="w-3.5 h-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProduct(p)}
                            className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                            style={{ borderColor: 'var(--brand-danger)', color: 'var(--brand-danger)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Eliminar
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Pagination Footer */}
          <div
            className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-3 text-xs"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <div className="flex items-center gap-3">
              <span>
                Mostrando{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {sortedProducts.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, sortedProducts.length)}
                </strong>{' '}
                de <strong style={{ color: 'var(--text-primary)' }}>{sortedProducts.length}</strong>{' '}
                productos
              </span>
              <label className="inline-flex items-center gap-1.5">
                <span>Filas:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="h-7 px-2 rounded-lg border text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {[10, 25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-label="Primera página"
                disabled={safePage <= 1}
                onClick={() => setPage(1)}
                className="w-7 h-7 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Página anterior"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-7 h-7 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span
                className="w-7 h-7 rounded-lg inline-flex items-center justify-center font-semibold text-xs"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                {safePage}
              </span>
              <button
                type="button"
                aria-label="Página siguiente"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-7 h-7 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Última página"
                disabled={safePage >= totalPages}
                onClick={() => setPage(totalPages)}
                className="w-7 h-7 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ==================== TAB 2: CÓDIGO DE BARRAS ==================== */}
      {tab === 'barcodes' && (
        <section className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4">
          {/* Left selector card */}
          <div
            className="rounded-2xl border flex flex-col min-h-[420px]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="p-4 space-y-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="relative">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  aria-label="Buscar producto para etiquetas"
                  value={barcodeSearch}
                  onChange={(e) => setBarcodeSearch(e.target.value)}
                  placeholder="Buscar producto por SKU, barras o nombre..."
                  className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={allBarcodesSelected}
                    onChange={toggleAllBarcodes}
                    className="rounded cursor-pointer"
                  />
                  <span>Seleccionar todos</span>
                </label>
                <span style={{ color: 'var(--text-muted)' }}>
                  {selectedProductCount} / {filteredBarcodeProducts.length} productos
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 max-h-[520px]">
              {filteredBarcodeProducts.length === 0 ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center p-4 space-y-2">
                  <Package className="w-6 h-6" style={{ color: 'var(--text-muted)' }} />
                  <div className="text-xs font-semibold">Sin productos para mostrar</div>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Registra productos en la pestaña Catálogo para generar sus etiquetas.
                  </p>
                </div>
              ) : (
                filteredBarcodeProducts.map((p) => {
                  const qty = barcodeSelected[p.id] ?? 0;
                  const checked = qty > 0;
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border p-2.5 flex items-center justify-between gap-2 transition-colors"
                      style={{
                        borderColor: checked ? 'var(--brand-primary)' : 'var(--border-subtle)',
                        backgroundColor: checked ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                      }}
                    >
                      <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setBarcodeSelected((prev) => {
                              const next = { ...prev };
                              if (e.target.checked) next[p.id] = 1;
                              else delete next[p.id];
                              return next;
                            });
                          }}
                          className="rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{p.name}</div>
                          <div className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                            {p.barcode || p.code}
                          </div>
                        </div>
                      </label>
                      {checked && (
                        <input
                          type="number"
                          min={1}
                          max={100}
                          aria-label={`Copias de ${p.name}`}
                          value={qty}
                          onChange={(e) =>
                            setBarcodeSelected((prev) => ({
                              ...prev,
                              [p.id]: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                            }))
                          }
                          className="w-14 h-7 px-2 text-center text-xs rounded-lg border font-mono"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                          }}
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right preview card */}
          <div
            className="rounded-2xl border flex flex-col min-h-[420px]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div
              className="p-4 border-b flex flex-wrap items-center justify-between gap-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h2 className="text-sm font-semibold">Vista previa de etiquetas</h2>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {labelWidthMm} × {labelHeightMm} mm · {labelCols} columnas · Gap {labelGapMm} mm ·{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>{selectedBarcodeCount}</strong>{' '}
                  etiquetas
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBarcodeSettingsOpen((v) => !v)}
                  className="h-9 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Ajustes</span>
                </button>
                <button
                  type="button"
                  disabled={selectedBarcodeCount === 0}
                  onClick={handlePrintBarcodes}
                  className="h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir ({selectedBarcodeCount})</span>
                </button>
              </div>
            </div>

            {barcodeSettingsOpen && (
              <div
                className="px-4 py-3 border-b grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <GlobalNumberField
                  label="Ancho (mm)"
                  value={labelWidthMm}
                  min={25}
                  max={120}
                  onChange={setLabelWidthMm}
                />
                <GlobalNumberField
                  label="Alto (mm)"
                  value={labelHeightMm}
                  min={15}
                  max={80}
                  onChange={setLabelHeightMm}
                />
                <GlobalNumberField
                  label="Columnas"
                  value={labelCols}
                  min={1}
                  max={6}
                  onChange={setLabelCols}
                />
                <GlobalNumberField
                  label="Gap (mm)"
                  value={labelGapMm}
                  min={0}
                  max={10}
                  onChange={setLabelGapMm}
                />
              </div>
            )}

            <div className="flex-1 p-5 flex items-center justify-center">
              {selectedBarcodeCount === 0 ? (
                <div className="text-center max-w-xs space-y-2">
                  <span
                    className="w-11 h-11 rounded-2xl border inline-flex items-center justify-center mx-auto"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    <Barcode className="w-5 h-5" />
                  </span>
                  <div className="text-xs font-semibold">Selecciona productos a la izquierda</div>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Aquí verás la previsualización exacta de cada etiqueta antes de imprimir.
                  </p>
                </div>
              ) : (
                <div
                  className="w-full grid gap-3 self-start"
                  style={{ gridTemplateColumns: `repeat(${Math.min(labelCols, 4)}, minmax(0, 1fr))` }}
                >
                  {Object.entries(barcodeSelected).flatMap(([pid, qty]) => {
                    const p = products.find((x) => x.id === pid);
                    if (!p) return [];
                    return Array.from({ length: Math.min(qty, 12) }).map((_, i) => (
                      <div
                        key={`${pid}-${i}`}
                        className="rounded-xl border border-dashed bg-white text-zinc-900 p-3 flex flex-col items-center text-center"
                        style={{ borderColor: '#d4d4d8' }}
                      >
                        <div className="text-[11px] font-bold truncate max-w-full">{p.name}</div>
                        <div className="mt-1.5 overflow-hidden max-w-full">
                          <BarcodeSvg value={p.barcode || p.code} className="h-9 w-auto" />
                        </div>
                        <div className="text-[10px] font-mono text-zinc-600 mt-1">
                          {p.barcode || p.code} · {formatCurrency(p.salePrice, p.currency)}
                        </div>
                      </div>
                    ));
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== TAB 3: ASIGNAR / DESASIGNAR ==================== */}
      {tab === 'assign' && (
        <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(380px,460px)] xl:grid-cols-[minmax(0,1.05fr)_minmax(440px,1fr)] gap-5 items-start">
          {/* Left Form Card */}
          <form
            onSubmit={handleAssignSubmit}
            className="rounded-[28px] border p-5 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            {/* 3-way segmented mode switch */}
            <div
              className="grid grid-cols-3 p-1 rounded-xl"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              {(
                [
                  { id: 'assign', label: 'Asignar', icon: ArrowUpRight },
                  { id: 'unassign', label: 'Desasignar', icon: ArrowDownLeft },
                  { id: 'transfer', label: 'Transferir', icon: ArrowLeftRight },
                ] as const
              ).map((m) => {
                const active = assignMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setAssignMode(m.id);
                      setAssignProductId('');
                    }}
                    className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      active ? 'shadow-xs' : 'opacity-65 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <m.icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* User selector(s) */}
            <div className={assignMode === 'transfer' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  {assignMode === 'assign'
                    ? 'Asignar al usuario'
                    : assignMode === 'unassign'
                      ? 'Desasignar del usuario'
                      : 'Usuario origen'}
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                >
                  {staffUsers.map((u) => {
                    const count = backpacks.find((b) => b.userId === u.id)?.totalItems ?? 0;
                    return (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({count} ítems)
                      </option>
                    );
                  })}
                </select>
              </div>

              {assignMode === 'transfer' && (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Usuario destino</label>
                  <select
                    value={transferToUserId}
                    onChange={(e) => setTransferToUserId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                  >
                    {staffUsers
                      .filter((u) => u.id !== selectedUserId)
                      .map((u) => {
                        const count = backpacks.find((b) => b.userId === u.id)?.totalItems ?? 0;
                        return (
                          <option key={u.id} value={u.id}>
                            {u.fullName} ({count} ítems)
                          </option>
                        );
                      })}
                  </select>
                </div>
              )}
            </div>

            {/* Dashed Quick Scanner Box */}
            <div
              className="rounded-xl border border-dashed p-3.5 space-y-2"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="text-xs font-semibold inline-flex items-center gap-1.5">
                <ScanLine className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                <span>Escáner rápido (código de barras, serial o SKU)</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                <input
                  type="text"
                  value={scannerInput}
                  onChange={(e) => setScannerInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickScan();
                    }
                  }}
                  placeholder="Código, serial o SKU..."
                  className="w-full sm:flex-1 min-w-0 h-10 sm:h-9 px-3 rounded-xl border text-[16px] sm:text-xs font-mono outline-none"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                />
                <button
                  type="button"
                  onClick={handleQuickScan}
                  className="h-10 sm:h-9 px-4 rounded-xl border text-xs font-semibold cursor-pointer shrink-0"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  Buscar
                </button>
              </div>
            </div>

            {/* Available products / held items selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  {assignMode === 'assign'
                    ? 'Producto disponible en almacén'
                    : 'Producto en mochila del usuario'}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {assignMode === 'assign'
                    ? `${availableWarehouseProducts.length} con stock`
                    : `${userHeldItems.length} en custodia`}
                </span>
              </div>

              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={assignProductSearch}
                  onChange={(e) => setAssignProductSearch(e.target.value)}
                  placeholder="Filtrar por nombre, SKU o código de barras..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl border text-xs outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                />
              </div>

              <div
                className="rounded-xl border p-2 max-h-52 overflow-y-auto space-y-1.5"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                {assignMode === 'assign' ? (
                  availableWarehouseProducts.length === 0 ? (
                    <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                      No hay productos con stock disponible.
                    </div>
                  ) : (
                    availableWarehouseProducts.map((p) => {
                      const active = assignProductId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setAssignProductId(p.id)}
                          className="w-full rounded-xl border p-2.5 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          style={{
                            borderColor: active ? 'var(--brand-primary)' : 'var(--border-subtle)',
                            backgroundColor: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{p.name}</div>
                            <div className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                              {p.code}
                            </div>
                          </div>
                          <span className="text-xs font-bold tabular-nums shrink-0">
                            {p.stock} {p.unit}
                          </span>
                        </button>
                      );
                    })
                  )
                ) : userHeldItems.length === 0 ? (
                  <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    Este usuario no tiene productos en custodia.
                  </div>
                ) : (
                  userHeldItems.map((item) => {
                    const active = assignProductId === item.productId && assignSerial === item.serialMac;
                    return (
                      <button
                        key={`${item.productId}-${item.serialMac}-${item.variantName}`}
                        type="button"
                        onClick={() => {
                          setAssignProductId(item.productId);
                          setAssignSerial(item.serialMac);
                        }}
                        className="w-full rounded-xl border p-2.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                        style={{
                          borderColor: active ? 'var(--brand-primary)' : 'var(--border-subtle)',
                          backgroundColor: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{item.name}</div>
                          <div className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                            {item.code} {item.serialMac ? `· SN ${item.serialMac}` : ''}
                          </div>
                        </div>
                        <span className="text-xs font-bold tabular-nums shrink-0">
                          {item.quantity} {item.unit}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Extra fields when product selected */}
            {assignProductId && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <GlobalNumberField
                  label="Cantidad"
                  value={assignQty}
                  min={1}
                  onChange={setAssignQty}
                />
                <GlobalInputField
                  label="Serial / MAC (opcional)"
                  value={assignSerial}
                  onChange={setAssignSerial}
                  placeholder="Ej. ZTEGC12345"
                />
                {assignMode === 'unassign' ? (
                  <div>
                    <label className="block text-xs font-medium mb-1">Condición</label>
                    <select
                      value={assignCondition}
                      onChange={(e) => setAssignCondition(e.target.value as 'BUENO' | 'DANADO' | 'EXTRAVIADO')}
                      className="w-full h-10 px-3 rounded-xl border text-xs"
                      style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                    >
                      <option value="BUENO">Bueno</option>
                      <option value="DANADO">Dañado</option>
                      <option value="EXTRAVIADO">Extraviado</option>
                    </select>
                  </div>
                ) : (
                  <GlobalInputField
                    label="Notas"
                    value={assignNotes}
                    onChange={setAssignNotes}
                    placeholder="Motivo o referencia..."
                  />
                )}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={assigning || !assignProductId}
                className="h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 shadow-xs"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                <Check className="w-4 h-4" />
                <span>
                  {assigning
                    ? 'Procesando...'
                    : assignMode === 'assign'
                      ? 'Asignar a mochila'
                      : assignMode === 'unassign'
                        ? 'Desasignar de mochila'
                        : 'Transferir equipo'}
                </span>
              </button>
            </div>
          </form>

          {/* Right User Backpack POS Card (Material Design 3) */}
          <aside
            className="rounded-[28px] border flex flex-col overflow-hidden lg:sticky lg:top-4 min-h-[420px]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {/* POS Header */}
            <div
              className="p-5 border-b flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-11 h-11 rounded-2xl inline-flex items-center justify-center text-sm font-bold shrink-0"
                  style={{
                    backgroundColor: 'var(--md3-accent-container)',
                    color: 'var(--brand-accent)',
                  }}
                >
                  {getInitials(selectedUser?.fullName || 'US')}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    {selectedUser?.fullName || 'Selecciona un usuario'}
                  </div>
                  <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                    <span className="truncate">Mochila en custodia</span>
                    <span>·</span>
                    <span className="font-semibold tabular-nums">
                      {selectedBackpack?.totalItems ?? 0} ítem(s)
                    </span>
                  </div>
                </div>
              </div>
              <span
                className="px-3 py-1.5 rounded-full text-xs font-bold tabular-nums shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                {formatCurrency(selectedBackpack?.totalValue ?? 0)}
              </span>
            </div>

            {/* POS Column Headers */}
            {selectedBackpack && selectedBackpack.items.length > 0 && (
              <div
                className="px-5 py-2.5 border-b grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 text-[10px] font-semibold uppercase tracking-wider"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <span>Producto</span>
                <span className="text-center w-20">Cantidad</span>
                <span className="text-right w-24">Subtotal</span>
              </div>
            )}

            {/* POS Items List */}
            <div className="flex-1 p-4 space-y-2.5 max-h-[420px] overflow-y-auto">
              {!selectedBackpack || selectedBackpack.items.length === 0 ? (
                <div className="h-full min-h-[250px] flex flex-col items-center justify-center text-center space-y-2.5 px-6">
                  <span
                    className="w-14 h-14 rounded-3xl inline-flex items-center justify-center"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    <Package className="w-6 h-6" />
                  </span>
                  <div className="text-sm font-bold">Mochila vacía</div>
                  <p className="text-xs max-w-[240px]" style={{ color: 'var(--text-muted)' }}>
                    Selecciona un producto en el panel izquierdo y presiona asignar para verlo aquí como ticket POS.
                  </p>
                </div>
              ) : (
                selectedBackpack.items.map((item) => (
                  <div
                    key={`${item.productId}-${item.serialMac}-${item.variantName}`}
                    className="rounded-2xl border p-3 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 transition-colors"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                      >
                        <Package className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{item.name}</div>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded-md"
                            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                          >
                            {item.code}
                          </span>
                          {item.serialMac && (
                            <span
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded-md"
                              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                            >
                              SN: {item.serialMac}
                            </span>
                          )}
                          {item.variantName && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded-md"
                              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                            >
                              {item.variantName}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="w-20 text-center shrink-0">
                      <span
                        className="inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums"
                        style={{
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        {item.quantity} {item.unit}
                      </span>
                    </div>

                    <div className="w-24 text-right shrink-0">
                      <div className="text-xs font-bold tabular-nums">
                        {formatCurrency(item.totalValue, item.currency)}
                      </div>
                      <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        c/u {formatCurrency(item.unitCost, item.currency)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* POS Summary Footer */}
            <div
              className="p-4 border-t space-y-2.5"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
            >
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>Unidades totales</span>
                <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {(selectedBackpack?.items ?? []).reduce((sum, i) => sum + (Number(i.quantity) || 0), 0)}
                </span>
              </div>
              <div
                className="pt-2 border-t flex items-center justify-between"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Total en custodia
                </span>
                <span className="text-lg font-extrabold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {formatCurrency(selectedBackpack?.totalValue ?? 0)}
                </span>
              </div>
              <div className="pt-1 text-[11px] flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Todo movimiento queda trazado en Historial</span>
              </div>
            </div>
          </aside>
        </section>
      )}

      {/* ==================== TAB 4: ACTIVOS FIJOS ==================== */}
      {tab === 'fixed_assets' && (
        <section
          className="rounded-2xl border p-6"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          {fixedAssets.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-center space-y-2.5">
              <span
                className="w-12 h-12 rounded-2xl inline-flex items-center justify-center"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
              >
                <Building2 className="w-5 h-5" />
              </span>
              <h2 className="text-sm font-bold">Activos fijos</h2>
              <p className="text-xs max-w-sm" style={{ color: 'var(--text-muted)' }}>
                Control de equipos, herramientas y activos asignados a la empresa.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setProductModalOpen(true);
                }}
                className="mt-1 px-4 h-9 rounded-full text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
              >
                Registrar activo fijo en Catálogo
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold">Activos fijos ({fixedAssets.length})</h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Equipos, herramientas y activos marcados como activo fijo de la empresa.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {fixedAssets.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border p-4 space-y-2"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono font-semibold">{a.code}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 font-semibold">
                        {a.status}
                      </span>
                    </div>
                    <div className="text-xs font-bold">{a.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {a.location} · Stock: {a.stock} {a.unit} · {formatCurrency(a.purchasePrice, a.currency)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 5: HISTORIAL (KARDEX / TRAZABILIDAD) ==================== */}
      {tab === 'history' && (
        <section className="space-y-4">
          {/* Search Bar + Quick Examples */}
          <div
            className="rounded-2xl border p-4 space-y-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadHistory(historyQuery);
              }}
              className="flex flex-wrap gap-2.5"
            >
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Ingresa SKU, código de barras o nombre..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl border text-xs font-mono outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <button
                type="submit"
                className="h-10 px-5 rounded-full text-xs font-semibold text-white cursor-pointer shadow-xs"
                style={{ backgroundColor: '#ea580c' }}
              >
                Consultar Trazabilidad
              </button>
            </form>

            {products.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <span>Ejemplos rápidos:</span>
                {products.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setHistoryQuery(p.code);
                      setHistoryProduct(p);
                      void loadHistory(p.code, p);
                    }}
                    className="font-mono font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--brand-accent)' }}
                  >
                    {p.code}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Summary Header Card */}
          {historyProduct && (
            <div
              className="rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                {historyProduct.photos?.[0] ? (
                  <img
                    src={historyProduct.photos[0]}
                    alt={historyProduct.name}
                    className="w-12 h-12 rounded-xl object-cover border shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                ) : (
                  <span
                    className="w-12 h-12 rounded-xl inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    <Package className="w-5 h-5" />
                  </span>
                )}
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-[10px]">
                    <span
                      className="px-2 py-0.5 rounded-md font-bold uppercase"
                      style={{
                        backgroundColor: 'color-mix(in srgb, #7c3aed 14%, transparent)',
                        color: '#7c3aed',
                      }}
                    >
                      {historyProduct.category}
                    </span>
                    <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                      SKU: {historyProduct.code}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold truncate">{historyProduct.name}</h2>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Código de Barras: <strong className="font-mono">{historyProduct.barcode || '—'}</strong> ·
                    Costo Base:{' '}
                    <strong className="text-emerald-600">
                      {formatCurrency(historyProduct.purchasePrice, historyProduct.currency)}
                    </strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMovForm({
                    productId: historyProduct.id,
                    kind: 'PURCHASE',
                    quantity: 1,
                    unitCost: historyProduct.purchasePrice,
                    supplier: '',
                    invoiceNo: '',
                    serialMac: '',
                    staffName: '',
                    notes: '',
                  });
                  setMovModalOpen(true);
                }}
                className="h-9 px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                style={{ backgroundColor: '#059669' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Registrar Compra</span>
              </button>
            </div>
          )}

          {/* 6 KPI Metric Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: 'CANTIDAD REGISTRADO',
                value: kardexKpis.totalRegistered,
                sub: 'Total acumulado',
                color: 'var(--text-primary)',
              },
              {
                label: 'STOCK DISPONIBLE',
                value: kardexKpis.stockAvailable,
                sub: 'En almacén físico',
                color: '#059669',
              },
              {
                label: 'INSTALADOS EN CLIENTES',
                value: kardexKpis.installations,
                sub: 'En abonados FTTH',
                color: '#2563eb',
              },
              {
                label: 'MALOGRADOS / BAJAS',
                value: kardexKpis.damaged,
                sub: 'Desincorporados',
                color: '#e11d48',
              },
              {
                label: 'EN OBSERVACIÓN',
                value: kardexKpis.observation,
                sub: 'Taller de pruebas',
                color: '#d97706',
              },
              {
                label: 'EN PERSONAL / EPP',
                value: kardexKpis.inStaff,
                sub: 'Cuadrillas y técnicos',
                color: '#7c3aed',
              },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-2xl border p-4 space-y-1"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: k.color }}>
                  {k.label}
                </div>
                <div className="text-2xl font-bold tabular-nums" style={{ color: k.color }}>
                  {k.value}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {k.sub}
                </div>
              </div>
            ))}
          </div>

          {/* 4 Sub-tabs + Kardex Timeline */}
          <div
            className="rounded-2xl border p-4 space-y-4"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'timeline', label: 'Línea de Tiempo & Movimientos', icon: TrendingUp },
                  {
                    id: 'purchases',
                    label: `Historial de Compras & Facturas (${movements.filter((m) => m.kind === 'PURCHASE').length})`,
                    icon: ClipboardList,
                  },
                  {
                    id: 'installations',
                    label: `Instalación en Clientes (${movements.filter((m) => m.kind === 'INSTALLATION').length})`,
                    icon: Building2,
                  },
                  {
                    id: 'staff',
                    label: `Asignados a Personal & EPP (${movements.filter((m) => m.kind === 'ASSIGNMENT' || m.kind === 'RETURN').length})`,
                    icon: Users,
                  },
                ] as const
              ).map((st) => {
                const active = kardexSubTab === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setKardexSubTab(st.id)}
                    className="h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--text-primary)' : 'transparent',
                      color: active ? 'var(--bg-surface)' : 'var(--text-muted)',
                    }}
                  >
                    <st.icon className="w-3.5 h-3.5" />
                    <span>{st.label}</span>
                  </button>
                );
              })}
            </div>

            {historyLoading ? (
              <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Consultando kardex...
              </div>
            ) : filteredKardexMovements.length === 0 ? (
              <div className="py-12 text-center text-xs italic" style={{ color: 'var(--text-muted)' }}>
                No hay movimientos registrados en el kardex para este producto.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr
                      className="border-b text-[11px]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      <th className="py-2.5 px-3">Fecha</th>
                      <th className="py-2.5 px-3">Tipo</th>
                      <th className="py-2.5 px-3">Cantidad</th>
                      <th className="py-2.5 px-3">Referencia / Proveedor / Personal</th>
                      <th className="py-2.5 px-3">Serial / MAC</th>
                      <th className="py-2.5 px-3 text-right">Costo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredKardexMovements.map((m) => {
                      const meta = MOVEMENT_LABELS[m.kind] ?? { label: m.kind, color: 'var(--text-muted)' };
                      return (
                        <tr
                          key={m.id}
                          className="border-b last:border-b-0"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <td className="py-2.5 px-3 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {new Date(m.occurredAt).toLocaleString('es-PE', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${meta.color} 14%, transparent)`,
                                color: meta.color,
                              }}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-bold tabular-nums">{m.quantity}</td>
                          <td className="py-2.5 px-3">
                            {[m.supplier, m.invoiceNo, m.clientName, m.staffName, m.notes]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">{m.serialMac || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                            {formatCurrency(m.totalCost, m.product?.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ==================== TAB 6: SOLICITUDES ==================== */}
      {tab === 'requests' && (
        <section
          className="rounded-2xl border p-5 space-y-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          {requestsLoading ? (
            <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Cargando solicitudes...
            </div>
          ) : requests.length === 0 ? (
            <div className="py-14 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No hay solicitudes de reposición o devolución registradas.
            </div>
          ) : (
            requests.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold">{r.userName}</span>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      {r.kind === 'REQUEST_MORE' ? 'Solicitud de material' : 'Devolución'}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                      style={{
                        color:
                          r.status === 'APROBADA'
                            ? '#059669'
                            : r.status === 'RECHAZADA'
                              ? 'var(--brand-danger)'
                              : '#d97706',
                      }}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="text-xs">
                    <strong>{r.productName}</strong> ({r.productCode}) · Cantidad:{' '}
                    <strong className="tabular-nums">
                      {r.quantity} {r.unit}
                    </strong>
                    {r.serialMac ? ` · SN: ${r.serialMac}` : ''}
                  </div>
                  {r.notes && (
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {r.notes}
                    </p>
                  )}
                </div>

                {r.status === 'PENDIENTE' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={decidingId === r.id}
                      onClick={() => void handleDecideRequest(r, 'approve')}
                      className="h-9 px-3.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: '#059669' }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Aprobar</span>
                    </button>
                    <button
                      type="button"
                      disabled={decidingId === r.id}
                      onClick={() => void handleDecideRequest(r, 'reject')}
                      className="h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      style={{ borderColor: 'var(--brand-danger)', color: 'var(--brand-danger)' }}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rechazar</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {/* Modals & Drawers */}
      <InventoryProductModal
        open={productModalOpen}
        product={editingProduct}
        categories={categories}
        onClose={() => setProductModalOpen(false)}
        onSaved={() => {
          setProductModalOpen(false);
          void loadCore();
        }}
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
        title="Registrar compra / movimiento"
      >
        <form onSubmit={handleSaveMovement} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Tipo de movimiento</label>
            <select
              value={movForm.kind}
              onChange={(e) =>
                setMovForm((f) => ({
                  ...f,
                  kind: e.target.value as typeof movForm.kind,
                }))
              }
              className="w-full h-10 px-3 rounded-xl border text-xs"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            >
              <option value="PURCHASE">Compra / Ingreso (+ stock)</option>
              <option value="INSTALLATION">Instalación en cliente (- stock)</option>
              <option value="DAMAGED">Malogrado / Baja (- stock)</option>
              <option value="OBSERVATION">Observación / Taller</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <GlobalNumberField
              label="Cantidad"
              value={movForm.quantity}
              min={1}
              onChange={(v) => setMovForm((f) => ({ ...f, quantity: v }))}
            />
            <GlobalNumberField
              label="Costo unitario"
              value={movForm.unitCost}
              min={0}
              step={0.1}
              onChange={(v) => setMovForm((f) => ({ ...f, unitCost: v }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <GlobalInputField
              label="Proveedor"
              value={movForm.supplier}
              onChange={(v) => setMovForm((f) => ({ ...f, supplier: v }))}
              placeholder="Ej. FiberHome Perú"
            />
            <GlobalInputField
              label="N° Factura / Boleta"
              value={movForm.invoiceNo}
              onChange={(v) => setMovForm((f) => ({ ...f, invoiceNo: v }))}
              placeholder="Ej. F001-00452"
            />
          </div>
          <GlobalInputField
            label="Notas"
            value={movForm.notes}
            onChange={(v) => setMovForm((f) => ({ ...f, notes: v }))}
            placeholder="Detalle adicional..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMovModalOpen(false)}
              className="h-9 px-4 rounded-xl border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingMov}
              className="h-9 px-5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: '#059669' }}
            >
              {savingMov ? 'Guardando...' : 'Guardar movimiento'}
            </button>
          </div>
        </form>
      </GlobalContentModal>

      {/* Product Image Viewer Lightbox */}
      {lightbox &&
        createPortal(
          <div
            className="fixed inset-0 z-[1500] bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Imágenes de ${lightbox.productName}`}
            onClick={() => setLightbox(null)}
          >
            <div
              className="w-full max-w-3xl flex items-center justify-between text-white mb-3 px-1"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{lightbox.productName}</div>
                <div className="text-xs font-mono opacity-75">
                  {lightbox.code} · {lightbox.index + 1} / {lightbox.photos.length}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Cerrar visor"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className="relative w-full max-w-3xl flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              {lightbox.photos.length > 1 && (
                <button
                  type="button"
                  aria-label="Imagen anterior"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + prev.photos.length) % prev.photos.length,
                          }
                        : null,
                    )
                  }
                  className="absolute left-2 w-10 h-10 rounded-full bg-black/60 text-white inline-flex items-center justify-center cursor-pointer hover:bg-black/80"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <img
                src={lightbox.photos[lightbox.index]}
                alt={lightbox.productName}
                className="max-h-[72vh] max-w-full rounded-2xl object-contain bg-white/5 shadow-2xl"
              />

              {lightbox.photos.length > 1 && (
                <button
                  type="button"
                  aria-label="Siguiente imagen"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? { ...prev, index: (prev.index + 1) % prev.photos.length }
                        : null,
                    )
                  }
                  className="absolute right-2 w-10 h-10 rounded-full bg-black/60 text-white inline-flex items-center justify-center cursor-pointer hover:bg-black/80"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {lightbox.photos.length > 1 && (
              <div
                className="mt-3 flex items-center gap-2 overflow-x-auto max-w-full px-2"
                onClick={(e) => e.stopPropagation()}
              >
                {lightbox.photos.map((url, idx) => (
                  <button
                    key={`${url.slice(0, 20)}-${idx}`}
                    type="button"
                    onClick={() => setLightbox((prev) => (prev ? { ...prev, index: idx } : null))}
                    className={`w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                      idx === lightbox.index ? 'border-white' : 'border-transparent opacity-60'
                    }`}
                  >
                    <img src={url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
