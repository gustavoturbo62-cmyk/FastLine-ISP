import { Star } from 'lucide-react';

const TESTIMONIALS = [
  {
    quote:
      'Trabajo todo el día con videollamadas y subida de archivos pesados. Desde que contratamos fibra simétrica no hemos tenido ni un corte.',
    author: 'María Fernanda R.',
    role: 'Hogar · Trabajo remoto',
    segment: 'Hogar',
  },
  {
    quote:
      'En nuestro local conectamos cámaras, punto de venta y WiFi para clientes al mismo tiempo. La instalación fue rápida y el acta digital impecable.',
    author: 'Carlos Mendoza',
    role: 'Comercio local · Cafetería',
    segment: 'Comercio',
  },
  {
    quote:
      'Necesitábamos estabilidad real para el equipo de oficina y facturación electrónica. La atención por WhatsApp resuelve todo en minutos.',
    author: 'Lucía Paredes',
    role: 'Estudio contable · Oficina',
    segment: 'Oficina',
  },
  {
    quote:
      'El ping se mantiene bajísimo incluso en hora punta. Juegos en línea y streaming 4K en varios cuartos sin ningún lag.',
    author: 'Diego Salazar',
    role: 'Hogar · Gaming & Streaming',
    segment: 'Hogar',
  },
  {
    quote:
      'Consulto mis recibos y comprobantes con mi DNI en segundos. Muy ordenado, transparente y fácil de pagar con Yape.',
    author: 'Andrea Quispe',
    role: 'Consultorio dental · Clínica',
    segment: 'Empresa',
  },
  {
    quote:
      'Dictamos clases virtuales todos los días con pantalla compartida en HD. La subida simétrica marcó una diferencia enorme.',
    author: 'Jorge Castillo',
    role: 'Academia privada · Educación',
    segment: 'Oficina',
  },
];

export function TestimonialsSection() {
  return (
    <section
      id="testimonios"
      className="py-16 md:py-24 border-t overflow-hidden"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 mb-10 md:mb-12">
        <div className="max-w-2xl">
          <p
            className="font-mono-label text-[11px] uppercase tracking-wider mb-2.5"
            style={{ color: 'var(--brand-accent)' }}
          >
            Casos de éxito
          </p>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
            Hogares, comercios y oficinas que confían en nuestra red.
          </h2>
        </div>
      </div>

      {/* Full-bleed infinite marquee */}
      <div className="marquee-viewport marquee-mask w-full overflow-hidden py-2">
        <div className="marquee-track-slow px-4">
          {[...TESTIMONIALS, ...TESTIMONIALS].map((item, idx) => (
            <blockquote
              key={`${item.author}-${idx}`}
              aria-hidden={idx >= TESTIMONIALS.length}
              className="w-[320px] sm:w-[370px] shrink-0 rounded-3xl border p-7 flex flex-col justify-between transition-all hover:-translate-y-1 hover:border-[var(--brand-accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-5">
                  <div className="flex items-center gap-0.5 text-amber-500" aria-label="5 de 5 estrellas">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star key={s} className="w-4 h-4 fill-current" />
                    ))}
                  </div>
                  <span
                    className="px-2.5 py-0.5 rounded-full font-mono-label text-[10px] border"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    {item.segment}
                  </span>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  “{item.quote}”
                </p>
              </div>

              <footer className="mt-6 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <p className="text-sm font-semibold">{item.author}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {item.role}
                </p>
              </footer>
            </blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}
