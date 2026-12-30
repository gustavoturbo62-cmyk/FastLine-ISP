import { useEffect, useState, type ChangeEvent, type ClipboardEvent, type FormEvent } from 'react';
import {
  Barcode,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Hourglass,
  ImagePlus,
  Infinity as InfinityIcon,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
  Scale,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { GlobalContentModal } from '../GlobalContentModal.js';
import { Md3Switch } from '../Md3Switch.js';
import type { InventoryCategoryItem } from './InventoryCategoriesDrawer.js';

export interface ProductVariant {
  id: string;
  name: string;
  sku: string;
  qty: number;
  cost?: number | null;
}

export interface InventoryProductItem {
  id: string;
  productType: 'SIMPLE' | 'BULK' | 'EPP';
  code: string;
  skuInfinite: boolean;
  barcode: string;
  name: string;
  aliases: string[];
  category: string;
  brand: string;
  model: string;
  unit: string;
  stock: number;
  minStock: number;
  criticalStock: number;
  purchasePrice: number;
  salePrice: number;
  currency: 'PEN' | 'USD' | 'EUR';
  location: string;
  isFixedAsset: boolean;
  status: 'Activo' | 'Bajo stock' | 'Agotado' | 'Inactivo';
  description: string;
  variants: ProductVariant[];
  distinctVariantCost: boolean;
  expiryControlEnabled: boolean;
  expiryConfig: {
    mode?: 'expiry' | 'lifespan' | 'both';
    expiryDate?: string;
    lifespanValue?: number;
    lifespanUnit?: string;
    inspectionDays?: number;
    requiresInspection?: boolean;
    discardCriteria?: string;
  };
  photos: string[];
}

interface Props {
  open: boolean;
  product: InventoryProductItem | null;
  categories: InventoryCategoryItem[];
  onClose: () => void;
  onSaved: () => void;
}

const UNITS = ['Unidad', 'Metro', 'Caja', 'Rollo', 'Par', 'Kit', 'Paquete', 'Litro', 'Kilogramo'];

function randomSku() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `SKU-${out}`;
}

export function InventoryProductModal({ open, product, categories, onClose, onSaved }: Props) {
  const { showToast } = useToast();
  const isEdit = Boolean(product);

  const [productType, setProductType] = useState<'SIMPLE' | 'BULK' | 'EPP'>('SIMPLE');
  const [code, setCode] = useState('');
  const [skuInfinite, setSkuInfinite] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [barcodeList, setBarcodeList] = useState<string[]>([]);
  const [barcodeDrawerOpen, setBarcodeDrawerOpen] = useState(false);
  const [barcodeScanInput, setBarcodeScanInput] = useState('');

  const [name, setName] = useState('');
  const [aliases, setAliases] = useState<string[]>([]);
  const [aliasesOpen, setAliasesOpen] = useState(false);
  const [aliasInput, setAliasInput] = useState('');

  const [category, setCategory] = useState('General');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [unit, setUnit] = useState('Unidad');
  const [stock, setStock] = useState<number>(1);
  const [minStock, setMinStock] = useState<number>(5);
  const [criticalStock, setCriticalStock] = useState<number>(2);
  const [purchasePrice, setPurchasePrice] = useState<number>(0);
  const [salePrice, setSalePrice] = useState<number>(0);
  const [currency, setCurrency] = useState<'PEN' | 'USD' | 'EUR'>('PEN');
  const [location, setLocation] = useState('Almacén Principal');
  const [isFixedAsset, setIsFixedAsset] = useState(false);
  const [status, setStatus] = useState<'Activo' | 'Bajo stock' | 'Agotado' | 'Inactivo'>('Activo');
  const [description, setDescription] = useState('');
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [expiryControlEnabled, setExpiryControlEnabled] = useState(false);
  const [expiryMode, setExpiryMode] = useState<'expiry' | 'lifespan' | 'both'>('lifespan');
  const [expiryDate, setExpiryDate] = useState('');
  const [lifespanValue, setLifespanValue] = useState<number>(12);
  const [lifespanUnit, setLifespanUnit] = useState('Meses de uso');
  const [inspectionDays, setInspectionDays] = useState<number>(30);
  const [photos, setPhotos] = useState<string[]>([]);

  const [scrapeUrl, setScrapeUrl] = useState('');
  const [scraping, setScraping] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (product) {
      setProductType(product.productType || 'SIMPLE');
      setCode(product.code || '');
      setSkuInfinite(Boolean(product.skuInfinite));
      setBarcode(product.barcode || '');
      setBarcodeList(product.barcode ? product.barcode.split(',').map((s) => s.trim()).filter(Boolean) : []);
      setName(product.name || '');
      setAliases(Array.isArray(product.aliases) ? product.aliases : []);
      setCategory(product.category || 'General');
      setBrand(product.brand || '');
      setModel(product.model || '');
      setUnit(product.unit || 'Unidad');
      setStock(product.stock ?? 0);
      setMinStock(product.minStock ?? 5);
      setCriticalStock(product.criticalStock ?? 2);
      setPurchasePrice(product.purchasePrice ?? 0);
      setSalePrice(product.salePrice ?? 0);
      setCurrency(product.currency || 'PEN');
      setLocation(product.location || 'Almacén Principal');
      setIsFixedAsset(Boolean(product.isFixedAsset));
      setStatus(product.status || 'Activo');
      setDescription(product.description || '');
      setVariants(Array.isArray(product.variants) ? product.variants : []);
      setExpiryControlEnabled(Boolean(product.expiryControlEnabled));
      setExpiryMode(product.expiryConfig?.mode || 'lifespan');
      setExpiryDate(product.expiryConfig?.expiryDate || '');
      setLifespanValue(product.expiryConfig?.lifespanValue ?? 12);
      setLifespanUnit(product.expiryConfig?.lifespanUnit || 'Meses de uso');
      setInspectionDays(product.expiryConfig?.inspectionDays ?? 30);
      setPhotos(Array.isArray(product.photos) ? product.photos : []);
    } else {
      setProductType('SIMPLE');
      setCode(randomSku());
      setSkuInfinite(false);
      setBarcode('');
      setBarcodeList([]);
      setName('');
      setAliases([]);
      setCategory(categories[0]?.name || 'General');
      setBrand('');
      setModel('');
      setUnit('Unidad');
      setStock(1);
      setMinStock(5);
      setCriticalStock(2);
      setPurchasePrice(0);
      setSalePrice(0);
      setCurrency('PEN');
      setLocation('');
      setIsFixedAsset(false);
      setStatus('Activo');
      setDescription('');
      setVariants([]);
      setExpiryControlEnabled(false);
      setExpiryMode('lifespan');
      setExpiryDate('');
      setLifespanValue(12);
      setLifespanUnit('Meses de uso');
      setInspectionDays(30);
      setPhotos([]);
    }
    setAliasesOpen(false);
    setAliasInput('');
    setBarcodeScanInput('');
    setScrapeUrl('');
  }, [open, product, categories]);

  async function handleScrapeUrl() {
    if (!scrapeUrl.trim()) return;
    setScraping(true);
    try {
      const res = await apiFetch<{
        name?: string;
        description?: string;
        brand?: string;
        model?: string;
        sku?: string;
        price?: number | null;
        currency?: 'PEN' | 'USD' | 'EUR';
        images?: string[];
      }>('/admin/api/v1/inventory/fetch-url', {
        method: 'POST',
        body: JSON.stringify({ url: scrapeUrl.trim() }),
      });
      if (res.ok && res.data) {
        if (res.data.name) setName(res.data.name);
        if (res.data.description) setDescription(res.data.description);
        if (res.data.brand) setBrand(res.data.brand);
        if (res.data.model) setModel(res.data.model);
        if (res.data.sku) setCode(res.data.sku);
        if (typeof res.data.price === 'number' && res.data.price > 0) {
          setPurchasePrice(res.data.price);
        }
        if (res.data.currency) setCurrency(res.data.currency);
        if (res.data.images && res.data.images.length > 0) {
          setPhotos((prev) => Array.from(new Set([...prev, ...res.data.images!])).slice(0, 6));
        }
        showToast({ variant: 'success', title: 'Datos importados desde la URL' });
      } else if (!res.ok) {
        showToast({ variant: 'error', title: 'No se pudo importar', description: res.error.message });
      }
    } finally {
      setScraping(false);
    }
  }

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, 6 - photos.length);
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotos((prev) => [...prev, reader.result as string].slice(0, 6));
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  }

  function handlePasteImage(e: ClipboardEvent<HTMLFormElement>) {
    const items = Array.from(e.clipboardData?.items ?? []);
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setPhotos((prev) => [...prev, reader.result as string].slice(0, 6));
            showToast({ variant: 'success', title: 'Imagen pegada en fotos del producto' });
          }
        };
        reader.readAsDataURL(file);
      }
    }
  }

  function addScannedBarcodes() {
    const raw = barcodeScanInput.trim();
    if (!raw) return;
    const entries = raw
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (entries.length === 0) return;
    const next = Array.from(new Set([...barcodeList, ...entries]));
    setBarcodeList(next);
    setBarcode(next[0] ?? '');
    setBarcodeScanInput('');
  }

  function addAlias() {
    const val = aliasInput.trim();
    if (!val) return;
    if (!aliases.includes(val)) setAliases((prev) => [...prev, val]);
    setAliasInput('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showToast({ variant: 'error', title: 'Ingresa el nombre del producto' });
      return;
    }
    if (!code.trim()) {
      showToast({ variant: 'error', title: 'Ingresa el SKU principal' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        productType,
        code: code.trim(),
        skuInfinite,
        barcode: barcodeList.length > 0 ? barcodeList.join(', ') : barcode.trim(),
        name: name.trim(),
        aliases,
        category,
        brand: brand.trim(),
        model: model.trim(),
        unit,
        stock,
        minStock,
        criticalStock,
        purchasePrice,
        salePrice,
        currency,
        location: location.trim() || 'Almacén Principal',
        isFixedAsset,
        status,
        description: description.trim(),
        variants,
        expiryControlEnabled,
        expiryConfig: expiryControlEnabled
          ? {
              mode: expiryMode,
              expiryDate,
              lifespanValue,
              lifespanUnit,
              inspectionDays,
            }
          : {},
        photos,
      };

      const url = isEdit
        ? `/admin/api/v1/inventory/products/${product!.id}`
        : '/admin/api/v1/inventory/products';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await apiFetch(url, { method, body: JSON.stringify(payload) });
      if (!res.ok) {
        showToast({ variant: 'error', title: 'No se pudo guardar', description: res.error.message });
        return;
      }
      showToast({
        variant: 'success',
        title: isEdit ? 'Producto actualizado' : 'Producto registrado',
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  const currencySymbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : 'S/';
  const targetSlots = Math.max(1, Math.min(20, Math.round(stock) || 1));

  return (
    <GlobalContentModal
      open={open}
      onClose={onClose}
      title={isEdit ? `Editar producto · ${product?.code}` : 'Registrar Nuevo Producto'}
      maxWidthClass={barcodeDrawerOpen ? 'max-w-[min(90vw,1340px)]' : 'max-w-[min(90vw,1060px)]'}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-5 rounded-xl border text-xs font-semibold cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="inventory-product-form"
            disabled={saving}
            className="h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Guardar Producto'}</span>
          </button>
        </div>
      }
    >
      <form
        id="inventory-product-form"
        onSubmit={handleSubmit}
        onPaste={handlePasteImage}
        className={`grid grid-cols-1 gap-5 ${
          barcodeDrawerOpen
            ? 'lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)_340px]'
            : 'lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.95fr)]'
        }`}
      >
        {/* ==================== COLUMNA IZQUIERDA (PRINCIPAL) ==================== */}
        <div className="space-y-4">
          {/* Tipo de Producto */}
          <div>
            <div className="text-xs font-semibold mb-2">
              Tipo de Producto <span className="text-red-500">*</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'SIMPLE',
                    label: 'Simple',
                    desc: 'Routers, ONUs, switches unitarios',
                    icon: Box,
                    color: '#2563eb',
                  },
                  {
                    id: 'BULK',
                    label: 'A Granel',
                    desc: 'Unidades, metros, kg, litros, rollos',
                    icon: Scale,
                    color: '#4f46e5',
                  },
                  {
                    id: 'EPP',
                    label: 'EPP / Seg.',
                    desc: 'Variantes y costo diferenciado',
                    icon: ShieldCheck,
                    color: '#ea580c',
                  },
                ] as const
              ).map((t) => {
                const active = productType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setProductType(t.id)}
                    className="rounded-2xl border p-3 text-left transition-all cursor-pointer"
                    style={{
                      borderColor: active ? t.color : 'var(--border-subtle)',
                      backgroundColor: active
                        ? `color-mix(in srgb, ${t.color} 8%, var(--bg-surface))`
                        : 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <t.icon className="w-3.5 h-3.5 shrink-0" style={{ color: t.color }} />
                      <span>{t.label}</span>
                    </div>
                    <div className="text-[11px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>
                      {t.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Nombre del Producto + Categoría */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="inv-prod-name" className="block text-xs font-semibold mb-1.5">
                Nombre del Producto <span className="text-red-500">*</span>
              </label>
              <input
                id="inv-prod-name"
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Router Wi-Fi 6 AX1800 Gigabit"
                className="w-full h-10 px-3.5 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label htmlFor="inv-prod-cat" className="block text-xs font-semibold mb-1.5">
                Categoría <span className="text-red-500">*</span>
              </label>
              <select
                id="inv-prod-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="General">General</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Nombres Alternativos (Sinónimos / Alias) */}
          <div
            className="rounded-2xl border p-3.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <button
              type="button"
              onClick={() => setAliasesOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div>
                <div className="text-xs font-semibold">Nombres Alternativos (Sinónimos / Alias)</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Facilita encontrar el producto en búsquedas rápidas del catálogo.
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium shrink-0" style={{ color: 'var(--text-muted)' }}>
                <span
                  className="px-2 py-0.5 rounded-full border text-[10px]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  {aliases.length} alias
                </span>
                {aliasesOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </button>

            {aliasesOpen && (
              <div className="mt-3 pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={aliasInput}
                    onChange={(e) => setAliasInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addAlias();
                      }
                    }}
                    placeholder="Ej: ONT Huawei, módem fibra..."
                    className="flex-1 h-9 px-3 rounded-xl border text-xs outline-none"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  />
                  <button
                    type="button"
                    onClick={addAlias}
                    className="h-9 px-3.5 rounded-xl border text-xs font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    Agregar
                  </button>
                </div>
                {aliases.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {aliases.map((a) => (
                      <span
                        key={a}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        {a}
                        <button
                          type="button"
                          onClick={() => setAliases((prev) => prev.filter((x) => x !== a))}
                          className="opacity-60 hover:opacity-100 cursor-pointer"
                          aria-label={`Quitar alias ${a}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SKU Principal + Costo Base + Precio Venta */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <label htmlFor="inv-prod-sku" className="text-xs font-semibold">
                  SKU Principal
                </label>
                <button
                  type="button"
                  onClick={() => setSkuInfinite((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border cursor-pointer"
                  style={{
                    borderColor: skuInfinite ? 'var(--brand-accent)' : 'var(--border-subtle)',
                    backgroundColor: skuInfinite ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                    color: skuInfinite ? 'var(--brand-accent)' : 'var(--text-muted)',
                  }}
                >
                  <InfinityIcon className="w-3 h-3" />
                  <span>SKU Infinito</span>
                </button>
              </div>
              <div className="relative">
                <input
                  id="inv-prod-sku"
                  required
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full h-10 pl-3 pr-9 rounded-xl border text-xs font-mono font-semibold outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                />
                <button
                  type="button"
                  aria-label="Generar SKU aleatorio"
                  title="Regenerar SKU"
                  onClick={() => setCode(randomSku())}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="inv-prod-cost" className="block text-xs font-semibold mb-1.5">
                Costo Base ({currencySymbol}) <span className="text-red-500">*</span>
              </label>
              <input
                id="inv-prod-cost"
                type="number"
                step="0.01"
                min={0}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(Number(e.target.value) || 0)}
                className="w-full h-10 px-3.5 rounded-xl border text-xs tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label htmlFor="inv-prod-price" className="block text-xs font-semibold mb-1.5">
                Precio Venta ({currencySymbol})
              </label>
              <input
                id="inv-prod-price"
                type="number"
                step="0.01"
                min={0}
                value={salePrice}
                onChange={(e) => setSalePrice(Number(e.target.value) || 0)}
                className="w-full h-10 px-3.5 rounded-xl border text-xs tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          {/* Stock Inicial + Stock Mínimo + Stock Crítico */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="inv-prod-stock" className="block text-xs font-semibold mb-1.5">
                Stock Inicial <span className="text-red-500">*</span>
              </label>
              <input
                id="inv-prod-stock"
                type="number"
                step={productType === 'BULK' ? '0.01' : '1'}
                min={0}
                value={stock}
                onChange={(e) => setStock(Number(e.target.value) || 0)}
                className="w-full h-10 px-3.5 rounded-xl border text-xs tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label htmlFor="inv-prod-min" className="block text-xs font-semibold mb-1.5">
                Stock Mínimo <span className="text-red-500">*</span>
              </label>
              <input
                id="inv-prod-min"
                type="number"
                step="1"
                min={0}
                value={minStock}
                onChange={(e) => setMinStock(Number(e.target.value) || 0)}
                className="w-full h-10 px-3.5 rounded-xl border text-xs tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label htmlFor="inv-prod-crit" className="block text-xs font-semibold mb-1.5">
                Stock Crítico <span className="text-red-500">*</span>
              </label>
              <input
                id="inv-prod-crit"
                type="number"
                step="1"
                min={0}
                value={criticalStock}
                onChange={(e) => setCriticalStock(Number(e.target.value) || 0)}
                className="w-full h-10 px-3.5 rounded-xl border text-xs tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          {/* Unidad + Activo fijo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="inv-prod-unit" className="block text-xs font-semibold mb-1.5">
                Unidad de medida
              </label>
              <select
                id="inv-prod-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div
              className="rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div>
                <div className="text-xs font-semibold">Es activo fijo</div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Aparece en la pestaña Activos fijos
                </div>
              </div>
              <Md3Switch checked={isFixedAsset} onChange={setIsFixedAsset} label="" />
            </div>
          </div>

          {/* Control de Caducidad / Vida Útil */}
          <div
            className="rounded-2xl border p-3.5 space-y-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Hourglass className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <div>
                  <div className="text-xs font-semibold">Control de Caducidad / Vida Útil</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Para insumos perecibles, herramientas o EPP con tiempo de uso y recambio
                  </div>
                </div>
              </div>
              <Md3Switch
                checked={expiryControlEnabled}
                onChange={setExpiryControlEnabled}
                label=""
              />
            </div>

            {expiryControlEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Modo</label>
                  <select
                    value={expiryMode}
                    onChange={(e) => setExpiryMode(e.target.value as 'expiry' | 'lifespan' | 'both')}
                    className="w-full h-9 px-2.5 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  >
                    <option value="lifespan">Vida útil</option>
                    <option value="expiry">Fecha vencimiento</option>
                    <option value="both">Ambos</option>
                  </select>
                </div>
                {(expiryMode === 'lifespan' || expiryMode === 'both') && (
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Duración (meses)</label>
                    <input
                      type="number"
                      min={1}
                      value={lifespanValue}
                      onChange={(e) => setLifespanValue(Number(e.target.value) || 1)}
                      className="w-full h-9 px-2.5 rounded-xl border text-xs"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    />
                  </div>
                )}
                {(expiryMode === 'expiry' || expiryMode === 'both') && (
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Fecha vencimiento</label>
                    <input
                      type="date"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-xl border text-xs"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Variantes EPP */}
          {productType === 'EPP' && (
            <div
              className="rounded-2xl border p-3.5 space-y-2.5"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Variantes / Tallas EPP</span>
                <button
                  type="button"
                  onClick={() =>
                    setVariants((prev) => [
                      ...prev,
                      { id: `v_${Date.now()}`, name: 'Talla M', sku: `${code}-M`, qty: 1, cost: purchasePrice },
                    ])
                  }
                  className="h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <Plus className="w-3 h-3" /> Variante
                </button>
              </div>
              {variants.map((v, idx) => (
                <div key={v.id} className="grid grid-cols-[1fr_100px_70px_32px] gap-2 items-center">
                  <input
                    type="text"
                    value={v.name}
                    onChange={(e) =>
                      setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                    }
                    placeholder="Talla / Variante"
                    className="h-8 px-2.5 rounded-lg border text-xs"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  />
                  <input
                    type="text"
                    value={v.sku}
                    onChange={(e) =>
                      setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))
                    }
                    placeholder="SKU"
                    className="h-8 px-2 rounded-lg border text-xs font-mono"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  />
                  <input
                    type="number"
                    min={0}
                    value={v.qty}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 0 } : x)),
                      )
                    }
                    className="h-8 px-2 rounded-lg border text-xs text-center"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--brand-danger)' }}
                    aria-label="Quitar variante"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ==================== COLUMNA DERECHA (UBICACIÓN, FOTOS, FICHA, MARCA) ==================== */}
        <div className="space-y-4">
          {/* Ubicación en Almacén + botón toggle panel Códigos de Barras */}
          <div>
            <label htmlFor="inv-prod-loc" className="block text-xs font-semibold mb-1.5">
              Ubicación en Almacén
            </label>
            <div className="flex items-center gap-2">
              <input
                id="inv-prod-loc"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ej: Estante A-02 / Nivel 3"
                className="flex-1 h-10 px-3.5 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                onClick={() => setBarcodeDrawerOpen((v) => !v)}
                title="Asignar códigos de barras / seriales"
                className="h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                style={{
                  borderColor: barcodeDrawerOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  backgroundColor: barcodeDrawerOpen ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                  color: barcodeDrawerOpen ? 'var(--brand-accent)' : 'var(--text-primary)',
                }}
              >
                <Barcode className="w-4 h-4" />
                <span className="tabular-nums">
                  {barcodeList.length}/{targetSlots}
                </span>
                {barcodeDrawerOpen ? (
                  <PanelRightClose className="w-3.5 h-3.5" />
                ) : (
                  <PanelRightOpen className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Fotos del Producto */}
          <div
            className="rounded-2xl border p-3.5 space-y-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold">Fotos del Producto</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  La primera foto será la portada principal (★)
                </div>
              </div>
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                {photos.length} fotos
              </span>
            </div>

            <label
              className="w-full h-10 rounded-xl border border-dashed flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer hover:opacity-85 transition-opacity"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
            >
              <ImagePlus className="w-4 h-4" />
              <span>Subir Imágenes Locales</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>

            <div className="flex gap-2">
              <input
                type="url"
                value={scrapeUrl}
                onChange={(e) => setScrapeUrl(e.target.value)}
                placeholder="URL imagen o web del producto..."
                className="flex-1 h-9 px-3 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                disabled={scraping || !scrapeUrl.trim()}
                onClick={() => void handleScrapeUrl()}
                className="h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                {scraping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Importar</span>
              </button>
            </div>

            <p className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              Pega un link de tienda o una imagen copiada con <strong>Ctrl + V</strong>.
            </p>

            {photos.length === 0 ? (
              <p className="text-[11px] italic" style={{ color: 'var(--text-muted)' }}>
                No se han subido fotos todavía.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((url, idx) => (
                  <div
                    key={`${url.slice(0, 24)}-${idx}`}
                    className="relative aspect-square rounded-xl overflow-hidden border group"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <img src={url} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Eliminar foto"
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Descripción / Ficha Técnica */}
          <div>
            <label htmlFor="inv-prod-desc" className="block text-xs font-semibold mb-1.5">
              Descripción / Ficha Técnica
            </label>
            <textarea
              id="inv-prod-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalles de puertos, homologaciones, especificaciones o notas de uso..."
              className="w-full p-3 rounded-xl border text-xs outline-none resize-y"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          {/* Marca, Modelo, Moneda, Estado */}
          <div
            className="rounded-2xl border p-3.5 grid grid-cols-2 gap-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div>
              <label htmlFor="inv-prod-brand" className="block text-[11px] font-semibold mb-1">
                Marca
              </label>
              <input
                id="inv-prod-brand"
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ej: Huawei"
                className="w-full h-9 px-3 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label htmlFor="inv-prod-model" className="block text-[11px] font-semibold mb-1">
                Modelo
              </label>
              <input
                id="inv-prod-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Ej: HG8145V5"
                className="w-full h-9 px-3 rounded-xl border text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label htmlFor="inv-prod-curr" className="block text-[11px] font-semibold mb-1">
                Moneda
              </label>
              <select
                id="inv-prod-curr"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'PEN' | 'USD' | 'EUR')}
                className="w-full h-9 px-2.5 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="PEN">PEN (S/)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>

            <div>
              <label htmlFor="inv-prod-status" className="block text-[11px] font-semibold mb-1">
                Estado
              </label>
              <select
                id="inv-prod-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as 'Activo' | 'Bajo stock' | 'Agotado' | 'Inactivo')
                }
                className="w-full h-9 px-2.5 rounded-xl border text-xs"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="Activo">Activo</option>
                <option value="Bajo stock">Bajo stock</option>
                <option value="Agotado">Agotado</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>
          </div>
        </div>

        {/* ==================== 3RA COLUMNA OPCIONAL: CÓDIGOS DE BARRAS ==================== */}
        {barcodeDrawerOpen && (
          <aside
            className="rounded-2xl border p-3.5 flex flex-col gap-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center"
                  style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                >
                  <Barcode className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs font-bold">Códigos de Barras</div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {barcodeList.length} de {targetSlots} asignados
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBarcodeDrawerOpen(false)}
                aria-label="Cerrar panel de códigos"
                className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                <ScanLine className="w-3.5 h-3.5" />
                <span>Escaneo masivo (Enter o pegar lista)</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={barcodeScanInput}
                  onChange={(e) => setBarcodeScanInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addScannedBarcodes();
                    }
                  }}
                  placeholder="Escanea aquí..."
                  className="flex-1 min-w-0 h-9 px-2.5 rounded-xl border text-xs font-mono outline-none"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                />
                <button
                  type="button"
                  onClick={addScannedBarcodes}
                  className="h-9 px-3 rounded-xl text-xs font-semibold text-white cursor-pointer shrink-0"
                  style={{ backgroundColor: '#ea580c' }}
                >
                  Agregar
                </button>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
              {Array.from({ length: Math.max(targetSlots, barcodeList.length) }).map((_, idx) => {
                const val = barcodeList[idx] ?? '';
                return (
                  <div
                    key={idx}
                    className="rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      #{idx + 1}
                    </span>
                    <span className="flex-1 font-mono text-[11px] truncate">
                      {val || <span style={{ color: 'var(--text-muted)' }}>Sin código / serial</span>}
                    </span>
                    {val && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = barcodeList.filter((_, i) => i !== idx);
                          setBarcodeList(next);
                          setBarcode(next[0] ?? '');
                        }}
                        aria-label={`Quitar código #${idx + 1}`}
                        className="opacity-60 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </form>
    </GlobalContentModal>
  );
}
