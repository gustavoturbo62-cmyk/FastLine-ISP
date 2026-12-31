import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, Check, Copy, Landmark, Loader2, Phone, Search, Wallet } from 'lucide-react';
import type { BankAccountItem } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';

interface SuspensionData {
  tenant: {
    slug: string;
    name: string;
    logoLightUrl: string | null;
    logoDarkUrl: string | null;
    phone: string | null;
    supportEmail: string | null;
    accentColor: string;
  };
  policy: {
    pageTitleHtml: string;
    pageMessageHtml: string;
    redirectUrl: string | null;
  };
  bankAccounts: BankAccountItem[];
  pendingDebt: {
    count: number;
    totalCents: number;
    currency: string;
    customerName: string;
  } | null;
}

export function PublicSuspensionPage() {
  const { tenantSlug = 'default' } = useParams();
  const [data, setData] = useState<SuspensionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dni, setDni] = useState('');
  const [searching, setSearching] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function load(docNumber?: string) {
    const q = docNumber ? `?dni=${encodeURIComponent(docNumber.trim())}` : '';
    const res = await apiFetch<SuspensionData>(
      `/admin/api/v1/public/suspension/${encodeURIComponent(tenantSlug)}${q}`,
    );
    if (res.ok) setData(res.data);
    setLoading(false);
    setSearching(false);
  }

  useEffect(() => {
    void load();
  }, [tenantSlug]);

  function handleCopy(id: string, value: string) {
    void navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-center">
        <div className="max-w-md space-y-2">
          <h1 className="text-xl font-bold text-slate-900">Portal no disponible</h1>
          <p className="text-sm text-slate-500">Verifica el enlace con tu proveedor de Internet.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 py-10 px-4 text-slate-900">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header / Branding */}
        <div className="text-center space-y-3">
          {data.tenant.logoLightUrl ? (
            <img
              src={data.tenant.logoLightUrl}
              alt={data.tenant.name}
              className="h-12 mx-auto object-contain"
            />
          ) : (
            <div className="text-2xl font-extrabold tracking-tight">{data.tenant.name}</div>
          )}
        </div>

        {/* Main Notice Card */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1
            className="text-2xl sm:text-3xl font-bold text-slate-900"
            dangerouslySetInnerHTML={{ __html: data.policy.pageTitleHtml }}
          />
          <p
            className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed"
            dangerouslySetInnerHTML={{ __html: data.policy.pageMessageHtml }}
          />

          {/* Consulta rápida de deuda */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearching(true);
              void load(dni);
            }}
            className="max-w-md mx-auto flex gap-2 pt-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                placeholder="Consulta tu deuda con DNI / RUC..."
                className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={searching || dni.trim().length < 6}
              className="h-11 px-5 rounded-xl text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: data.tenant.accentColor }}
            >
              {searching ? '...' : 'Consultar'}
            </button>
          </form>

          {data.pendingDebt && (
            <div className="max-w-md mx-auto mt-3 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-left">
              <div className="text-xs font-semibold text-amber-800">{data.pendingDebt.customerName}</div>
              <div className="text-lg font-bold text-amber-900 mt-0.5">
                {data.pendingDebt.currency} {(data.pendingDebt.totalCents / 100).toFixed(2)} pendiente
              </div>
              <div className="text-xs text-amber-700">
                {data.pendingDebt.count} recibo(s) por pagar.{' '}
                <a href="/admin/consulta/recibos" className="underline font-semibold">
                  Ver y enviar comprobante
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Bank Accounts & Wallets */}
        {data.bankAccounts.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wide text-center">
              Canales oficiales de pago
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {data.bankAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: acc.isWallet ? '#f3e8ff' : '#eff6ff',
                          color: acc.isWallet ? '#7c3aed' : data.tenant.accentColor,
                        }}
                      >
                        {acc.isWallet ? <Wallet className="w-5 h-5" /> : <Landmark className="w-5 h-5" />}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900">{acc.bankName}</div>
                        <div className="text-[11px] text-slate-500">
                          {acc.accountType} · {acc.currency}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl">
                      <div>
                        <div className="text-[10px] text-slate-500">
                          {acc.isWallet ? 'Número / Celular' : 'N° Cuenta'}
                        </div>
                        <div className="font-mono font-bold text-slate-900">{acc.accountNumber}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(`${acc.id}-num`, acc.accountNumber)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 cursor-pointer"
                      >
                        {copiedId === `${acc.id}-num` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </button>
                    </div>
                    {acc.cci && (
                      <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl">
                        <div>
                          <div className="text-[10px] text-slate-500">CCI</div>
                          <div className="font-mono font-semibold text-slate-800">{acc.cci}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(`${acc.id}-cci`, acc.cci!)}
                          className="p-1.5 rounded-lg hover:bg-slate-200 cursor-pointer"
                        >
                          {copiedId === `${acc.id}-cci` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-500" />
                          )}
                        </button>
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 pt-0.5">
                      Titular: <strong className="text-slate-800">{acc.holderName}</strong>
                    </div>
                  </div>

                  {acc.qrImageUrl && (
                    <img
                      src={acc.qrImageUrl}
                      alt={`QR ${acc.bankName}`}
                      className="w-32 h-32 mx-auto rounded-xl border border-slate-100 object-contain"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer Support */}
        <div className="text-center text-xs text-slate-500 space-y-2 pt-2">
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href="/admin/consulta/recibos" className="font-semibold underline text-slate-700">
              Subir comprobante de pago
            </a>
            {data.tenant.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3.5 h-3.5" /> {data.tenant.phone}
              </span>
            )}
          </div>
          {data.tenant.supportEmail && <div>Soporte: {data.tenant.supportEmail}</div>}
        </div>
      </div>
    </div>
  );
}
