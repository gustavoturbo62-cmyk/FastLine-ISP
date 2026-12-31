import { useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  customerLoginSchema,
  getAccessibleForeground,
  loginPinSchema,
  loginSchema,
} from '@fastline/shared';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { NO_AUTOFILL_INPUT_PROPS } from '../lib/noAutofill.js';

type LoginTab = 'company' | 'customer';
type CompanyAuthMethod = 'credentials' | 'pin';

export function LoginPage() {
  const navigate = useNavigate();
  const { login, loginWithPin, loginAsCustomer } = useAuth();
  const { company, appearance } = useSystemConfig();
  const { showToast } = useToast();

  const lightThemeVars = {
    colorScheme: 'light',
    '--bg-canvas': appearance.lightBackgroundColor || '#f4f6fa',
    '--bg-surface': appearance.lightSurfaceColor || '#ffffff',
    '--bg-subtle': '#f1f4f9',
    '--border-subtle': '#e3e8ef',
    '--border-strong': '#cbd5e1',
    '--text-primary': '#0f172a',
    '--text-muted': '#64748b',
    '--brand-primary': appearance.lightPrimaryColor || '#094F98',
    '--brand-primary-foreground': getAccessibleForeground(appearance.lightPrimaryColor || '#094F98'),
    '--brand-secondary': appearance.lightSecondaryColor || '#1e293b',
    '--brand-accent': appearance.lightPrimaryColor || '#094F98',
    '--brand-danger': appearance.lightDangerColor || '#dc2626',
    '--dot-color': 'rgba(15, 23, 42, 0.045)',
    '--md3-accent-container': 'color-mix(in srgb, var(--brand-primary) 11%, transparent)',
    '--md3-danger-container': 'color-mix(in srgb, var(--brand-danger) 10%, transparent)',
  } as CSSProperties;

  const [activeTab, setActiveTab] = useState<LoginTab>('company');
  const [companyMethod, setCompanyMethod] = useState<CompanyAuthMethod>('credentials');

  // Company: email + password
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Company: PIN (6 or 8 digits)
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);

  // Customer: DNI + verification code (customer code or last 4 digits of phone)
  const [dni, setDni] = useState('');
  const [verificationCode, setVerificationCode] = useState('');

  const [rememberMe, setRememberMe] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    pin?: string;
    dni?: string;
    verificationCode?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pinReady = pin.length === 6 || pin.length === 8;

  function switchTab(next: LoginTab) {
    setActiveTab(next);
    setFieldErrors({});
    setFormError(null);
  }

  function switchCompanyMethod(next: CompanyAuthMethod) {
    setCompanyMethod(next);
    setFieldErrors({});
    setFormError(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    if (activeTab === 'company' && companyMethod === 'credentials') {
      const parsed = loginSchema.safeParse({ email, password, rememberMe });
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        setFieldErrors({
          email: errors.email?.[0],
          password: errors.password?.[0],
        });
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await login(parsed.data.email, parsed.data.password, parsed.data.rememberMe);
        if (!result.ok) {
          setFormError(result.message ?? 'Correo o contraseña incorrectos.');
          return;
        }
        showToast({
          variant: 'success',
          title: `Bienvenido a ${company.tradeName}`,
        });
        navigate(result.user?.role.slug === 'technician' ? '/technician' : '/');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (activeTab === 'company' && companyMethod === 'pin') {
      const parsed = loginPinSchema.safeParse({ pin, rememberMe });
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        setFieldErrors({ pin: errors.pin?.[0] });
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await loginWithPin(parsed.data.pin, parsed.data.rememberMe);
        if (!result.ok) {
          setFormError(result.message ?? 'PIN incorrecto.');
          return;
        }
        showToast({
          variant: 'success',
          title: `Bienvenido a ${company.tradeName}`,
        });
        navigate(result.user?.role.slug === 'technician' ? '/technician' : '/');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Customer tab: DNI + verificationCode login
    const parsed = customerLoginSchema.safeParse({ dni, verificationCode, rememberMe });
    if (!parsed.success) {
      const errors = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        dni: errors.dni?.[0],
        verificationCode: errors.verificationCode?.[0],
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await loginAsCustomer(
        parsed.data.dni,
        parsed.data.verificationCode,
        parsed.data.rememberMe,
      );
      if (!result.ok) {
        setFormError(result.message ?? 'DNI o código de verificación incorrecto.');
        return;
      }
      showToast({
        variant: 'success',
        title: `Bienvenido a ${company.tradeName}`,
      });
      navigate('/portal');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-dvh flex items-center justify-center relative overflow-hidden px-4 py-10"
      style={{
        ...lightThemeVars,
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
        backgroundImage:
          'radial-gradient(circle at 20% 15%, color-mix(in srgb, var(--brand-primary) 9%, transparent) 0%, transparent 45%), radial-gradient(circle at 80% 85%, color-mix(in srgb, var(--brand-primary) 7%, transparent) 0%, transparent 45%)',
      }}
    >
      {/* Subtle modern square grid + radial vignette fade */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, color-mix(in srgb, var(--brand-primary) 6%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--brand-primary) 6%, transparent) 1px, transparent 1px), radial-gradient(color-mix(in srgb, var(--brand-primary) 16%, transparent) 1px, transparent 1px)',
          backgroundSize: '32px 32px, 32px 32px, 32px 32px',
          backgroundPosition: '-1px -1px, -1px -1px, -0.5px -0.5px',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 68% at 50% 50%, #000 35%, transparent 100%)',
          maskImage:
            'radial-gradient(ellipse 75% 68% at 50% 50%, #000 35%, transparent 100%)',
        }}
      />

      <main className="relative z-10 w-full max-w-[420px] animate-md3-dialog">
        <div
          className="rounded-[2rem] border p-6 sm:p-8 space-y-6"
          style={{
            borderColor: 'color-mix(in srgb, var(--border-subtle) 85%, transparent)',
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
            backdropFilter: 'blur(16px)',
            boxShadow:
              '0 20px 50px -20px rgba(15, 23, 42, 0.14), 0 4px 12px -4px rgba(15, 23, 42, 0.05)',
          }}
        >
          {/* Segmented Primary Tabs: Empresa | Cliente */}
          <div
            role="tablist"
            aria-label="Tipo de acceso"
            className="grid grid-cols-2 gap-1 p-1.5 rounded-full"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            {(
              [
                { id: 'company', label: 'Empresa', icon: Building2 },
                { id: 'customer', label: 'Cliente', icon: User },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => switchTab(tab.id)}
                  className="h-10 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer whitespace-nowrap"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--brand-primary)',
                          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.08)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-xs leading-relaxed"
                style={{
                  borderColor: 'color-mix(in srgb, var(--brand-danger) 28%, transparent)',
                  backgroundColor: 'var(--md3-danger-container)',
                  color: 'var(--brand-danger)',
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {activeTab === 'company' ? (
              <>
                {/* Sub-method switch: Correo | PIN */}
                <div
                  className="grid grid-cols-2 gap-2"
                  role="group"
                  aria-label="Método de acceso de empresa"
                >
                  {(
                    [
                      { id: 'credentials', label: 'Correo', icon: Mail },
                      { id: 'pin', label: 'PIN (6 o 8)', icon: KeyRound },
                    ] as const
                  ).map((m) => {
                    const active = companyMethod === m.id;
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => switchCompanyMethod(m.id)}
                        className="h-10 px-3 rounded-2xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98]"
                        style={{
                          backgroundColor: active
                            ? 'var(--md3-accent-container)'
                            : 'var(--bg-surface)',
                          borderColor: active
                            ? 'color-mix(in srgb, var(--brand-primary) 35%, transparent)'
                            : 'var(--border-subtle)',
                          color: active ? 'var(--brand-primary)' : 'var(--text-muted)',
                        }}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {companyMethod === 'credentials' ? (
                  <div className="space-y-4 pt-1">
                    <div className="space-y-1.5">
                      <label htmlFor="email" className="block text-xs font-semibold">
                        Correo electrónico
                      </label>
                      <div className="relative">
                        <Mail
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          style={{ color: 'var(--text-muted)' }}
                        />
                        <input
                          id="email"
                          type="email"
                          autoFocus
                          autoComplete="email"
                          placeholder="usuario@empresa.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full h-12 pl-10 pr-4 text-base sm:text-sm rounded-2xl border outline-none transition-all focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand-primary)_14%,transparent)]"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: fieldErrors.email
                              ? 'var(--brand-danger)'
                              : 'transparent',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                      {fieldErrors.email && (
                        <p className="text-xs" style={{ color: 'var(--brand-danger)' }}>
                          {fieldErrors.email}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="password" className="block text-xs font-semibold">
                          Contraseña
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            showToast({
                              variant: 'info',
                              title: 'Recuperación de contraseña',
                              description:
                                'Contacta al administrador o configura una conexión Email API en Ajustes.',
                            })
                          }
                          className="text-[11px] font-medium transition-opacity hover:opacity-75 cursor-pointer"
                          style={{ color: 'var(--brand-primary)' }}
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      </div>

                      <div className="relative">
                        <Lock
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          style={{ color: 'var(--text-muted)' }}
                        />
                        <input
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full h-12 pl-10 pr-12 text-base sm:text-sm rounded-2xl border outline-none transition-all focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand-primary)_14%,transparent)]"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: fieldErrors.password
                              ? 'var(--brand-danger)'
                              : 'transparent',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                          className="absolute right-0 top-0 h-12 w-12 inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-70"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {fieldErrors.password && (
                        <p className="text-xs" style={{ color: 'var(--brand-danger)' }}>
                          {fieldErrors.password}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="pin" className="block text-xs font-semibold">
                        PIN de acceso
                      </label>
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-semibold"
                        style={{ color: pinReady ? '#059669' : 'var(--text-muted)' }}
                      >
                        {pinReady && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {pin.length} / 6–8 dígitos
                      </span>
                    </div>

                    <div className="relative">
                      <input
                        id="pin"
                        type={showPin ? 'text' : 'password'}
                        autoFocus
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={8}
                        autoComplete="one-time-code"
                        name="fastline_numeric_pin"
                        placeholder="••••••"
                        value={pin}
                        onKeyDown={(e) => {
                          if (
                            e.key.length === 1 &&
                            !/^\d$/.test(e.key) &&
                            !e.ctrlKey &&
                            !e.metaKey
                          ) {
                            e.preventDefault();
                          }
                        }}
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 8);
                          setPin(digitsOnly);
                        }}
                        className="w-full h-14 pl-5 pr-12 text-center text-xl font-mono tracking-[0.4em] tabular-nums rounded-2xl border outline-none transition-all focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand-primary)_14%,transparent)]"
                        style={
                          {
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: fieldErrors.pin
                              ? 'var(--brand-danger)'
                              : pinReady
                                ? 'color-mix(in srgb, #059669 45%, transparent)'
                                : 'transparent',
                            color: 'var(--text-primary)',
                          } as CSSProperties
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                        className="absolute right-0 top-0 h-14 w-12 inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-70"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Visual PIN progress dots */}
                    <div className="flex items-center justify-center gap-2 py-1" aria-hidden="true">
                      {Array.from({ length: 8 }).map((_, idx) => {
                        const filled = idx < pin.length;
                        const optional = idx >= 6;
                        return (
                          <span
                            key={idx}
                            className={`rounded-full transition-all duration-150 ${
                              filled ? 'w-2.5 h-2.5 scale-110' : 'w-2 h-2'
                            }`}
                            style={{
                              backgroundColor: filled
                                ? pinReady
                                  ? '#059669'
                                  : 'var(--brand-primary)'
                                : optional
                                  ? 'transparent'
                                  : 'var(--border-strong)',
                              border: optional && !filled ? '1px dashed var(--border-strong)' : 'none',
                            }}
                          />
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-center" style={{ color: 'var(--text-muted)' }}>
                      Ingresa tu PIN numérico asignado de 6 u 8 dígitos.
                    </p>

                    {fieldErrors.pin && (
                      <p className="text-xs text-center" style={{ color: 'var(--brand-danger)' }}>
                        {fieldErrors.pin}
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="customer-dni" className="block text-xs font-semibold">
                    DNI registrado
                  </label>
                  <span
                    className="text-[11px] font-mono tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {dni.length} dígitos
                  </span>
                </div>
                <div className="relative">
                  <IdCard
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    id="customer-dni"
                    type="text"
                    autoFocus
                    inputMode="numeric"
                    maxLength={20}
                    autoComplete="off"
                    placeholder="Ej. 74214636"
                    value={dni}
                    onChange={(e) => setDni(e.target.value.replace(/\s+/g, ''))}
                    className="w-full h-12 pl-10 pr-4 text-base sm:text-sm font-mono tracking-wider tabular-nums rounded-2xl border outline-none transition-all focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand-primary)_14%,transparent)]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: fieldErrors.dni ? 'var(--brand-danger)' : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="space-y-1.5 pt-1">
                  <label htmlFor="customer-verify" className="block text-xs font-semibold">
                    Código de cliente o últimos 4 dígitos del teléfono
                  </label>
                  <input
                    id="customer-verify"
                    type="text"
                    maxLength={40}
                    autoComplete="off"
                    placeholder="Ej. CLI-0001 o últimos 4 dígitos"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    className="w-full h-12 px-4 text-base sm:text-sm font-mono tracking-wider rounded-2xl border outline-none transition-all focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-[color-mix(in_srgb,var(--brand-primary)_14%,transparent)]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: fieldErrors.verificationCode ? 'var(--brand-danger)' : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                  />
                  {fieldErrors.verificationCode && (
                    <p className="text-xs" style={{ color: 'var(--brand-danger)' }}>
                      {fieldErrors.verificationCode}
                    </p>
                  )}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Consulta tu contrato, recibos con IGV y actas con tu documento registrado.
                </p>
                {fieldErrors.dni && (
                  <p className="text-xs" style={{ color: 'var(--brand-danger)' }}>
                    {fieldErrors.dni}
                  </p>
                )}
              </div>
            )}

            <label className="flex items-center gap-2.5 text-xs cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--brand-primary)] cursor-pointer"
              />
              <span style={{ color: 'var(--text-muted)' }}>
                Mantener sesión iniciada en este dispositivo
              </span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-12 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-60 cursor-pointer mt-2"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
                boxShadow: '0 8px 20px -8px color-mix(in srgb, var(--brand-primary) 55%, transparent)',
              }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verificando...</span>
                </>
              ) : (
                <>
                  <span>Continuar</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
