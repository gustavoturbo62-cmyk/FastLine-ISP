import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Tag, Trash2, X } from 'lucide-react';
import type { MailLabelItem } from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../../lib/noAutofill.js';
import { useToast } from '../../providers/GlobalToastProvider.js';

const PRESET_COLORS = [
  '#0070F3',
  '#10B981',
  '#8B5CF6',
  '#F59E0B',
  '#EF4444',
  '#EC4899',
  '#06B6D4',
  '#64748B',
];

interface MailLabelsModalProps {
  open: boolean;
  onClose: () => void;
  labels: MailLabelItem[];
  onChanged: () => void;
}

export function MailLabelsModal({ open, onClose, labels, onChanged }: MailLabelsModalProps) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  async function handleCreate() {
    if (!name.trim()) return;
    setSaving(true);
    const res = await apiFetch('/admin/api/v1/mail/labels', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), color }),
    });
    setSaving(false);
    if (res.ok) {
      setName('');
      showToast({ variant: 'success', title: 'Etiqueta creada' });
      onChanged();
    } else {
      showToast({ variant: 'error', title: 'No se pudo crear', description: res.error?.message });
    }
  }

  async function handleDelete(id: string) {
    const res = await apiFetch(`/admin/api/v1/mail/labels/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast({ variant: 'success', title: 'Etiqueta eliminada' });
      onChanged();
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm animate-md3-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Gestionar etiquetas"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border overflow-hidden animate-md3-dialog"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="text-sm font-semibold">Etiquetas personales</span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-2.5">
            <input
              type="text"
              value={name}
              {...NO_AUTOFILL_INPUT_PROPS}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
              placeholder="Ej. Facturación, Urgente, Clientes VIP"
              className="w-full h-10 px-3 rounded-xl border text-sm"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                      color === c ? 'scale-115 ring-2 ring-offset-2 ring-[var(--brand-accent)]' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => void handleCreate()}
                disabled={saving || !name.trim()}
                className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Crear</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {labels.length === 0 ? (
              <p className="text-xs text-center py-6" style={{ color: 'var(--text-muted)' }}>
                Aún no tienes etiquetas creadas.
              </p>
            ) : (
              labels.map((label) => (
                <div
                  key={label.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag className="w-3.5 h-3.5 shrink-0" style={{ color: label.color }} />
                    <span className="text-xs font-medium truncate">{label.name}</span>
                    <span className="text-[10px] opacity-60 tabular-nums">{label.messageCount ?? 0}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(label.id)}
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--md3-danger-container)] cursor-pointer"
                    style={{ color: 'var(--brand-danger)' }}
                    aria-label={`Eliminar ${label.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
