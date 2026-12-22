import { AlertTriangle, CheckCircle2, Copy, MessageSquare, Users, X } from 'lucide-react';
import { FTTH_NODE_TYPE_LABELS, type FtthOutageImpactResult } from '@fastline/shared';
import { useToast } from '../../providers/GlobalToastProvider.js';

interface OutageImpactModalProps {
  impact: FtthOutageImpactResult | null;
  onClose: () => void;
  onFocusNode?: (nodeId: string) => void;
}

export function OutageImpactModal({ impact, onClose, onFocusNode }: OutageImpactModalProps) {
  const { showToast: rawToast } = useToast();
  const showToast = (title: string, variant: 'success' | 'error' | 'info' | 'warning' = 'info') =>
    rawToast({ variant: variant === 'warning' ? 'info' : variant, title });

  if (!impact) return null;

  const hasImpact = impact.affectedCustomers.length > 0 || impact.affectedNodes.length > 0;
  const noticeMessage = `Estimado cliente, detectamos una incidencia técnica en la zona de "${impact.targetName}". Nuestro equipo técnico ya está trabajando para restablecer el servicio lo antes posible. Disculpe las molestias.`;

  function handleCopyPhones() {
    if (!impact) return;
    const phones = impact.affectedCustomers
      .map((c) => c.phone)
      .filter(Boolean)
      .join(', ');
    if (!phones) {
      showToast('No hay teléfonos registrados en los clientes afectados', 'warning');
      return;
    }
    void navigator.clipboard.writeText(phones);
    showToast('Teléfonos copiados al portapapeles', 'success');
  }

  function handleCopyMessage() {
    void navigator.clipboard.writeText(noticeMessage);
    showToast('Mensaje de aviso copiado', 'success');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: hasImpact ? 'rgba(239,68,68,0.08)' : 'rgba(16,185,129,0.08)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: hasImpact ? 'rgba(239,68,68,0.16)' : 'rgba(16,185,129,0.16)',
                color: hasImpact ? '#ef4444' : '#10b981',
              }}
            >
              {hasImpact ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold truncate">
                Simulador de impacto: {impact.targetName}
              </h3>
              <p className="text-xs opacity-70">
                Corte en {impact.targetKind === 'NODE' ? 'nodo' : 'cable'} ·{' '}
                {impact.affectedNodes.length} nodos y {impact.affectedCustomers.length} clientes
                afectados
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:opacity-100 opacity-70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Affected Nodes */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide opacity-60 mb-2">
              Nodos sin servicio ({impact.affectedNodes.length})
            </div>
            {impact.affectedNodes.length === 0 ? (
              <div
                className="text-xs p-3 rounded-xl border opacity-75"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                No hay nodos aguas abajo afectados (posible redundancia o sin ruta a un POP).
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {impact.affectedNodes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onFocusNode?.(n.id);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer hover:opacity-80 transition-opacity"
                    style={{
                      borderColor: 'rgba(239,68,68,0.3)',
                      backgroundColor: 'rgba(239,68,68,0.08)',
                      color: '#ef4444',
                    }}
                  >
                    {n.code ? `${n.code} · ` : ''}
                    {n.name} ({FTTH_NODE_TYPE_LABELS[n.type]})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Affected Customers */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-xs font-semibold uppercase tracking-wide opacity-60 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                Clientes afectados ({impact.affectedCustomers.length})
              </div>
              {impact.affectedCustomers.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyPhones}
                    className="text-xs px-2.5 py-1 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer hover:opacity-80"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Copy className="w-3 h-3" />
                    Copiar teléfonos
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="text-xs px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 text-white"
                    style={{ backgroundColor: '#16a34a' }}
                  >
                    <MessageSquare className="w-3 h-3" />
                    Copiar aviso WhatsApp
                  </button>
                </div>
              )}
            </div>

            {impact.affectedCustomers.length === 0 ? (
              <div
                className="text-xs p-3 rounded-xl border opacity-75"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                Ningún cliente vinculado queda desconectado por esta falla.
              </div>
            ) : (
              <div
                className="rounded-xl border divide-y overflow-hidden"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {impact.affectedCustomers.map((c) => (
                  <div
                    key={c.customerId}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    style={{ backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{c.fullName}</div>
                      <div className="opacity-65 truncate">
                        {c.nodeName}
                        {c.portLabel ? ` · ${c.portLabel}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono opacity-80">{c.phone ?? 'Sin tel.'}</div>
                      {c.phone && (
                        <a
                          href={`https://wa.me/${c.phone.replace(/\D/g, '')}?text=${encodeURIComponent(noticeMessage)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-medium hover:underline"
                          style={{ color: '#16a34a' }}
                        >
                          Enviar WhatsApp →
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
