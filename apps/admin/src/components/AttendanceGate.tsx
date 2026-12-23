import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';

interface AttendanceConfig {
  enabled: boolean;
  defaultEntryTime: string;
  toleranceMinutes: number;
  requireLocation: boolean;
  requireSelfie: boolean;
  blockOnLate: boolean;
  timezone: string;
}

interface AttendanceRecord {
  id: string;
  dateKey: string;
  checkInAt: string;
  expectedTime: string;
  toleranceMinutes: number;
  minutesLate: number;
  status: 'ON_TIME' | 'LATE' | 'BLOCKED';
  unlockedAt: string | null;
}

interface StatusPayload {
  required: boolean;
  blocked: boolean;
  checkedIn: boolean;
  expectedTime?: string;
  record: AttendanceRecord | null;
  config: AttendanceConfig | null;
}

export function AttendanceGate({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { showToast } = useToast();

  const shouldCheck = Boolean(
    user && user.accountType !== 'customer' && user.role.slug !== 'superadmin',
  );

  const [checking, setChecking] = useState(shouldCheck);
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Location state
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  // TOTP unlock state
  const [totpCode, setTotpCode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop();
      streamRef.current = null;
    }
    setCamActive(false);
  }, []);

  const loadStatus = useCallback(async () => {
    if (!shouldCheck) {
      setChecking(false);
      return;
    }
    setChecking(true);
    const res = await apiFetch<StatusPayload>('/admin/api/v1/hr/attendance/status');
    if (res.ok) {
      setStatus(res.data);
    } else {
      // Fail open only if endpoint unreachable to avoid locking out unexpectedly
      setStatus({ required: false, blocked: false, checkedIn: false, record: null, config: null });
    }
    setChecking(false);
  }, [shouldCheck]);

  useEffect(() => {
    void loadStatus();
    return () => stopCamera();
  }, [loadStatus, stopCamera]);

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocError('Tu navegador no soporta geolocalización GPS.');
      return;
    }
    setLocLoading(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        });
        setLocLoading(false);
      },
      (err) => {
        setLocLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocError('Permiso de ubicación denegado. Habilítalo en tu navegador para ingresar.');
        } else {
          setLocError('No se pudo obtener tu ubicación GPS. Intenta nuevamente.');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }, []);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Tu dispositivo no permite abrir la cámara desde este navegador.');
      return;
    }
    setCamError(null);
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCamActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCamError('Permiso de cámara denegado o cámara no disponible. Habilítala para tomar tu foto.');
    }
  }, [stopCamera]);

  const capturePhoto = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const maxW = 480;
    const scale = Math.min(1, maxW / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Mirror horizontally for natural selfie preview
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    setPhotoDataUrl(dataUrl);
    stopCamera();
  }, [stopCamera]);

  // Auto-request location when check-in screen opens
  useEffect(() => {
    if (shouldCheck && status?.required && !status.blocked && status.config?.requireLocation && !coords && !locError) {
      requestLocation();
    }
  }, [shouldCheck, status, coords, locError, requestLocation]);

  if (!shouldCheck) return <>{children}</>;

  if (checking) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center gap-3 p-4"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <Loader2 className="w-6 h-6 animate-spin opacity-60" />
        <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
          Verificando asistencia de hoy…
        </span>
      </div>
    );
  }

  if (!status?.required) return <>{children}</>;

  const requireLocation = status.config?.requireLocation ?? true;
  const requireSelfie = status.config?.requireSelfie ?? true;
  const canSubmit = (!requireLocation || Boolean(coords)) && (!requireSelfie || Boolean(photoDataUrl));

  async function handleCheckIn() {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ record: AttendanceRecord; blocked: boolean }>(
        '/admin/api/v1/hr/attendance/check-in',
        {
          method: 'POST',
          body: JSON.stringify({
            lat: coords?.lat ?? null,
            lng: coords?.lng ?? null,
            accuracyMeters: coords?.accuracy ?? null,
            photoDataUrl,
          }),
        },
      );
      if (!res.ok) {
        showToast({ variant: 'error', title: res.error.message });
        return;
      }
      stopCamera();
      if (res.data.blocked) {
        setStatus((prev) =>
          prev ? { ...prev, required: true, blocked: true, checkedIn: true, record: res.data.record } : prev,
        );
        showToast({
          variant: 'error',
          title: 'Ingreso fuera de tolerancia',
          description: 'El sistema se bloqueó. Ingresa el código de Google Authenticator.',
        });
      } else {
        setStatus((prev) =>
          prev ? { ...prev, required: false, blocked: false, checkedIn: true, record: res.data.record } : prev,
        );
        showToast({
          variant: 'success',
          title: res.data.record.status === 'ON_TIME' ? 'Asistencia registrada a tiempo' : 'Asistencia registrada',
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTotpUnlock(e: FormEvent) {
    e.preventDefault();
    if (totpCode.trim().length !== 6 || unlocking) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      const res = await apiFetch<{ unlocked: boolean; record: AttendanceRecord | null }>(
        '/admin/api/v1/hr/attendance/unlock-totp',
        {
          method: 'POST',
          body: JSON.stringify({ code: totpCode.trim() }),
        },
      );
      if (!res.ok) {
        setUnlockError(res.error.message);
        return;
      }
      showToast({ variant: 'success', title: 'Acceso desbloqueado' });
      setStatus((prev) =>
        prev ? { ...prev, required: false, blocked: false, record: res.data.record } : prev,
      );
    } finally {
      setUnlocking(false);
    }
  }

  // BLOCKED VIEW (Google Authenticator required)
  if (status.blocked) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <div
          className="w-full max-w-md rounded-3xl border p-6 sm:p-8 space-y-5"
          style={{
            borderColor: 'color-mix(in srgb, var(--brand-danger) 35%, var(--border-subtle))',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--md3-elevation-3)',
          }}
        >
          <div className="flex flex-col items-center text-center gap-3">
            <div
              className="w-14 h-14 rounded-3xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--md3-danger-container)', color: 'var(--brand-danger)' }}
            >
              <Lock className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Sistema bloqueado por tardanza</h1>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Tu ingreso superó el tiempo de tolerancia permitido
                {status.record ? (
                  <>
                    {' '}
                    (entrada <b>{status.record.expectedTime}</b>, +{status.record.minutesLate} min tarde).
                  </>
                ) : (
                  '.'
                )}
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleTotpUnlock(e)} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
                Código de Google Authenticator (6 dígitos)
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full h-12 rounded-2xl border px-4 text-center text-xl font-bold tracking-[0.4em] tabular-nums outline-none"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>

            {unlockError ? (
              <div
                className="rounded-2xl px-3.5 py-2.5 text-xs flex items-center gap-2"
                style={{ backgroundColor: 'var(--md3-danger-container)', color: 'var(--brand-danger)' }}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{unlockError}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={totpCode.length !== 6 || unlocking}
              className="w-full h-11 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {unlocking ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>Desbloquear acceso</span>
            </button>
          </form>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full h-10 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  // CHECK-IN VIEW (Location + Mandatory Live Selfie)
  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <div
        className="w-full max-w-lg rounded-3xl border p-5 sm:p-7 space-y-5"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Registro obligatorio de asistencia</h1>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Hola, <b>{user?.fullName}</b>. Hora de ingreso: <b>{status.expectedTime ?? '08:00'}</b> (tolerancia{' '}
              <b>{status.config?.toleranceMinutes ?? 15} min</b>).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Cerrar sesión"
            className="w-9 h-9 rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: GPS Location */}
        {requireLocation && (
          <div
            className="rounded-2xl border p-4 space-y-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <MapPin
                  className="w-4 h-4"
                  style={{ color: coords ? 'var(--bui-success)' : 'var(--brand-accent)' }}
                />
                <span>1. Ubicación GPS</span>
              </div>
              {coords ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--bui-success) 15%, transparent)',
                    color: 'var(--bui-success)',
                  }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Capturada
                </span>
              ) : (
                <button
                  type="button"
                  onClick={requestLocation}
                  disabled={locLoading}
                  className="h-7 px-3 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
                >
                  {locLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                  {locLoading ? 'Obteniendo…' : 'Permitir GPS'}
                </button>
              )}
            </div>

            {coords ? (
              <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Lat {coords.lat.toFixed(5)}, Lng {coords.lng.toFixed(5)} · precisión ±{coords.accuracy}m
              </p>
            ) : locError ? (
              <p className="text-[11px]" style={{ color: 'var(--brand-danger)' }}>
                {locError}
              </p>
            ) : (
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Necesitamos confirmar tu ubicación para registrar tu ingreso.
              </p>
            )}
          </div>
        )}

        {/* Step 2: Mandatory Live Selfie */}
        {requireSelfie && (
          <div
            className="rounded-2xl border p-4 space-y-3"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Camera
                  className="w-4 h-4"
                  style={{ color: photoDataUrl ? 'var(--bui-success)' : 'var(--brand-accent)' }}
                />
                <span>2. Foto en vivo (selfie obligatoria)</span>
              </div>
              {photoDataUrl ? (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoDataUrl(null);
                    void startCamera();
                  }}
                  className="h-7 px-3 rounded-full border text-[11px] font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
                >
                  Tomar otra
                </button>
              ) : null}
            </div>

            {photoDataUrl ? (
              <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-subtle)' }}>
                <img src={photoDataUrl} alt="Selfie de asistencia" className="w-full h-56 object-cover" />
              </div>
            ) : camActive ? (
              <div className="space-y-2.5">
                <div className="overflow-hidden rounded-2xl border bg-black" style={{ borderColor: 'var(--border-subtle)' }}>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-56 object-cover"
                    style={{ transform: 'scaleX(-1)' }}
                  />
                </div>
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="w-full h-10 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  <Camera className="w-4 h-4" />
                  Capturar foto
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {camError ? (
                  <p className="text-[11px]" style={{ color: 'var(--brand-danger)' }}>
                    {camError}
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="w-full h-24 rounded-2xl border border-dashed flex flex-col items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer hover:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--brand-accent)' }}
                >
                  <Camera className="w-5 h-5" />
                  <span>Abrir cámara y tomar foto</span>
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleCheckIn()}
          disabled={!canSubmit || submitting}
          className="w-full h-11 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{submitting ? 'Registrando…' : 'Registrar asistencia e ingresar'}</span>
        </button>
      </div>
    </div>
  );
}
