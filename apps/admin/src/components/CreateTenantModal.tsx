import { useState, type FormEvent } from 'react';
import { Building2, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalContentModal } from './GlobalContentModal.js';
import { GlobalInputField } from './GlobalInputField.js';

interface CreateTenantModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (tenant: { id: string; name: string; slug: string }) => void;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function CreateTenantModal({ open, onClose, onCreated }: CreateTenantModalProps) {
  const { refreshSession, switchTenant } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName('');
    setSlug('');
    setSlugTouched(false);
    setError(null);
  }

  function handleNameChange(val: string) {
    setName(val);
    if (!slugTouched) {
      setSlug(slugify(val));
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanSlug = slugify(slug);
    if (cleanName.length < 2) {
      setError('Ingresa un nombre válido (mínimo 2 caracteres).');
      return;
    }
    if (cleanSlug.length < 2) {
      setError('Ingresa un slug válido (solo minúsculas, números y guiones).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ id: string; name: string; slug: string }>(
        '/admin/api/v1/tenants',
        {
          method: 'POST',
          body: JSON.stringify({
            name: cleanName,
            slug: cleanSlug,
            isActive: true,
          }),
        },
      );

      if (!res.ok) {
        setError(res.error.message);
        return;
      }

      const created = res.data;
      await refreshSession();
      await switchTenant(created.id);
      showToast({
        variant: 'success',
        title: `Tenant "${created.name}" creado`,
        description: 'Ya estás trabajando sobre este tenant.',
      });
      reset();
      onCreated?.(created);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <GlobalContentModal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Crear nuevo tenant / empresa"
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-9 px-4 rounded-lg text-xs font-medium border cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="create-tenant-form"
            disabled={submitting}
            className="h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{submitting ? 'Creando...' : 'Crear tenant'}</span>
          </button>
        </>
      }
    >
      <form id="create-tenant-form" onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
        <div
          className="rounded-xl border p-3 flex items-center gap-3"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
          }}
        >
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-accent) 14%, transparent)',
              color: 'var(--brand-accent)',
            }}
          >
            <Building2 className="w-4 h-4" />
          </div>
          <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
            El nuevo tenant tendrá sus propios datos fiscales, logos claro/oscuro, favicon y PWA independientes.
          </p>
        </div>

        <GlobalInputField
          label="Nombre del tenant / empresa"
          placeholder="Ej. Sucursal Norte"
          value={name}
          onChange={handleNameChange}
          required
        />

        <GlobalInputField
          label="Identificador (slug)"
          placeholder="ej. sucursal-norte"
          value={slug}
          onChange={(val) => {
            setSlugTouched(true);
            setSlug(val.toLowerCase().replace(/[^a-z0-9-]/g, ''));
          }}
          hint="Solo minúsculas, números y guiones. Único en el sistema."
          required
        />

        {error && (
          <p className="text-xs font-medium" style={{ color: 'var(--brand-danger)' }}>
            {error}
          </p>
        )}
      </form>
    </GlobalContentModal>
  );
}
