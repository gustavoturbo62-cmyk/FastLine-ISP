import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, Loader2, Printer } from 'lucide-react';
import type { PublicInstallationView } from '@fastline/shared';
import { InstallationDocumentView } from '../components/InstallationDocumentView.js';
import { printElementById } from '../lib/printDocument.js';

export function PublicInstallationPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicInstallationView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setError('Enlace inválido.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetch(`/admin/api/v1/public/installations/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = (await res.json()) as {
          ok: boolean;
          data?: PublicInstallationView;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.ok || !json.data) {
          setError(json.error?.message || 'No se pudo cargar el acta de instalación.');
        } else {
          setData(json.data);
          document.title = `Acta ${json.data.record.code ?? ''} · ${json.data.branding.tradeName}`;
        }
      })
      .catch(() => {
        if (!cancelled) setError('Error de conexión al cargar el acta.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-100 flex items-center justify-center p-4">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-zinc-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-zinc-200 p-8 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h1 className="text-lg font-semibold text-zinc-900">Acta no disponible</h1>
          <p className="text-sm text-zinc-500">{error ?? 'El enlace no es válido.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100 py-6 px-3 sm:py-10 sm:px-6 print:bg-white print:p-0">
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="flex items-center justify-end print:hidden">
          <button
            type="button"
            onClick={() =>
              printElementById(
                'public-installation-doc',
                `Acta ${data.record.code ?? ''} - ${data.branding.tradeName}`,
              )
            }
            className="h-10 px-4 rounded-full bg-zinc-900 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-zinc-800 transition-colors shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir / Guardar PDF</span>
          </button>
        </div>

        <div id="public-installation-doc">
          <InstallationDocumentView record={data.record} branding={data.branding} />
        </div>
      </div>
    </div>
  );
}
