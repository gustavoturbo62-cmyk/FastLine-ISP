import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { buildWhatsAppUrl } from '../lib/types.js';
import { useLockBodyScroll } from '../lib/useLockBodyScroll.js';
import { AddressMapPickerModal, type PickedLocation } from './AddressMapPickerModal.js';

function buildDefaultNotes(planName?: string) {
  if (planName?.trim()) {
    return `Solicito validación de cobertura e instalación del plan ${planName.trim()} en la dirección indicada.`;
  }
  return 'Solicito validación de cobertura e instalación de fibra óptica en la dirección indicada.';
}

interface InstallationRequestModalProps {
  open: boolean;
  initialPlanName?: string;
  onClose: () => void;
}

export function InstallationRequestModal({
  open,
  initialPlanName = '',
  onClose,
}: InstallationRequestModalProps) {
  const { catalog, company, tenantSlug } = useBranding();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [coordinates, setCoordinates] = useState('');
  const [zone, setZone] = useState('');
  const [planName, setPlanName] = useState(initialPlanName);
  const [notes, setNotes] = useState(() => buildDefaultNotes(initialPlanName));
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  useLockBodyScroll(open);

  useEffect(() => {
    if (open) {
      setPlanName(initialPlanName);
      setNotes(buildDefaultNotes(initialPlanName));
      setSubmitted(false);
      setError(null);
    }
  }, [open, initialPlanName]);

  useEffect(() => {
    if (!open || mapPickerOpen) return;
    const t = window.setTimeout(() => nameRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, mapPickerOpen, onClose]);

  if (!open) return null;

  const handlePlanChange = (nextPlan: string) => {
    const prevDefault = buildDefaultNotes(planName);
    setPlanName(nextPlan);
    if (!notes.trim() || notes.trim() === prevDefault) {
      setNotes(buildDefaultNotes(nextPlan));
    }
  };

  const handleLocationConfirmed = (loc: PickedLocation) => {
    setAddress(loc.address);
    setCoordinates(loc.coordinates);
    if (loc.zone || loc.city) {
      setZone([loc.zone, loc.city].filter(Boolean).join(', '));
    }
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setError('Ingresa tu nombre completo.');
      return;
    }
    if (phone.trim().length < 7) {
      setError('Ingresa un teléfono de contacto válido.');
      return;
    }
    if (address.trim().length < 5) {
      setError('Ingresa o ubica tu dirección en el mapa.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/admin/api/v1/public/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          address: address.trim(),
          coordinates: coordinates.trim() || undefined,
          zone: zone.trim() || undefined,
          planName: planName.trim() || undefined,
          notes: notes.trim() || undefined,
          tenantSlug: tenantSlug || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || 'No se pudo enviar tu solicitud. Intenta nuevamente.');
        return;
      }
      setSubmitted(true);
    } catch {
      setError('Error de conexión con el servidor. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  const resetAndClose = () => {
    setFullName('');
    setPhone('');
    setAddress('');
    setCoordinates('');
    setZone('');
    setNotes(buildDefaultNotes(initialPlanName));
    setMapPickerOpen(false);
    setSubmitted(false);
    setError(null);
    onClose();
  };

  const waUrl = buildWhatsAppUrl(
    company.phone,
    `Hola ${company.tradeName}, acabo de enviar una solicitud de instalación.\nNombre: ${fullName}\nDirección: ${address}${coordinates ? `\nMapa: https://www.google.com/maps?q=${encodeURIComponent(coordinates.replace(/\s+/g, ''))}` : ''}${planName ? `\nPlan: ${planName}` : ''}`,
  );

  return (
    <>
      {createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-modal-title"
        >
          <div
            className="consulta-modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={resetAndClose}
            aria-hidden="true"
          />

          <div
            className="consulta-modal-panel relative z-10 w-full max-w-xl max-h-[90dvh] flex flex-col rounded-[2rem] border overflow-hidden"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-3)',
            }}
          >
            <div
              className="px-6 py-5 border-b flex items-center justify-between gap-4 shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h2 id="install-modal-title" className="text-lg sm:text-xl font-semibold tracking-tight">
                  Solicitar instalación
                </h2>
                <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Validamos factibilidad técnica y te contactamos en minutos.
                </p>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Cerrar modal"
                className="h-9 w-9 aspect-square rounded-full border inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto modal-scroll">
              {submitted ? (
                <div className="py-6 text-center space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight">¡Solicitud recibida!</h3>
                    <p className="text-sm mt-2 max-w-sm mx-auto" style={{ color: 'var(--text-muted)' }}>
                      Tus datos ya llegaron a nuestra bandeja de atención. Un asesor confirmará
                      cobertura en <strong>{address}</strong> y coordinará tu instalación.
                    </p>
                  </div>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-11 px-6 rounded-full inline-flex items-center gap-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Seguir por WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={resetAndClose}
                      className="h-11 px-6 rounded-full border text-sm font-medium hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      Listo
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
                  {error && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-2xl border flex items-start gap-2.5 text-sm"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--brand-danger) 30%, transparent)',
                        backgroundColor: 'var(--md3-danger-container)',
                        color: 'var(--brand-danger)',
                      }}
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium">Nombre completo *</span>
                      <div className="relative">
                        <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
                        <input
                          ref={nameRef}
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Tu nombre y apellido"
                          className="ui-field w-full min-w-0 h-11 pl-10 pr-3.5 text-sm"
                        />
                      </div>
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium">Teléfono / WhatsApp *</span>
                      <div className="relative">
                        <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="Ej. 987 654 321"
                          className="ui-field w-full min-w-0 h-11 pl-10 pr-3.5 text-sm"
                        />
                      </div>
                    </label>
                  </div>

                  {/* Dirección + botón para abrir Google Maps Picker Modal */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium">Dirección y referencia *</span>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1 min-w-0">
                        <MapPin className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
                        <input
                          type="text"
                          required
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Av. / Calle, número o usa el mapa"
                          className="ui-field w-full min-w-0 h-11 pl-10 pr-3.5 text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setMapPickerOpen(true)}
                        className="h-11 px-4 rounded-xl border inline-flex items-center justify-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:border-[var(--brand-accent)] hover:bg-[var(--bg-subtle)]"
                        style={{
                          borderColor: coordinates ? 'var(--brand-accent)' : 'var(--border-subtle)',
                          backgroundColor: coordinates ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                          color: coordinates ? 'var(--brand-accent)' : 'var(--text-primary)',
                        }}
                      >
                        <MapIcon className="w-4 h-4" />
                        {coordinates ? 'Editar pin' : 'Ubicar en mapa'}
                      </button>
                    </div>
                    {coordinates && (
                      <p className="text-[11px] font-mono tabular-nums flex items-center gap-1.5" style={{ color: 'var(--brand-accent)' }}>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Pin guardado: {coordinates}
                        {zone ? ` · ${zone}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Plan de interés (ancho completo, sin desplegable de Zona) */}
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium">Plan de interés</span>
                    <div className="relative">
                      <Wifi className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
                      <select
                        value={planName}
                        onChange={(e) => handlePlanChange(e.target.value)}
                        className="ui-field w-full min-w-0 h-11 pl-10 pr-3.5 text-sm"
                      >
                        <option value="">Asesorarme con un plan</option>
                        {catalog.services.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </label>

                  {/* Mensaje predeterminado editable */}
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium">Mensaje de solicitud</span>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="ui-field w-full min-w-0 p-3.5 text-sm resize-none"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-12 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all disabled:opacity-65 cursor-pointer"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {loading ? 'Enviando solicitud...' : 'Enviar solicitud de factibilidad'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      <AddressMapPickerModal
        open={mapPickerOpen}
        initialCoordinates={coordinates}
        initialAddress={address}
        onClose={() => setMapPickerOpen(false)}
        onConfirm={handleLocationConfirmed}
      />
    </>
  );
}
