import { FileCheck2, Headset, Zap } from 'lucide-react';

const BENEFITS = [
  {
    icon: Zap,
    title: 'Velocidad real simétrica',
    description:
      'Sube archivos pesados, trabaja en la nube y transmite en 4K con la misma estabilidad en cada dispositivo de tu hogar u oficina.',
  },
  {
    icon: Headset,
    title: 'Soporte técnico cercano',
    description:
      'Equipo técnico propio en campo y atención ágil por WhatsApp para resolver cualquier incidencia sin esperas interminables.',
  },
  {
    icon: FileCheck2,
    title: 'Transparencia digital',
    description:
      'Consulta tu contrato, historial de recibos y actas de instalación firmadas en segundos usando únicamente tu número de DNI.',
  },
];

export function BenefitsSection() {
  return (
    <section id="beneficios" className="py-16 md:py-24 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="max-w-2xl mb-10 md:mb-14">
          <p
            className="text-xs font-semibold uppercase tracking-wider mb-2.5"
            style={{ color: 'var(--brand-accent)' }}
          >
            Por qué elegirnos
          </p>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
            Conectividad pensada para funcionar todos los días.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-3xl border p-7 transition-all hover:-translate-y-0.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div
                  className="w-11 h-11 rounded-2xl inline-flex items-center justify-center mb-5"
                  style={{
                    backgroundColor: 'var(--md3-accent-container)',
                    color: 'var(--brand-accent)',
                  }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold tracking-tight">{item.title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
