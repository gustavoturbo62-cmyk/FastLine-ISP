import { ChevronDown } from 'lucide-react';

const FAQS = [
  {
    q: '¿Cuánto demora la instalación después de solicitar el plan?',
    a: 'Una vez validada la cobertura en tu domicilio, coordinamos la visita técnica normalmente dentro de las siguientes 24 a 48 horas.',
  },
  {
    q: '¿La velocidad es realmente simétrica?',
    a: 'Sí. En nuestros planes de fibra óptica FTTH ofrecemos la misma velocidad de subida y bajada para videollamadas, trabajo remoto, juegos en línea y carga de archivos.',
  },
  {
    q: '¿Cómo puedo consultar mis recibos o mi contrato?',
    a: 'Solo ingresa tu número de DNI en la sección "Mi servicio" de esta misma página para ver tu plan actual, recibos pagados o pendientes y tus actas de instalación digitales.',
  },
  {
    q: '¿Qué necesito para contratar el servicio?',
    a: 'Tu documento de identidad (DNI), una dirección exacta dentro de nuestra zona de cobertura y un número de contacto para coordinar la instalación.',
  },
  {
    q: '¿Ofrecen soporte técnico local?',
    a: 'Sí, contamos con equipo técnico propio y atención directa para diagnóstico remoto o visita en campo cuando sea necesario.',
  },
];

export function FaqSection() {
  return (
    <section
      id="faq"
      className="py-16 md:py-24 border-t"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
          <p
            className="font-mono-label text-[11px] uppercase tracking-wider mb-2.5"
            style={{ color: 'var(--brand-accent)' }}
          >
            06 · Preguntas frecuentes
          </p>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
            Resolvemos tus dudas antes de instalar.
          </h2>
        </div>

        <div className="space-y-3">
          {FAQS.map((item, idx) => (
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
      </div>
    </section>
  );
}
