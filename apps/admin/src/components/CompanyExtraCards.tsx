import { useEffect, useState } from 'react';
import {
  Landmark,
  Plus,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import type { InputStyle } from '@fastline/shared';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from './GlobalInputField.js';

export interface TenantBankAccount {
  id: string;
  bankName: string;
  accountType: string;
  currency: string;
  accountNumber: string;
  cci: string;
  holderName: string;
}

export interface TenantSocialLinks {
  facebook: string;
  instagram: string;
  tiktok: string;
  youtube: string;
  whatsapp: string;
  x: string;
  linkedin: string;
}

const EMPTY_SOCIALS: TenantSocialLinks = {
  facebook: '',
  instagram: '',
  tiktok: '',
  youtube: '',
  whatsapp: '',
  x: '',
  linkedin: '',
};

const BANK_ACCOUNT_TYPES = [
  'Cuenta Corriente',
  'Cuenta de Ahorros',
  'Cuenta Recaudadora',
  'Billetera Digital (Yape / Plin)',
] as const;

const BANK_CURRENCIES = ['PEN (S/)', 'USD ($)', 'COP ($)', 'MXN ($)', 'EUR (€)'] as const;

function getStorageKey(kind: 'banks' | 'socials', tenantId?: string | null) {
  return `fastline.company.${kind}.${tenantId || 'default'}`;
}

export function CompanyExtraCards({
  tenantId,
  tenantName,
  inputStyle,
}: {
  tenantId?: string | null;
  tenantName?: string | null;
  inputStyle?: InputStyle;
}) {
  const { showToast } = useToast();

  const [accounts, setAccounts] = useState<TenantBankAccount[]>([]);
  const [socials, setSocials] = useState<TenantSocialLinks>(EMPTY_SOCIALS);

  useEffect(() => {
    try {
      const rawBanks = localStorage.getItem(getStorageKey('banks', tenantId));
      setAccounts(rawBanks ? (JSON.parse(rawBanks) as TenantBankAccount[]) : []);
    } catch {
      setAccounts([]);
    }

    try {
      const rawSocials = localStorage.getItem(getStorageKey('socials', tenantId));
      setSocials(
        rawSocials
          ? { ...EMPTY_SOCIALS, ...(JSON.parse(rawSocials) as Partial<TenantSocialLinks>) }
          : EMPTY_SOCIALS,
      );
    } catch {
      setSocials(EMPTY_SOCIALS);
    }
  }, [tenantId]);

  function addAccount() {
    setAccounts((prev) => [
      ...prev,
      {
        id: `bank-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bankName: '',
        accountType: 'Cuenta Corriente',
        currency: 'PEN (S/)',
        accountNumber: '',
        cci: '',
        holderName: '',
      },
    ]);
  }

  function updateAccount(id: string, patch: Partial<TenantBankAccount>) {
    setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  }

  function removeAccount(id: string) {
    setAccounts((prev) => prev.filter((a) => a.id !== id));
  }

  function saveBanks() {
    try {
      localStorage.setItem(getStorageKey('banks', tenantId), JSON.stringify(accounts));
      showToast({
        variant: 'success',
        title: 'Cuentas bancarias guardadas',
        description: tenantName ? `Actualizadas para ${tenantName}.` : undefined,
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'No se pudo guardar las cuentas bancarias',
      });
    }
  }

  function saveSocials() {
    try {
      localStorage.setItem(getStorageKey('socials', tenantId), JSON.stringify(socials));
      showToast({
        variant: 'success',
        title: 'Redes sociales guardadas',
        description: tenantName ? `Actualizadas para ${tenantName}.` : undefined,
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'No se pudo guardar las redes sociales',
      });
    }
  }

  const socialFields: Array<{
    key: keyof TenantSocialLinks;
    label: string;
    placeholder: string;
  }> = [
    { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/tuempresa' },
    { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/tuempresa' },
    { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@tuempresa' },
    { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@tuempresa' },
    { key: 'whatsapp', label: 'WhatsApp', placeholder: 'https://wa.me/51999999999' },
    { key: 'x', label: 'X / Twitter', placeholder: 'https://x.com/tuempresa' },
    { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/tuempresa' },
  ];

  return (
    <div className="space-y-5">
      {/* Cuentas Bancarias Card */}
      <section
        className="rounded-xl border p-5 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Landmark className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Cuentas Bancarias</h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Cuentas para pagos, recibos y transferencias{tenantName ? ` de ${tenantName}` : ''}.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={addAccount}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-medium cursor-pointer hover:border-[var(--border-strong)] transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar cuenta</span>
            </button>
            <button
              type="button"
              onClick={saveBanks}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar</span>
            </button>
          </div>
        </div>

        {accounts.length === 0 ? (
          <div
            className="rounded-xl border border-dashed py-8 px-4 text-center text-xs"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            Aún no hay cuentas bancarias registradas. Haz clic en <strong>Agregar cuenta</strong> para añadir una.
          </div>
        ) : (
          <div className="space-y-3">
            {accounts.map((acc, idx) => (
              <div
                key={acc.id}
                className="rounded-xl border p-4 space-y-3"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Cuenta #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAccount(acc.id)}
                    className="h-7 px-2.5 rounded-lg border inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:border-red-500/50 transition-colors"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--brand-danger)',
                    }}
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Quitar</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  <GlobalInputField
                    label="Banco / Entidad"
                    placeholder="Ej. BCP, Interbank, BBVA, Yape..."
                    value={acc.bankName}
                    onChange={(val) => updateAccount(acc.id, { bankName: val })}
                    styleOverride={inputStyle}
                  />

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium">Tipo de cuenta</label>
                    <select
                      value={acc.accountType}
                      onChange={(e) => updateAccount(acc.id, { accountType: e.target.value })}
                      className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {BANK_ACCOUNT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium">Moneda</label>
                    <select
                      value={acc.currency}
                      onChange={(e) => updateAccount(acc.id, { currency: e.target.value })}
                      className="ui-select w-full h-10 px-3 text-sm rounded-lg border outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {BANK_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <GlobalInputField
                    label="Número de cuenta / Teléfono"
                    placeholder="Ej. 191-12345678-0-99"
                    value={acc.accountNumber}
                    onChange={(val) => updateAccount(acc.id, { accountNumber: val })}
                    styleOverride={inputStyle}
                  />
                  <GlobalInputField
                    label="CCI / Código interbancario"
                    placeholder="Opcional"
                    value={acc.cci}
                    onChange={(val) => updateAccount(acc.id, { cci: val })}
                    styleOverride={inputStyle}
                  />
                  <GlobalInputField
                    label="Titular de la cuenta"
                    placeholder="Razón social o nombre"
                    value={acc.holderName}
                    onChange={(val) => updateAccount(acc.id, { holderName: val })}
                    styleOverride={inputStyle}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Redes Sociales Card */}
      <section
        className="rounded-xl border p-5 space-y-4"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Share2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Redes Sociales</h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Enlaces oficiales para el sitio web, recibos y atención al cliente.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={saveSocials}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-medium cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {socialFields.map((f) => (
            <GlobalInputField
              key={f.key}
              label={f.label}
              type="url"
              placeholder={f.placeholder}
              value={socials[f.key]}
              onChange={(val) => setSocials((p) => ({ ...p, [f.key]: val }))}
              styleOverride={inputStyle}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
