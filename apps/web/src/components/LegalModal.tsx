import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { useLockBodyScroll } from '../lib/useLockBodyScroll.js';

export type LegalTab = 'claims' | 'privacy' | 'terms';

interface LegalModalProps {
  open: boolean;
  tab: LegalTab;
  onClose: () => void;
}

export function LegalModal({ open, tab, onClose }: LegalModalProps) {
  const { company, tenantSlug } = useBranding();
  useLockBodyScroll(open);

  const [fullName, setFullName] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [type, setType] = useState<'RECLAMO' | 'QUEJA'>('RECLAMO');
  const [serviceName, setServiceName] = useState('');
  const [detail, setDetail] = useState('');
  const [request, setRequest] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimCode, setClaimCode] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const brandName = company.legalName || company.tradeName || 'FASTLINE';
  const contactEmail = company.supportEmail || 'soporte@fastline.pe';

  const handleSubmitClaim = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/admin/api/v1/public/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          documentNumber: documentNumber.trim(),
          email: email.trim(),
          phone: phone.trim(),
          address: address.trim(),
          type,
          serviceName: serviceName.trim() || undefined,
          detail: detail.trim(),
          request: request.trim(),
          tenantSlug: tenantSlug || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || 'Revisa los campos e intenta nuevamente.');
        return;
      }
      setClaimCode(json.data?.code || 'REC-OK');
    } catch {
      setError('No se pudo conectar con el servidor. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  const resetClaimForm = () => {
    setFullName('');
    setDocumentNumber('');
    setEmail('');
    setPhone('');
    setAddress('');
    setServiceName('');
    setDetail('');
    setRequest('');
    setClaimCode(null);
    setError(null);
  };

  const modalTitle =
    tab === 'claims'
      ? 'Libro de Reclamaciones Virtual'
      : tab === 'privacy'
        ? 'Política de Privacidad'
        : 'Términos y Condiciones del Servicio';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div
        className="consulta-modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="consulta-modal-panel relative z-10 w-full max-w-2xl max-h-[86dvh] flex flex-col rounded-[2rem] border overflow-hidden"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        {/* Header (no tabs — dedicated modal per document) */}
        <div
          className="px-6 sm:px-7 py-5 border-b flex items-center justify-between gap-4 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <h2 id="legal-modal-title" className="text-lg font-semibold tracking-tight truncate">
              {modalTitle}
            </h2>
            <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              {brandName}
              {company.address ? ` · ${company.address}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="h-9 w-9 aspect-square rounded-full border inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0 transition-colors"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content with sleek padding so scrollbar never touches rounded edges */}
        <div className="px-6 sm:px-7 py-6 overflow-y-auto modal-scroll space-y-5 text-sm leading-relaxed">
          {tab === 'claims' && (
            claimCode ? (
              <div className="py-8 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <p className="text-xs font-mono-label uppercase tracking-wider" style={{ color: 'var(--brand-accent)' }}>
                    Hoja registrada
                  </p>
                  <h3 className="text-2xl font-semibold tracking-tight mt-1 font-mono-label tabular-nums">
                    {claimCode}
                  </h3>
                  <p className="text-sm mt-2 max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
                    Tu {type.toLowerCase()} ha sido recibido y enviado a nuestra bandeja de atención.
                    Conserva este código para su seguimiento. Responderemos a <strong>{email}</strong>.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={resetClaimForm}
                    className="h-10 px-5 rounded-full border text-xs font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Registrar otro
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-10 px-5 rounded-full text-xs font-medium pill-cta cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitClaim} className="space-y-4 pb-1" autoComplete="off">
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Conforme a la normativa vigente de protección al consumidor, puedes registrar un{' '}
                  <strong>Reclamo</strong> (disconformidad relacionada al servicio) o una{' '}
                  <strong>Queja</strong> (malestar respecto a la atención recibida).
                </p>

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
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">Nombre completo *</span>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">DNI / CE *</span>
                    <input
                      type="text"
                      required
                      value={documentNumber}
                      onChange={(e) => setDocumentNumber(e.target.value)}
                      className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">Correo electrónico *</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">Teléfono *</span>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium">Dirección *</span>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">Tipo *</span>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value as 'RECLAMO' | 'QUEJA')}
                      className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
                    >
                      <option value="RECLAMO">Reclamo</option>
                      <option value="QUEJA">Queja</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium">Plan / Servicio (opcional)</span>
                    <input
                      type="text"
                      value={serviceName}
                      onChange={(e) => setServiceName(e.target.value)}
                      placeholder="Ej. Fibra Familia 300"
                      className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium">Detalle del reclamo o queja *</span>
                  <textarea
                    required
                    rows={3}
                    value={detail}
                    onChange={(e) => setDetail(e.target.value)}
                    placeholder="Describe claramente lo ocurrido..."
                    className="w-full min-w-0 p-3.5 rounded-xl border text-sm outline-none resize-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium">Pedido concreto *</span>
                  <textarea
                    required
                    rows={2}
                    value={request}
                    onChange={(e) => setRequest(e.target.value)}
                    placeholder="Indica la solución o respuesta esperada..."
                    className="w-full min-w-0 p-3.5 rounded-xl border text-sm outline-none resize-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </label>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all disabled:opacity-65 cursor-pointer"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {loading ? 'Registrando...' : 'Enviar al Libro de Reclamaciones'}
                  </button>
                </div>
              </form>
            )
          )}

          {tab === 'privacy' && (
            <div className="space-y-4" style={{ color: 'var(--text-muted)' }}>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  1. Responsable del tratamiento
                </h3>
                <p>
                  {brandName} es responsable del tratamiento de los datos personales recopilados a
                  través de este portal web, formularios de instalación, consultas por DNI y canales
                  de soporte autorizados.
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  2. Datos que recopilamos y finalidad
                </h3>
                <p>
                  Recopilamos datos de identificación y contacto (nombre, documento de identidad,
                  teléfono, correo electrónico y dirección de instalación) únicamente para validar
                  cobertura técnica, prestar el servicio de telecomunicaciones, emitir recibos y
                  atender solicitudes o reclamos.
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  3. Protección y confidencialidad
                </h3>
                <p>
                  No comercializamos ni cedemos tus datos personales a terceros con fines
                  publicitarios. Aplicamos medidas técnicas y organizativas de seguridad para
                  proteger la información contra accesos no autorizados.
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  4. Derechos del titular
                </h3>
                <p>
                  Puedes solicitar acceso, rectificación, actualización o eliminación de tus datos
                  escribiendo a <strong style={{ color: 'var(--text-primary)' }}>{contactEmail}</strong>.
                </p>
              </section>
            </div>
          )}

          {tab === 'terms' && (
            <div className="space-y-4" style={{ color: 'var(--text-muted)' }}>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  1. Objeto del servicio
                </h3>
                <p>
                  {brandName} brinda servicios de acceso a Internet de fibra óptica FTTH y servicios
                  complementarios sujetos a factibilidad técnica, cobertura geográfica y condiciones
                  comerciales del plan contratado.
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  2. Instalación y equipos
                </h3>
                <p>
                  La instalación se coordina dentro de los plazos informados tras validar cobertura.
                  El titular debe brindar acceso adecuado al domicilio y conservar en buen estado
                  los equipos instalados bajo modalidad de comodato o préstamo, según contrato.
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  3. Facturación y pagos
                </h3>
                <p>
                  Los recibos se emiten según el ciclo de facturación acordado. Los pagos pueden
                  realizarse mediante Yape, Plin, transferencia bancaria o agentes autorizados y
                  verificarse desde el portal de autoatención con DNI.
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                  4. Soporte y mantenimientos
                </h3>
                <p>
                  Las incidencias técnicas se atienden a través de nuestros canales oficiales. Los
                  trabajos de mantenimiento preventivo serán comunicados oportunamente para
                  minimizar el impacto en la continuidad del servicio.
                </p>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
