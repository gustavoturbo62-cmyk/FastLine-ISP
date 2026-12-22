import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import {
  ReceiptDocumentView,
  type ReceiptBranding,
  type ReceiptRecord,
} from '../components/ReceiptDocumentView.js';

export function PublicReceiptPage() {
  const { token } = useParams<{ token: string }>();
  const [receipt, setReceipt] = useState<ReceiptRecord | null>(null);
  const [branding, setBranding] = useState<ReceiptBranding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setError('Enlace de recibo inválido.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void apiFetch<{ receipt: ReceiptRecord; branding: ReceiptBranding }>(
      `/admin/api/v1/public/receipts/${encodeURIComponent(token)}`,
    ).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setReceipt(res.data.receipt);
        setBranding(res.data.branding);
      } else {
        setError(res.error.message || 'No se encontró este recibo.');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-100 text-zinc-800">
        <Loader2 className="w-6 h-6 animate-spin opacity-60" />
      </div>
    );
  }

  if (error || !receipt || !branding) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-100 text-zinc-800">
        <div className="max-w-sm w-full rounded-3xl border border-zinc-200 bg-white p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-base font-semibold">Recibo no disponible</h1>
          <p className="text-xs text-zinc-500">{error || 'El enlace ha expirado o no existe.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100 py-6 px-4 sm:py-10 print:bg-white print:p-0">
      <div className="max-w-3xl mx-auto">
        <ReceiptDocumentView receipt={receipt} branding={branding} showPrintButton />
      </div>
    </div>
  );
}
