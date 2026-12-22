import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, ScanLine, X } from 'lucide-react';

export type ScanTargetField =
  | 'equip_serial'
  | 'equip_mac'
  | 'equip_name'
  | 'equip_brand'
  | 'material_name'
  | 'router_serial';

interface TargetOption {
  id: ScanTargetField;
  label: string;
  group: string;
}

const TARGET_OPTIONS: TargetOption[] = [
  { id: 'equip_serial', label: 'Serie (SN)', group: 'Equipo' },
  { id: 'equip_mac', label: 'MAC', group: 'Equipo' },
  { id: 'equip_name', label: 'Nombre de equipo', group: 'Equipo' },
  { id: 'equip_brand', label: 'Marca', group: 'Equipo' },
  { id: 'material_name', label: 'Nombre de material', group: 'Material' },
  { id: 'router_serial', label: 'Serie / MAC principal', group: 'Datos técnicos' },
];

function guessTargetField(code: string, preferred?: ScanTargetField): ScanTargetField {
  const clean = code.trim().toUpperCase();
  if (/^([0-9A-F]{2}[:-]){5}[0-9A-F]{2}$/.test(clean) || /^[0-9A-F]{12}$/.test(clean)) {
    return 'equip_mac';
  }
  if (/^(HWTC|4857|ZTEG|FHTT|SN)[A-Z0-9]{4,}$/.test(clean)) {
    return 'equip_serial';
  }
  return preferred ?? 'equip_serial';
}

interface BarcodeScannerModalProps {
  open: boolean;
  defaultTarget?: ScanTargetField;
  onClose: () => void;
  onAssign: (target: ScanTargetField, value: string) => void;
}

export function BarcodeScannerModal({
  open,
  defaultTarget = 'equip_serial',
  onClose,
  onAssign,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectedCode, setDetectedCode] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<ScanTargetField>(defaultTarget);
  const [detectorSupported, setDetectorSupported] = useState(true);

  useEffect(() => {
    setSelectedTarget(defaultTarget);
  }, [defaultTarget, open]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setCameraError(null);
    setDetectedCode('');

    const hasDetector = typeof (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector !== 'undefined';
    setDetectorSupported(hasDetector);

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Tu navegador no permite acceso a la cámara. Puedes ingresar o pegar el código abajo.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        if (hasDetector) {
          const DetectorCtor = (window as unknown as {
            BarcodeDetector: new (opts?: { formats?: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
            };
          }).BarcodeDetector;
          const detector = new DetectorCtor({
            formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'qr_code', 'upc_a', 'itf', 'data_matrix'],
          });

          const scanLoop = async () => {
            if (cancelled || !videoRef.current) return;
            try {
              if (videoRef.current.readyState >= 2) {
                const results = await detector.detect(videoRef.current);
                const first = results.find((r) => r.rawValue)?.rawValue?.trim();
                if (first) {
                  setDetectedCode(first);
                  setSelectedTarget(guessTargetField(first, defaultTarget));
                  return;
                }
              }
            } catch {
              // ignore transient frame errors
            }
            rafRef.current = requestAnimationFrame(() => void scanLoop());
          };
          rafRef.current = requestAnimationFrame(() => void scanLoop());
        }
      } catch {
        setCameraError('No se pudo abrir la cámara (revisa los permisos). También puedes escribir o pegar el código manualmente.');
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, defaultTarget]);

  if (!open) return null;

  function handleConfirm() {
    const val = detectedCode.trim();
    if (!val) return;
    onAssign(selectedTarget, val);
    onClose();
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Escáner de código de barras"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <ScanLine className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">Escanear código de barras</div>
              <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                Apunta la cámara al código o QR del equipo / material
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar escáner"
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Camera Viewport */}
          <div className="relative rounded-2xl overflow-hidden bg-zinc-950 aspect-[16/10] flex items-center justify-center border border-zinc-800">
            {cameraError ? (
              <div className="p-5 text-center space-y-2 text-zinc-300">
                <Camera className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-xs leading-relaxed">{cameraError}</p>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {/* Scanning frame overlay */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className="w-[72%] h-[42%] rounded-2xl border-2 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)]"
                    style={{
                      borderColor: detectedCode ? '#10B981' : 'var(--brand-accent)',
                    }}
                  />
                </div>
                {!detectorSupported && (
                  <div className="absolute bottom-2 inset-x-3 text-center text-[10.5px] bg-black/70 text-white rounded-full px-3 py-1">
                    Usa Chrome/Edge o ingresa el código detectado abajo.
                  </div>
                )}
              </>
            )}
          </div>

          {/* Detected / Manual Code */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium block">Código detectado / manual</label>
            <input
              type="text"
              value={detectedCode}
              onChange={(e) => {
                const v = e.target.value;
                setDetectedCode(v);
                if (v.length >= 6) setSelectedTarget(guessTargetField(v, defaultTarget));
              }}
              placeholder="Ej. 48575443E1545B7 o 806036A12FE7"
              className="w-full h-10 rounded-full border px-4 text-xs font-mono outline-none"
              style={{
                borderColor: detectedCode ? '#10B981' : 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            />
          </div>

          {/* Target Column Selector */}
          <div className="space-y-2">
            <div className="text-xs font-medium">¿A qué columna deseas agregar este código?</div>
            <div className="grid grid-cols-2 gap-2">
              {TARGET_OPTIONS.map((opt) => {
                const active = selectedTarget === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedTarget(opt.id)}
                    className="px-3 py-2 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                    style={{
                      borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      backgroundColor: active ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                      color: active ? 'var(--brand-accent)' : 'var(--text-primary)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-semibold truncate">{opt.label}</div>
                      <div className="text-[10px] opacity-70">{opt.group}</div>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!detectedCode.trim()}
              onClick={handleConfirm}
              className="h-9 px-5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              Asignar a campo
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
