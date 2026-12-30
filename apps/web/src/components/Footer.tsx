import {
  ArrowUpRight,
  BookOpenCheck,
  Clock,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { buildWhatsAppUrl, getAdminBaseUrl } from '../lib/types.js';
import { BrandLogo } from './Navbar.js';
import type { LegalTab } from './LegalModal.js';
import type { ConsultaTabMode } from './ConsultaModal.js';

interface FooterProps {
  onOpenLegal: (tab: LegalTab) => void;
  onOpenConsulta: (mode: ConsultaTabMode) => void;
  onRequestInstall?: (planName?: string) => void;
}

export function Footer({ onOpenLegal, onOpenConsulta }: FooterProps) {
  const { company } = useBranding();
  const adminUrl = getAdminBaseUrl();
  const year = new Date().getFullYear();
  const waUrl = buildWhatsAppUrl(
    company.phone,
    `Hola ${company.tradeName}, deseo realizar una consulta.`,
  );

  return (
    <footer className="isp-band text-white overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14">
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-x-6 gap-y-8 lg:gap-10">
          {/* Enlaces útiles */}
          <div className="col-span-1 lg:col-span-3">
            <h3
              className="font-display font-bold text-xs sm:text-sm uppercase tracking-wider mb-3.5"
              style={{ color: 'var(--isp-glow)' }}
            >
              Enlaces útiles
            </h3>
            <ul className="space-y-2 text-[13px] sm:text-sm text-white/85">
              <li>
                <a href="#inicio" className="hover:text-white transition-colors">
                  Inicio
                </a>
              </li>
              <li>
                <a href="#planes" className="hover:text-white transition-colors">
                  Planes
                </a>
              </li>
              <li>
                <a href="#beneficios" className="hover:text-white transition-colors">
                  Beneficios
                </a>
              </li>
              <li>
                <a href="#cobertura" className="hover:text-white transition-colors">
                  Cobertura
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:text-white transition-colors">
                  Soporte / FAQ
                </a>
              </li>
            </ul>
          </div>

          {/* Atención */}
          <div className="col-span-1 lg:col-span-3">
            <h3
              className="font-display font-bold text-xs sm:text-sm uppercase tracking-wider mb-3.5"
              style={{ color: 'var(--isp-glow)' }}
            >
              Atención
            </h3>
            <ul className="space-y-2 text-[13px] sm:text-sm text-white/85">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('contract')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Consultar mi contrato
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('receipts')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Mis recibos
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenConsulta('installations')}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Actas de instalación
                </button>
              </li>
              <li>
                <a
                  href={`${adminUrl}/`}
                  className="inline-flex items-center gap-1 hover:text-white transition-colors"
                >
                  Panel Admin
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                </a>
              </li>
              <li className="flex items-start gap-1.5 pt-1 text-xs text-white/75">
                <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--isp-glow)' }} />
                <span>Lun–Sáb: 8am – 8pm</span>
              </li>
            </ul>
          </div>

          {/* Canales directos + legales */}
          <div className="col-span-2 lg:col-span-3 border-t border-white/15 pt-6 lg:border-0 lg:pt-0">
            <div className="flex flex-col sm:flex-row lg:flex-col sm:items-center lg:items-start justify-between gap-4">
              <div>
                <h3
                  className="font-display font-bold text-xs sm:text-sm uppercase tracking-wider mb-3"
                  style={{ color: 'var(--isp-glow)' }}
                >
                  Canales directos
                </h3>
                <div className="flex flex-wrap gap-2.5">
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 rounded-full isp-highlight-badge inline-flex items-center justify-center hover:scale-105 transition-transform"
                      aria-label="WhatsApp"
                    >
                      <MessageCircle className="w-5 h-5" />
                    </a>
                  )}
                  {company.phone && (
                    <a
                      href={`tel:${company.phone.replace(/\s+/g, '')}`}
                      className="w-10 h-10 rounded-full bg-white/15 border border-white/25 text-white inline-flex items-center justify-center hover:bg-white/25 transition-colors"
                      aria-label="Llamar"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                  {company.supportEmail && (
                    <a
                      href={`mailto:${company.supportEmail}`}
                      className="w-10 h-10 rounded-full bg-white/15 border border-white/25 text-white inline-flex items-center justify-center hover:bg-white/25 transition-colors"
                      aria-label="Correo electrónico"
                    >
                      <Mail className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap lg:flex-col gap-x-4 gap-y-1.5 text-xs text-white/75">
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Política de privacidad
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Términos y condiciones
                </button>
              </div>
            </div>
          </div>

          {/* Libro de Reclamaciones */}
          <div className="col-span-2 lg:col-span-3 flex flex-col justify-between gap-3.5">
            <button
              type="button"
              onClick={() => onOpenLegal('claims')}
              className="w-full px-4 py-3.5 rounded-2xl border border-white/25 bg-white/10 hover:bg-white/15 backdrop-blur-md inline-flex items-center gap-3 text-left transition-all cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl isp-highlight-badge inline-flex items-center justify-center shrink-0">
                <BookOpenCheck className="w-5 h-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-extrabold uppercase tracking-wide text-white leading-tight">
                  Libro de Reclamaciones
                </span>
                <span
                  className="block text-[11px] mt-0.5 truncate"
                  style={{ color: 'var(--isp-soft-text)' }}
                >
                  Virtual · Registro inmediato
                </span>
              </span>
            </button>

            <div className="inline-flex items-center justify-center lg:justify-start gap-2 text-xs text-white/80">
              <ShieldCheck className="w-4 h-4" style={{ color: 'var(--isp-glow)' }} />
              Conexión segura SSL cifrada
            </div>
          </div>
        </div>

        {/* Pill Info Bar */}
        <div className="mt-8 sm:mt-10 pt-6 border-t border-white/15 flex flex-wrap items-center justify-center sm:justify-start gap-2.5 sm:gap-3">
          <div className="shrink-0">
            <BrandLogo className="h-6" forceLight />
          </div>

          {company.website && (
            <div className="px-3.5 py-2 rounded-full border border-white/25 bg-white/10 backdrop-blur-md inline-flex items-center gap-2 text-xs font-semibold text-white">
              <Globe className="w-3.5 h-3.5" style={{ color: 'var(--isp-glow)' }} />
              <span className="truncate max-w-[160px]">{company.website.replace(/^https?:\/\//, '')}</span>
            </div>
          )}

          {company.phone && (
            <a
              href={`tel:${company.phone.replace(/\s+/g, '')}`}
              className="px-3.5 py-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 backdrop-blur-md inline-flex items-center gap-2 text-xs font-semibold text-white tabular-nums transition-colors"
            >
              <Phone className="w-3.5 h-3.5" style={{ color: 'var(--isp-glow)' }} />
              {company.phone}
            </a>
          )}

          {company.address && (
            <div className="px-3.5 py-2 rounded-full border border-white/25 bg-white/10 backdrop-blur-md inline-flex items-center gap-2 text-xs font-semibold text-white">
              <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--isp-glow)' }} />
              <span className="truncate max-w-[220px]">{company.address}</span>
            </div>
          )}
        </div>

        <div className="mt-6 pt-5 border-t border-white/12 flex flex-col sm:flex-row items-center sm:items-center justify-between gap-2 text-center sm:text-left text-xs text-white/75">
          <p>
            © {year} <strong className="text-white">{company.legalName || company.tradeName}</strong>. Todos los derechos reservados.
          </p>
          <span className="font-mono-label text-[11px] uppercase tracking-wider">
            {company.tradeName} · Fibra Óptica
          </span>
        </div>
      </div>
    </footer>
  );
}
