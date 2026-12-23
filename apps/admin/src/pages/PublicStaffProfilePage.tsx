import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2, UserX } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import {
  StaffProfileDocumentView,
  type StaffPublicPayload,
} from '../components/StaffProfileDocumentView.js';

export function PublicStaffProfilePage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<StaffPublicPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Enlace inválido.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void apiFetch<StaffPublicPayload>(`/admin/api/v1/public/staff/${encodeURIComponent(token)}`).then(
      (res) => {
        if (cancelled) return;
        setLoading(false);
        if (res.ok) setData(res.data);
        else setError(res.error.message || 'Ficha no encontrada.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div
      className="min-h-screen py-8 px-4 sm:px-6"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <div className="max-w-4xl mx-auto">
        {loading ? (
          <div className="py-24 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin opacity-60" />
          </div>
        ) : error || !data ? (
          <div
            className="rounded-3xl border p-10 text-center space-y-2"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <UserX className="w-10 h-10 mx-auto opacity-40" />
            <h1 className="text-base font-bold">Ficha de personal no disponible</h1>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {error || 'Verifica que el código QR o enlace sea correcto.'}
            </p>
          </div>
        ) : (
          <StaffProfileDocumentView data={data} />
        )}
      </div>
    </div>
  );
}
