import { useEffect, useState } from 'react';
import { FileSignature, Receipt } from 'lucide-react';
import type { ServiceItem } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import { ContractBuilderSection } from './ContractBuilderSection.js';
import { ReceiptBuilderSection } from './ReceiptBuilderSection.js';

type BuilderTab = 'contract' | 'receipt';

export function BuildersSettingsSection() {
  const [subTab, setSubTab] = useState<BuilderTab>('contract');
  const [services, setServices] = useState<ServiceItem[]>([]);

  useEffect(() => {
    void apiFetch<ServiceItem[]>('/admin/api/v1/services').then((res) => {
      if (res.ok && Array.isArray(res.data)) {
        setServices(res.data);
      }
    });
  }, []);

  return (
    <div className="space-y-5">
      <div
        className="inline-flex items-center gap-1 p-1 rounded-full border"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
        role="tablist"
        aria-label="Constructores de documentos"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'contract'}
          onClick={() => setSubTab('contract')}
          className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-all"
          style={{
            backgroundColor: subTab === 'contract' ? 'var(--md3-accent-container)' : 'transparent',
            color: subTab === 'contract' ? 'var(--brand-accent)' : 'var(--text-muted)',
          }}
        >
          <FileSignature className="w-3.5 h-3.5" />
          <span>Constructor de contrato</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'receipt'}
          onClick={() => setSubTab('receipt')}
          className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-all"
          style={{
            backgroundColor: subTab === 'receipt' ? 'var(--md3-accent-container)' : 'transparent',
            color: subTab === 'receipt' ? 'var(--brand-accent)' : 'var(--text-muted)',
          }}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>Constructor de recibos</span>
        </button>
      </div>

      {subTab === 'contract' ? (
        <ContractBuilderSection services={services} />
      ) : (
        <ReceiptBuilderSection services={services} />
      )}
    </div>
  );
}
