import { useState } from 'react';
import { ChevronDown, Wrench } from 'lucide-react';

type FaqCategory = 'instalacion' | 'pagos' | 'soporte';

const FAQ_CATEGORIES: Array<{ id: FaqCategory; label: string }> = [
  { id: 'instalacion', label: 'Instalación' },
  { id: 'pagos', label: 'Pagos' },
  { id: 'soporte', label: 'Soporte técnico' },
];

const FAQ_ITEMS: Record<FaqCategory, Array<{ q: string; a: string }>> = {
  instalacion: [
    {
      q: '¿Cuánto demora la instalación después de solicitar el plan?',
      a: 'Una vez validada la cobertura en tu domicilio, coordinamos la visita técnica normalmente dentro de las siguientes 24 a 48 horas.',
    },
    {
      q: '¿Qué necesito para contratar el servicio?',
      a: 'Tu documento de identidad (DNI), una dirección exacta dentro de nuestra zona de cobertura y un número de contacto para coordinar la instalación.',
    },
    {
      q: '¿Entregan comprobante o acta al finalizar la instalación?',
      a: 'Sí, al activar tu servicio generamos un acta digital firmada que puedes consultar en cualquier momento con tu DNI.',
    },
  ],
  pagos: [
    {
      q: '¿Qué métodos de pago aceptan?',
      a: 'Aceptamos Yape, Plin, transferencia bancaria y efectivo en oficina o agentes autorizados.',
    },
    {
      q: '¿Cómo envío mi comprobante de pago?',
      a: 'Puedes subir la captura directamente desde el modal de consulta por DNI en tu recibo pendiente, o enviarla por WhatsApp.',
    },
    {
      q: '¿Dónde veo mis recibos anteriores?',
      a: 'Ingresa tu DNI en "Mi Servicio" y revisa el historial completo de recibos pagados, pendientes y vencidos.',
    },
  ],
  soporte: [
    {
      q: '¿La velocidad es realmente simétrica?',
      a: 'Sí. En nuestros planes de fibra óptica FTTH ofrecemos la misma velocidad de subida y bajada para videollamadas, trabajo remoto y streaming.',
    },
    {
      q: '¿Qué hago si mi router muestra luz roja (LOS)?',
      a: 'Verifica que el cable de fibra no esté doblado y repórtalo desde el botón "Reportar avería" para enviar un técnico con tu contexto.',
    },
    {
      q: '¿Ofrecen soporte técnico local?',
      a: 'Sí, contamos con equipo técnico propio y atención directa para diagnóstico remoto o visita en campo.',
    },
  ],
};

interface FaqSectionProps {
  onOpenFault?: () => void;
}

export function FaqSection({ onOpenFault }: FaqSectionProps) {
  const [category, setCategory] = useState<FaqCategory>('instalacion');
  const items = FAQ_ITEMS[category];

  return (
    <section
      id="faq"
      className="py-16 md:py-24 border-t"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <p
            className="font-mono-label text-[11px] uppercase tracking-wider mb-2.5"
            style={{ color: 'var(--brand-accent)' }}
          >
            06 · Preguntas frecuentes
          </p>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
            Resolvemos tus dudas al instante.
          </h2>
        </div>

        {/* Category pill tabs */}
        <div className="flex justify-center mb-8">
          <div
            className="inline-flex items-center gap-1 p-1 rounded-full border overflow-x-auto scrollbar-none max-w-full"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
            role="tablist"
          >
            {FAQ_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(cat.id)}
                  className="px-4 h-9 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-all cursor-pointer shrink-0"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => (
            <details
              key={item.q}
              name="fastline-faq"
              open={idx === 0}
              className="faq-item rounded-2xl border overflow-hidden transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <summary className="min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 cursor-pointer select-none font-medium text-sm sm:text-base">
                <span>{item.q}</span>
                <ChevronDown
                  className="faq-chevron w-4 h-4 shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                />
              </summary>
              <div
                className="px-5 sm:px-6 pb-5 text-sm leading-relaxed border-t pt-4"
                style={{
                  color: 'var(--text-muted)',
                  borderColor: 'color-mix(in srgb, var(--border-subtle) 65%, transparent)',
                }}
              >
                {item.a}
              </div>
            </details>
          ))}
        </div>

        {onOpenFault && (
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={onOpenFault}
              className="h-11 px-6 rounded-full border inline-flex items-center gap-2 text-sm font-medium hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <Wrench className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
              ¿Tienes una avería? Repórtala aquí
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
