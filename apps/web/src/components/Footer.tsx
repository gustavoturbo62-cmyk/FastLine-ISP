import { ArrowUpRight, BookOpenCheck, Mail, MapPin, Phone } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { getAdminBaseUrl } from '../lib/types.js';
import { BrandLogo } from './Navbar.js';
import type { LegalTab } from './LegalModal.js';
import type { ConsultaTabMode } from './ConsultaModal.js';

interface FooterProps {
  onOpenLegal: (tab: LegalTab) => void;
  onOpenConsulta: (mode: ConsultaTabMode) => void;
}

export function Footer({ onOpenLegal, onOpenConsulta }: FooterProps) {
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 space-y-4">
            <BrandLogo />
            <p className="text-sm leading-relaxed max-w-sm" style={{ color: 'var(--text-muted)' }}>
              Internet de fibra óptica simétrica, soporte técnico local y herramientas digitales de
              autoatención para nuestros clientes.
            </p>
            <div className="space-y-2 text-sm" style={{ color: 'var(--text-muted)' }}>
              {company.phone && (
                <a
                  href={`tel:${company.phone.replace(/\s+/g, '')}`}
                  className="flex items-center gap-2 hover:text-[var(--text-primary)] transition-colors"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">{company.phone}</span>
                </a>
              )}
              {company.supportEmail && (
                <a
                  href={`mailto:${company.supportEmail}`}
                  className="flex items-center gap-2 hover:text-[var(--text-primary)] transition-colors"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  <span className="truncate">{company.supportEmail}</span>
                </a>
              )}
              {company.address && (
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{company.address}</span>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
              Sitio
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="#planes" className="hover:underline" style={{ color: 'var(--text-primary)' }}>
                  Planes
                </a>
              </li>
              <li>
                <a href="#comparador" className="hover:underline" style={{ color: 'var(--text-primary)' }}>
                  Comparador
                </a>
              </li>
              <li>
                <a href="#cobertura" className="hover:underline" style={{ color: 'var(--text-primary)' }}>
                  Cobertura
                </a>
              </li>
              <li>
                <a href="#pagos" className="hover:underline" style={{ color: 'var(--text-primary)' }}>
                  Métodos de pago
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:underline" style={{ color: 'var(--text-primary)' }}>
                  Preguntas
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
              Autoatención
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('contract')}
                  className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Consultar mi contrato
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('receipts')}
                  className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Mis recibos
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('installations')}
                  className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Mis actas de instalación
                </button>
              </li>
              <li>
                <a
                  href={`${adminUrl}/`}
                  className="inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Panel Admin
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider mb-4" style={{ color: 'var(--text-muted)' }}>
              Legal
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="hover:underline cursor-pointer text-left"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Política de privacidad
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="hover:underline cursor-pointer text-left"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Términos y condiciones del servicio
                </button>
              </li>
            </ul>

            <button
              type="button"
              onClick={() => onOpenLegal('claims')}
              className="mt-4 w-full sm:w-auto px-4 py-2.5 rounded-2xl border inline-flex items-center gap-2.5 text-left transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <span
                className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <BookOpenCheck className="w-4 h-4" />
              </span>
              <span>
                <span className="block text-xs font-semibold leading-tight">
                  Libro de Reclamaciones
                </span>
                <span className="block text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Virtual · Registro inmediato
                </span>
              </span>
            </button>
          </div>
        </div>

        <div
          className="mt-12 pt-6 border-t flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <p>
            © {year} {company.legalName || company.tradeName}. Todos los derechos reservados.
          </p>
          <p>Impulsado por {company.tradeName}</p>
        </div>
      </div>
    </footer>
  );
}
