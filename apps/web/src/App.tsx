import { ArrowUpRight, ShieldCheck, Layers, RefreshCw } from 'lucide-react';

export default function App() {
  const adminUrl =
    typeof window !== 'undefined' && window.location.port === '5173'
      ? 'http://localhost:5174/admin/'
      : '/admin/';

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="h-16 px-6 md:px-10 flex items-center justify-between border-b"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2.5">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path d="M12 2L22 20H15.5L12 13L8.5 20H2L12 2Z" fill="currentColor" />
          </svg>
          <span className="font-semibold tracking-tight text-sm">FASTLINE</span>
        </div>

        <a
          href={adminUrl}
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-sm font-medium transition-opacity hover:opacity-85"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          Ir al Panel Admin
          <ArrowUpRight className="w-4 h-4" />
        </a>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
        <div
          className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium border mb-6"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-muted)',
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Fase 1 · Base SaaS Multi-Tenant para ISP
        </div>

        <h1 className="text-4xl md:text-5xl font-semibold tracking-tight max-w-2xl leading-[1.1]">
          Infraestructura SaaS limpia para operar tu ISP.
        </h1>

        <p
          className="mt-4 text-base md:text-lg max-w-xl"
          style={{ color: 'var(--text-muted)' }}
        >
          Núcleo multi-tenant con aislamiento por <code className="font-mono text-sm">tenantId</code>,
          RBAC visual, configuración global claro/oscuro y actualizador seguro desde GitHub.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a
            href={adminUrl}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg text-sm font-medium transition-opacity hover:opacity-85"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            Iniciar sesión en Admin
            <ArrowUpRight className="w-4 h-4" />
          </a>
        </div>

        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl w-full text-left">
          {[
            {
              icon: Layers,
              title: 'Multi-tenant nativo',
              desc: 'Aislamiento estricto por tenantId listo para múltiples ISPs y planes.',
            },
            {
              icon: ShieldCheck,
              title: 'Auth y RBAC granular',
              desc: 'Argon2id, JWT corto, cookies HttpOnly rotativas y matriz visual de permisos.',
            },
            {
              icon: RefreshCw,
              title: 'GitHub Updater seguro',
              desc: 'Actualizaciones híbridas con backup pg_dump previo y rollback automático.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="p-5 rounded-lg border"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <item.icon className="w-4 h-4 mb-3" style={{ color: 'var(--text-primary)' }} />
              <h2 className="text-sm font-medium">{item.title}</h2>
              <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
