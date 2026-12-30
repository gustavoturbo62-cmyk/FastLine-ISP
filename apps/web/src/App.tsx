import { lazy, Suspense, useState } from 'react';
import { BrandingProvider } from './providers/BrandingProvider.js';
import { Navbar } from './components/Navbar.js';
import { HeroSection } from './components/HeroSection.js';
import { NetworkBentoSection } from './components/NetworkBentoSection.js';
import { PlansSection } from './components/PlansSection.js';
import { SpeedTestSection } from './components/SpeedTestSection.js';
import { CoverageSection } from './components/CoverageSection.js';
import { PaymentMethodsSection } from './components/PaymentMethodsSection.js';
import { SelfServiceSection } from './components/SelfServiceSection.js';
import { TestimonialsSection } from './components/TestimonialsSection.js';
import { FaqSection } from './components/FaqSection.js';
import { Footer } from './components/Footer.js';
import { WhatsAppFloat } from './components/WhatsAppFloat.js';
import type { ConsultaTabMode } from './components/ConsultaModal.js';
import type { LegalTab } from './components/LegalModal.js';
import { Reveal } from './components/Reveal.js';
import { trackEvent } from './lib/analytics.js';

const ConsultaModal = lazy(() =>
  import('./components/ConsultaModal.js').then((m) => ({ default: m.ConsultaModal })),
);
const InstallationRequestModal = lazy(() =>
  import('./components/InstallationRequestModal.js').then((m) => ({
    default: m.InstallationRequestModal,
  })),
);
const LegalModal = lazy(() =>
  import('./components/LegalModal.js').then((m) => ({ default: m.LegalModal })),
);
const FaultReportModal = lazy(() =>
  import('./components/FaultReportModal.js').then((m) => ({ default: m.FaultReportModal })),
);

export default function App() {
  const [consultaOpen, setConsultaOpen] = useState(false);
  const [consultaMode, setConsultaMode] = useState<ConsultaTabMode>('receipts');
  const [installOpen, setInstallOpen] = useState(false);
  const [installPlan, setInstallPlan] = useState('');
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('claims');
  const [faultOpen, setFaultOpen] = useState(false);

  const openConsulta = (mode: ConsultaTabMode = 'receipts') => {
    setConsultaMode(mode);
    setConsultaOpen(true);
  };

  const openInstall = (planName = '') => {
    setInstallPlan(planName);
    setInstallOpen(true);
    trackEvent('request_installation', { plan: planName || 'general' });
  };

  const openLegal = (tab: LegalTab) => {
    setLegalTab(tab);
    setLegalOpen(true);
  };

  return (
    <BrandingProvider>
      <div className="min-h-screen flex flex-col">
        <a
          href="#contenido-principal"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:rounded-full focus:bg-[var(--brand-primary)] focus:text-[var(--brand-primary-foreground)] focus:text-sm focus:font-medium"
        >
          Saltar al contenido principal
        </a>

        <Navbar onOpenConsulta={() => openConsulta('receipts')} />

        <main id="contenido-principal" className="flex-1">
          <HeroSection onOpenConsulta={() => openConsulta('receipts')} />
          <Reveal><NetworkBentoSection /></Reveal>
          <Reveal><PlansSection onRequestPlan={openInstall} /></Reveal>
          <Reveal><SpeedTestSection onRequestPlan={openInstall} /></Reveal>
          <Reveal><CoverageSection onRequestInstall={openInstall} /></Reveal>
          <Reveal><PaymentMethodsSection /></Reveal>
          <Reveal><SelfServiceSection /></Reveal>
          <Reveal><TestimonialsSection /></Reveal>
          <Reveal><FaqSection onOpenFault={() => setFaultOpen(true)} /></Reveal>
        </main>

        <Footer
          onOpenLegal={openLegal}
          onOpenConsulta={openConsulta}
          onRequestInstall={openInstall}
        />
        <WhatsAppFloat />
        <Suspense fallback={null}>
          {consultaOpen && (
            <ConsultaModal
              open={consultaOpen}
              initialMode={consultaMode}
              onClose={() => setConsultaOpen(false)}
            />
          )}
          {installOpen && (
            <InstallationRequestModal
              open={installOpen}
              initialPlanName={installPlan}
              onClose={() => setInstallOpen(false)}
            />
          )}
          {legalOpen && (
            <LegalModal
              open={legalOpen}
              tab={legalTab}
              onClose={() => setLegalOpen(false)}
            />
          )}
          {faultOpen && (
            <FaultReportModal open={faultOpen} onClose={() => setFaultOpen(false)} />
          )}
        </Suspense>
      </div>
    </BrandingProvider>
  );
}
