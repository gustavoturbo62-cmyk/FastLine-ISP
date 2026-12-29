import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Globe, ImagePlus, Loader2, Plus, Save, Trash2, Wand2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { GlobalContentModal } from '../GlobalContentModal.js';
import { GlobalInputField } from '../GlobalInputField.js';
import { GlobalNumberField } from '../GlobalNumberField.js';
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

export function InventoryProductModal({ open, product, categories, onClose, onSaved }: Props) {
  const { showToast } = useToast();
  const isEdit = Boolean(product);

  const [productType, setProductType] = useState<'SIMPLE' | 'BULK' | 'EPP'>('SIMPLE');
  const [code, setCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('General');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [unit, setUnit] = useState('Unidad');
  const [stock, setStock] = useState<number>(0);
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
      setBarcode(product.barcode || '');
      setName(product.name || '');
      setCategory(product.category || 'General');
      setBrand(product.brand || '');
      setModel(product.model || '');
      setUnit(product.unit || 'Unidad');
      setStock(product.stock ?? 0);
      setMinStock(product.minStock ?? 0);
      setCriticalStock(product.criticalStock ?? 0);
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
      const rand = Math.floor(1000 + Math.random() * 9000);
      setProductType('SIMPLE');
      setCode(`INV-${rand}`);
      setBarcode(`775${rand}${Math.floor(100 + Math.random() * 900)}`);
      setName('');
      setCategory(categories[0]?.name || 'General');
      setBrand('');
      setModel('');
      setUnit('Unidad');
      setStock(0);
      setMinStock(5);
      setCriticalStock(2);
      setPurchasePrice(0);
      setSalePrice(0);
      setCurrency('PEN');
      setLocation('Almacén Principal');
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
        if (res.data.sku && !isEdit) setCode(res.data.sku.toUpperCase());
        if (typeof res.data.price === 'number') setPurchasePrice(res.data.price);
        if (res.data.currency) setCurrency(res.data.currency);
        if (Array.isArray(res.data.images) && res.data.images.length > 0) {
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

  function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []).slice(0, 4);
    for (const file of files) {
      if (!file.type.startsWith('image/') || file.size > 1.5 * 1024 * 1024) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (dataUrl) setPhotos((prev) => [...prev, dataUrl].slice(0, 6));
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  }

  function addVariant() {
    setVariants((prev) => [
      ...prev,
      { id: `var_${Date.now()}_${prev.length}`, name: '', sku: '', qty: 0, cost: null },
    ]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        productType,
        code: code.trim().toUpperCase(),
        barcode: barcode.trim(),
        name: name.trim(),
        category,
        brand: brand.trim(),
        model: model.trim(),
        unit,
        stock: Number(stock) || 0,
        minStock: Number(minStock) || 0,
        criticalStock: Number(criticalStock) || 0,
        purchasePrice: Number(purchasePrice) || 0,
        salePrice: Number(salePrice) || 0,
        currency,
        location: location.trim() || 'Almacén Principal',
        isFixedAsset,
        status,
        description: description.trim(),
        variants: productType === 'EPP' ? variants : [],
        expiryControlEnabled,
        expiryConfig: expiryControlEnabled
          ? {
              mode: expiryMode,
              expiryDate,
              lifespanValue: Number(lifespanValue) || 12,
              lifespanUnit,
              inspectionDays: Number(inspectionDays) || 30,
              requiresInspection: true,
            }
          : {},
        photos,
      };

      const res = isEdit
        ? await apiFetch(`/admin/api/v1/inventory/products/${product!.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiFetch('/admin/api/v1/inventory/products', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (res.ok) {
        showToast({
          variant: 'success',
          title: isEdit ? 'Producto actualizado' : 'Producto registrado en inventario',
        });
        onSaved();
        onClose();
      } else {
        showToast({ variant: 'error', title: 'Error al guardar', description: res.error.message });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlobalContentModal
      open={open}
      onClose={onClose}
      title={isEdit ? `Editar producto · ${product?.code}` : 'Nuevo producto de inventario'}
    >
      <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
        {/* Tipo de producto */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'SIMPLE', label: 'Equipo / Simple', desc: 'ONTs, routers, herramientas' },
              { id: 'BULK', label: 'Granel / Metros', desc: 'Cable drop, fibra, UTP' },
              { id: 'EPP', label: 'EPP / Tallas', desc: 'Cascos, botas, arnés' },
            ] as const
          ).map((t) => {
            const active = productType === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setProductType(t.id)}
                className="p-3 rounded-2xl border text-left transition-all cursor-pointer min-w-0"
                style={{
                  borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  backgroundColor: active ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                }}
              >
                <div className="text-xs font-semibold truncate">{t.label}</div>
                <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {t.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Importar desde URL */}
        <div
          className="rounded-2xl border p-3 flex flex-col sm:flex-row items-stretch sm:items-end gap-2"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="flex-1 min-w-0">
            <GlobalInputField
              label="Autocompletar desde URL de proveedor (opcional)"
              value={scrapeUrl}
              onChange={setScrapeUrl}
              placeholder="https://tienda.com/producto-ont-huawei"
              leadingIcon={<Globe className="w-3.5 h-3.5" />}
            />
          </div>
          <button
            type="button"
            disabled={scraping || !scrapeUrl.trim()}
            onClick={() => void handleScrapeUrl()}
            className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            {scraping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
            Importar
          </button>
        </div>

        {/* Datos principales */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <GlobalInputField
            label="Código SKU *"
            value={code}
            onChange={(v) => setCode(v.toUpperCase())}
            required
          />
          <GlobalInputField
            label="Código de barras"
            value={barcode}
            onChange={setBarcode}
            placeholder="EAN / Code128"
          />
          <div className="min-w-0">
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Categoría
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
              {!categories.some((c) => c.name === category) && <option value={category}>{category}</option>}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 min-w-0">
            <GlobalInputField
              label="Nombre del producto *"
              value={name}
              onChange={setName}
              placeholder="Ej. ONT Huawei HG8145V5 Dual Band"
              required
            />
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Unidad
            </label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <GlobalInputField
            label="Marca"
            value={brand}
            onChange={setBrand}
            placeholder="Huawei, ZTE, MikroTik..."
          />
          <GlobalInputField
            label="Modelo"
            value={model}
            onChange={setModel}
            placeholder="HG8145V5"
          />
          <GlobalInputField
            label="Ubicación en almacén"
            value={location}
            onChange={setLocation}
            placeholder="Estante A-2"
          />
        </div>

        {/* Stock y precios */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <GlobalNumberField
            label="Stock actual"
            value={stock}
            onChange={setStock}
            min={0}
            step={productType === 'BULK' ? 0.5 : 1}
          />
          <GlobalNumberField label="Stock mínimo" value={minStock} onChange={setMinStock} min={0} />
          <GlobalNumberField label="Stock crítico" value={criticalStock} onChange={setCriticalStock} min={0} />
          <GlobalNumberField
            label="Precio compra"
            value={purchasePrice}
            onChange={setPurchasePrice}
            min={0}
            step={0.01}
          />
          <GlobalNumberField
            label="Precio venta"
            value={salePrice}
            onChange={setSalePrice}
            min={0}
            step={0.01}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div className="min-w-0">
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Moneda
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'PEN' | 'USD' | 'EUR')}
              className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="PEN">PEN (S/)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Estado
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
              className="ui-select w-full h-10 px-3 rounded-xl border text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="Activo">Activo</option>
              <option value="Bajo stock">Bajo stock</option>
              <option value="Agotado">Agotado</option>
              <option value="Inactivo">Inactivo</option>
            </select>
          </div>
          <div className="pt-4">
            <Md3Switch label="Es activo fijo" checked={isFixedAsset} onChange={setIsFixedAsset} />
          </div>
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
                onClick={addVariant}
                className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar talla
              </button>
            </div>
            {variants.map((v, idx) => (
              <div key={v.id} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-5">
                  <input
                    value={v.name}
                    onChange={(e) =>
                      setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                    }
                    placeholder="Talla (M, L, 42...)"
                    className="w-full h-9 px-3 rounded-xl border text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                </div>
                <div className="col-span-4">
                  <input
                    value={v.sku}
                    onChange={(e) =>
                      setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))
                    }
                    placeholder="SKU variante"
                    className="w-full h-9 px-3 rounded-xl border text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                </div>
                <div className="col-span-2">
                  <input
                    type="number"
                    min={0}
                    value={v.qty}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 0 } : x)),
                      )
                    }
                    className="w-full h-9 px-2 rounded-xl border text-xs tabular-nums"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--brand-danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Control de vencimiento / vida útil */}
        <div
          className="rounded-2xl border p-3.5 space-y-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <Md3Switch
            label="Control de vencimiento / vida útil"
            description="Genera alertas automáticas en la mochila del técnico"
            checked={expiryControlEnabled}
            onChange={setExpiryControlEnabled}
          />
          {expiryControlEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Modo
                </label>
                <select
                  value={expiryMode}
                  onChange={(e) => setExpiryMode(e.target.value as any)}
                  className="ui-select w-full h-10 px-3 rounded-xl border text-xs"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="lifespan">Vida útil desde entrega</option>
                  <option value="expiry">Fecha fija de vencimiento</option>
                  <option value="both">Ambos</option>
                </select>
              </div>
              {(expiryMode === 'lifespan' || expiryMode === 'both') && (
                <GlobalNumberField
                  label="Vida útil (meses)"
                  value={lifespanValue}
                  onChange={setLifespanValue}
                  min={1}
                />
              )}
              {(expiryMode === 'expiry' || expiryMode === 'both') && (
                <GlobalInputField
                  label="Fecha vencimiento"
                  type="date"
                  value={expiryDate}
                  onChange={setExpiryDate}
                />
              )}
              <GlobalNumberField
                label="Inspección cada (días)"
                value={inspectionDays}
                onChange={setInspectionDays}
                min={0}
              />
            </div>
          )}
        </div>

        {/* Fotos */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Fotos del producto ({photos.length}/6)
            </span>
            <label
              className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Subir foto
              <input type="file" accept="image/*" multiple className="hidden" onChange={handlePhotoUpload} />
            </label>
          </div>
          {photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {photos.map((src, i) => (
                <div
                  key={i}
                  className="relative w-16 h-16 rounded-xl overflow-hidden border"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <img src={src} alt="" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
            Descripción / notas técnicas
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full p-3 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-5 rounded-full border text-xs font-semibold cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Crear producto'}
          </button>
        </div>
      </form>
    </GlobalContentModal>
  );
}
