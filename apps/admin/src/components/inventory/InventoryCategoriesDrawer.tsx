import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Tag, Trash2, Check, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { useConfirm } from '../../providers/ConfirmModalProvider.js';
import { GlobalOffCanvas } from '../GlobalOffCanvas.js';
import { GlobalInputField } from '../GlobalInputField.js';
import { GlobalColorField } from '../GlobalColorField.js';

export interface InventoryCategoryItem {
  id: string;
  name: string;
  description: string;
  color: string;
}

interface Props {
  open: boolean;
  categories: InventoryCategoryItem[];
  onClose: () => void;
  onChanged: () => void;
}

export function InventoryCategoriesDrawer({ open, categories, onClose, onChanged }: Props) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#0070F3');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editColor, setEditColor] = useState('#0070F3');

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await apiFetch('/admin/api/v1/inventory/categories', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), description: description.trim(), color }),
      });
      if (res.ok) {
        setName('');
        setDescription('');
        showToast({ variant: 'success', title: 'Categoría creada' });
        onChanged();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(id: string) {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/admin/api/v1/inventory/categories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editName.trim(), description: editDesc.trim(), color: editColor }),
      });
      if (res.ok) {
        setEditingId(null);
        showToast({ variant: 'success', title: 'Categoría actualizada' });
        onChanged();
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(cat: InventoryCategoryItem) {
    const ok = await confirm({
      title: 'Eliminar categoría',
      description: `¿Eliminar la categoría "${cat.name}"? Los productos conservarán su etiqueta actual.`,
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/inventory/categories/${cat.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast({ variant: 'success', title: 'Categoría eliminada' });
      onChanged();
    } else {
      showToast({ variant: 'error', title: 'No se pudo eliminar', description: res.error.message });
    }
  }

  return (
    <GlobalOffCanvas
      open={open}
      onClose={onClose}
      title="Categorías de inventario"
    >
      <div className="space-y-5">
        <form
          onSubmit={handleCreate}
          autoComplete="off"
          className="rounded-2xl border p-4 space-y-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
            Nueva categoría
          </div>
          <GlobalInputField
            label="Nombre"
            value={name}
            onChange={setName}
            placeholder="Ej. Cajas NAP, Routers Wi-Fi 6"
            required
          />
          <GlobalInputField
            label="Descripción"
            value={description}
            onChange={setDescription}
            placeholder="Breve descripción opcional"
          />
          <GlobalColorField label="Color identificador" value={color} onChange={setColor} />
          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.98]"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {saving ? 'Guardando...' : 'Agregar categoría'}
          </button>
        </form>

        <div className="space-y-2">
          <div className="text-xs font-semibold px-1" style={{ color: 'var(--text-muted)' }}>
            Categorías registradas ({categories.length})
          </div>
          {categories.map((cat) => {
            const isEditing = editingId === cat.id;
            return (
              <div
                key={cat.id}
                className="rounded-2xl border p-3 transition-colors"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <GlobalInputField
                      label="Nombre"
                      value={editName}
                      onChange={setEditName}
                    />
                    <GlobalInputField
                      label="Descripción"
                      value={editDesc}
                      onChange={setEditDesc}
                    />
                    <GlobalColorField label="Color" value={editColor} onChange={setEditColor} />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleUpdate(cat.id)}
                        className="h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Guardar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center"
                      style={{
                        backgroundColor: `color-mix(in srgb, ${cat.color || '#0070F3'} 16%, transparent)`,
                        color: cat.color || '#0070F3',
                      }}
                    >
                      <Tag className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">{cat.name}</div>
                      {cat.description && (
                        <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                          {cat.description}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditName(cat.name);
                          setEditDesc(cat.description || '');
                          setEditColor(cat.color || '#0070F3');
                        }}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                        title="Editar categoría"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(cat)}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--md3-danger-container)] cursor-pointer"
                        style={{ color: 'var(--brand-danger)' }}
                        title="Eliminar categoría"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </GlobalOffCanvas>
  );
}
