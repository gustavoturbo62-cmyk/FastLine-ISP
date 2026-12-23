import { MessageCircle } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { buildWhatsAppUrl } from '../lib/types.js';
import { trackEvent } from '../lib/analytics.js';

export function WhatsAppFloat() {
  const { company } = useBranding();
  const url = buildWhatsAppUrl(
    company.phone,
    `Hola ${company.tradeName}, necesito información sobre sus planes de internet.`,
  );

  if (!url) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => trackEvent('click_whatsapp', { location: 'float_button' })}
      aria-label="Contactar por WhatsApp"
      title="Escríbenos por WhatsApp"
      className="fixed bottom-5 right-5 z-30 h-12 px-4 rounded-full inline-flex items-center gap-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-500 transition-all active:scale-95"
      style={{
        boxShadow: '0 8px 24px rgba(5, 150, 105, 0.35)',
        marginBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <MessageCircle className="w-5 h-5" />
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  );
}
