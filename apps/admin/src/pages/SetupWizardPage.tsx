import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ArrowRight, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';

export function SetupWizardPage() {
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const { showToast } = useToast();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyTradeName, setCompanyTradeName] = useState('FASTLINE');
  const [companyLegalName, setCompanyLegalName] = useState('FASTLINE Telecomunicaciones S.A.');
  const [tenantSlug, setTenantSlug] = useState('fastline-matriz');

  async function handleComplete(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch('/admin/api/v1/public/setup/complete', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          password,
          companyTradeName,
          companyLegalName,
          tenantSlug,
        }),
      });
      if (!res.ok) {
        showToast({ variant: 'error', title: 'Error en instalación', description: res.error.message });
        return;
      }
      showToast({
        variant: 'success',
        title: 'Instalación completada',
        description: 'Superadmin y tenant inicial creados. Ahora puedes iniciar sesión.',
      });
      await refreshSession();
      navigate('/login');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 vercel-grid-bg"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-semibold tracking-tight">
            Asistente de Instalación Inicial
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Se activa únicamente cuando no existen usuarios. Al finalizar se autobloquea.
          </p>
        </div>

        <div className="flex items-center justify-center gap-3 mb-6 text-xs">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`px-3 py-1 rounded-full border ${
                step === n ? 'font-medium' : 'opacity-50'
              }`}
              style={{
                borderColor: step === n ? 'var(--text-primary)' : 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              Paso {n}
            </div>
          ))}
        </div>

        <form
          onSubmit={handleComplete}
          className="rounded-xl border p-6 space-y-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-lg border" style={{ borderColor: 'var(--border-subtle)' }}>
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-medium">Base de datos conectada</h2>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                    PostgreSQL respondió correctamente y el sistema está listo para crear el
                    primer Super Administrador y el tenant raíz.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full h-10 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                Continuar <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3.5">
              <h2 className="text-sm font-semibold">Cuenta Super Administrador</h2>
              <div className="space-y-1">
                <label htmlFor="setup-fullname" className="block text-xs font-medium">
                  Nombre completo
                </label>
                <input
                  id="setup-fullname"
                  required
                  placeholder="Nombre completo"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="setup-email" className="block text-xs font-medium">
                  Correo electrónico
                </label>
                <input
                  id="setup-email"
                  required
                  type="email"
                  placeholder="admin@fastline.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="setup-password" className="block text-xs font-medium">
                  Contraseña (mín. 8 caracteres)
                </label>
                <input
                  id="setup-password"
                  required
                  type="password"
                  minLength={8}
                  placeholder="Contraseña (mín. 8 caracteres)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="h-10 px-4 rounded-lg text-sm border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Atrás
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (fullName.trim().length < 2) {
                      showToast({
                        variant: 'error',
                        title: 'Campo requerido',
                        description: 'Ingresa el nombre completo del administrador.',
                      });
                      return;
                    }
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                      showToast({
                        variant: 'error',
                        title: 'Correo inválido',
                        description: 'Ingresa un correo electrónico válido.',
                      });
                      return;
                    }
                    if (password.length < 8) {
                      showToast({
                        variant: 'error',
                        title: 'Contraseña muy corta',
                        description: 'La contraseña debe tener al menos 8 caracteres.',
                      });
                      return;
                    }
                    setStep(3);
                  }}
                  className="flex-1 h-10 rounded-lg text-sm font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  Continuar
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3.5">
              <h2 className="text-sm font-semibold">Empresa y Tenant Principal</h2>
              <input
                required
                placeholder="Nombre comercial"
                value={companyTradeName}
                onChange={(e) => setCompanyTradeName(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
              <input
                placeholder="Razón social"
                value={companyLegalName}
                onChange={(e) => setCompanyLegalName(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
              <input
                required
                placeholder="Slug tenant (ej. fastline-matriz)"
                value={tenantSlug}
                onChange={(e) => setTenantSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                className="w-full h-10 px-3 text-sm font-mono rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="h-10 px-4 rounded-lg text-sm border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Atrás
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-10 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Finalizar instalación
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
