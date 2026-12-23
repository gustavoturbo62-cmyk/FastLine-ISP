import {
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { getAdminBaseUrl } from '../lib/types.js';
import { BrandLogo } from './Navbar.js';
import type { LegalTab } from './LegalModal.js';
import type { ConsultaTabMode } from './ConsultaModal.js';

interface FooterProps {
  onOpenLegal: (tab: LegalTab) => void;
  onOpenConsulta: (mode: ConsultaTabMode) => void;
  onRequestInstall?: (planName?: string) => void;
}

export function Footer({ onOpenLegal, onOpenConsulta, onRequestInstall }: FooterProps) {
  const { company } = useBranding();
  const adminUrl = getAdminBaseUrl();
  const year = new Date().getFullYear();

  return (
    <footer
      className="border-t"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      {/* Corporate CTA Band */}
      <div
        className="border-b"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundImage:
            'radial-gradient(60% 100% at 85% 50%, color-mix(in srgb, var(--brand-accent) 10%, transparent) 0%, transparent 70%)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-10 md:py-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <p
              className="font-mono-label text-[11px] uppercase tracking-wider mb-2"
              style={{ color: 'var(--brand-accent)' }}
            >
              Conectividad empresarial y residencial
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-tight">
              ¿Listo para mejorar la conexión de tu hogar u oficina?
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {onRequestInstall && (
              <button
                type="button"
                onClick={() => onRequestInstall('')}
                className="min-h-[44px] px-6 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all cursor-pointer"
              >
                Solicitar instalación
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenConsulta('receipts')}
              className="min-h-[44px] px-6 rounded-full border inline-flex items-center justify-center gap-2 text-sm font-medium hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              Consultar por DNI
            </button>
          </div>
        </div>
      </div>

      {/* Main Enterprise Directory */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Brand & Contact */}
          <div className="lg:col-span-4 space-y-5">
            <BrandLogo />
            <p className="text-sm leading-relaxed max-w-sm" style={{ color: 'var(--text-muted)' }}>
              Proveedor de telecomunicaciones y fibra óptica FTTH enfocado en estabilidad, soporte
              técnico local y atención transparente para hogares y empresas.
            </p>
            <div className="space-y-2.5 text-sm" style={{ color: 'var(--text-muted)' }}>
              {company.phone && (
                <a
                  href={`tel:${company.phone.replace(/\s+/g, '')}`}
                  className="flex items-center gap-2.5 hover:text-[var(--text-primary)] transition-colors"
                >
                  <Phone className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                  <span className="tabular-nums font-medium">{company.phone}</span>
                </a>
              )}
              {company.supportEmail && (
                <a
                  href={`mailto:${company.supportEmail}`}
                  className="flex items-center gap-2.5 hover:text-[var(--text-primary)] transition-colors"
                >
                  <Mail className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                  <span className="truncate">{company.supportEmail}</span>
                </a>
              )}
              {company.address && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--brand-accent)' }} />
                  <span>{company.address}</span>
                </div>
              )}
            </div>
          </div>

          {/* Column: Servicios */}
          <div className="lg:col-span-2">
            <h3 className="text-[11px] font-mono-label uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
              Servicios
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="#planes" className="hover:text-[var(--brand-accent)] transition-colors">
                  Planes de fibra
                </a>
              </li>
              <li>
                <a href="#comparador" className="hover:text-[var(--brand-accent)] transition-colors">
                  Comparador
                </a>
              </li>
              <li>
                <a href="#cobertura" className="hover:text-[var(--brand-accent)] transition-colors">
                  Cobertura FTTH
                </a>
              </li>
              <li>
                <a href="#pagos" className="hover:text-[var(--brand-accent)] transition-colors">
                  Métodos de pago
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:text-[var(--brand-accent)] transition-colors">
                  Preguntas frecuentes
                </a>
              </li>
            </ul>
          </div>

          {/* Column: Atención al cliente */}
          <div className="lg:col-span-3">
            <h3 className="text-[11px] font-mono-label uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
              Atención al cliente
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('contract')}
                  className="hover:text-[var(--brand-accent)] transition-colors cursor-pointer"
                >
                  Consultar mi contrato
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('receipts')}
                  className="hover:text-[var(--brand-accent)] transition-colors cursor-pointer"
                >
                  Mis recibos
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('installations')}
                  className="hover:text-[var(--brand-accent)] transition-colors cursor-pointer"
                >
                  Mis actas de instalación
                </button>
              </li>
              <li>
                <a
                  href={`${adminUrl}/`}
                  className="inline-flex items-center gap-1 hover:text-[var(--brand-accent)] transition-colors"
                >
                  Panel Admin
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
                </a>
              </li>
            </ul>
          </div>

          {/* Column: Marco Legal */}
          <div className="lg:col-span-3">
            <h3 className="text-[11px] font-mono-label uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
              Marco legal
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="hover:text-[var(--brand-accent)] transition-colors cursor-pointer text-left"
                >
                  Política de privacidad
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="hover:text-[var(--brand-accent)] transition-colors cursor-pointer text-left"
                >
                  Términos y condiciones del servicio
                </button>
              </li>
            </ul>

            <button
              type="button"
              onClick={() => onOpenLegal('claims')}
              className="mt-5 w-full px-4 py-3 rounded-2xl border inline-flex items-center gap-3 text-left transition-all hover:border-[var(--brand-accent)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <span
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <BookOpenCheck className="w-4 h-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-tight">
                  Libro de Reclamaciones
                </span>
                <span className="block text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                  Virtual · Registro inmediato
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Legal & Trust Strip */}
      <div
        className="border-t"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 60%, var(--bg-surface))',
        }}
      >
        <div
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <p>
            © {year} <strong style={{ color: 'var(--text-primary)' }}>{company.legalName || company.tradeName}</strong>. Todos los derechos reservados.
          </p>
          <div className="flex items-center gap-4 flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Conexión segura SSL
            </span>
            <span className="font-mono-label text-[11px] opacity-75">
              {company.tradeName}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
