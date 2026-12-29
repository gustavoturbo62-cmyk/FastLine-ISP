import { useMemo, useState } from 'react';
import { Check, Copy, RefreshCw, Shield, Terminal } from 'lucide-react';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { GlobalContentModal } from '../GlobalContentModal.js';
import { GlobalInputField } from '../GlobalInputField.js';

type ScriptMode = 'v7_wireguard' | 'v6_sstp' | 'direct_api';

function randomSecret(len = 14): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function MikroTikScriptModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { showToast } = useToast();

  const [mode, setMode] = useState<ScriptMode>('v7_wireguard');
  const [apiUser, setApiUser] = useState('fastline_api');
  const [apiPass, setApiPass] = useState(() => randomSecret(14));
  const [apiPort, setApiPort] = useState('8728');
  const [vpsHost, setVpsHost] = useState('vpn.tu-dominio.com');
  const [vpnPort, setVpnPort] = useState('51820');
  const [allowedApiIp, setAllowedApiIp] = useState('10.254.0.1');
  const [tunnelIp, setTunnelIp] = useState('10.254.0.10/24');
  const [wgServerPubKey, setWgServerPubKey] = useState('PEGAR_PUBLIC_KEY_DEL_VPS');
  const [sstpUser, setSstpUser] = useState('mk_nodo_01');
  const [sstpPass, setSstpPass] = useState(() => randomSecret(12));
  const [copied, setCopied] = useState(false);

  const script = useMemo(() => {
    const cleanUser = apiUser.trim() || 'fastline_api';
    const cleanPass = apiPass.trim() || 'CambiarClave123';
    const cleanApiIp = allowedApiIp.trim() || '10.254.0.1';
    const cleanPort = apiPort.trim() || '8728';
    const cleanVps = vpsHost.trim() || 'vpn.tu-dominio.com';

    const lines: string[] = [
      '# ==================================================',
      '# FASTLINE - Script de vinculacion MikroTik',
      `# Modo: ${
        mode === 'v7_wireguard'
          ? 'RouterOS v7 (WireGuard - Recomendado)'
          : mode === 'v6_sstp'
          ? 'RouterOS v6 (SSTP fallback)'
          : 'API Directa (sin VPN)'
      }`,
      '# ==================================================',
      '',
      '# 1. Crear grupo y usuario API con permisos minimos',
      '/user group add name=fastline-api-group policy=read,write,api,policy,!ssh,!telnet,!ftp,!winbox,!web,!reboot,!sensitive',
      `/user add name=${cleanUser} password="${cleanPass}" group=fastline-api-group comment="API FASTLINE"`,
      '',
      '# 2. Habilitar servicio API restringido solo al VPS/VPN',
      `/ip service set api disabled=no port=${cleanPort} address=${cleanApiIp}/32`,
    ];

    if (mode === 'v7_wireguard') {
      lines.push(
        '',
        '# 3. Tunel WireGuard (RouterOS v7)',
        '/interface wireguard add name=wg-fastline listen-port=13231 comment="Tunel VPN FASTLINE"',
        `/ip address add address=${tunnelIp.trim() || '10.254.0.10/24'} interface=wg-fastline`,
        `/interface wireguard peers add interface=wg-fastline public-key="${wgServerPubKey.trim() || 'PUBLIC_KEY_VPS'}" endpoint-address=${cleanVps} endpoint-port=${vpnPort.trim() || '51820'} allowed-address=${cleanApiIp}/32 persistent-keepalive=25s`,
        '',
        '# 4. Ver tu Public Key para pegarla en el VPS:',
        '/interface wireguard print detail where name=wg-fastline',
      );
    } else if (mode === 'v6_sstp') {
      lines.push(
        '',
        '# 3. Cliente VPN SSTP (RouterOS v6)',
        '/ppp profile add name=fastline-vpn',
        `/interface sstp-client add name=sstp-out-fastline connect-to=${cleanVps}:${vpnPort.trim() || '4433'} user="${sstpUser.trim()}" password="${sstpPass.trim()}" profile=fastline-vpn disabled=no comment="VPN FASTLINE"`,
        '',
        '# 4. Verificar IP asignada (Local Address):',
        '/interface sstp-client print detail where name=sstp-out-fastline',
      );
    } else {
      lines.push(
        '',
        '# En modo API directa, usa tu IP publica o DDNS en Configuracion -> Conexiones API:',
        '# /ip cloud set ddns-enabled=yes',
        '# /ip cloud print',
      );
    }

    return lines.join('\n');
  }, [mode, apiUser, apiPass, apiPort, vpsHost, vpnPort, allowedApiIp, tunnelIp, wgServerPubKey, sstpUser, sstpPass]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
      showToast({ variant: 'success', title: 'Script copiado', description: 'Pégalo en Winbox → New Terminal.' });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast({ variant: 'error', title: 'No se pudo copiar el script' });
    }
  }

  return (
    <GlobalContentModal open={open} onClose={onClose} title="Generador de Script Winbox (v6 / v7)">
      <div className="space-y-4">
        <div
          className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl border"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          {(
            [
              { id: 'v7_wireguard', label: 'v7 · WireGuard' },
              { id: 'v6_sstp', label: 'v6 · SSTP' },
              { id: 'direct_api', label: 'API Directa' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                if (m.id === 'v7_wireguard') setVpnPort('51820');
                if (m.id === 'v6_sstp') setVpnPort('4433');
              }}
              className="py-2 px-3 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              style={{
                backgroundColor: mode === m.id ? 'var(--bg-surface)' : 'transparent',
                color: mode === m.id ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <GlobalInputField label="Usuario API" value={apiUser} onChange={setApiUser} />
          <div className="flex items-end gap-1.5">
            <div className="flex-1 min-w-0">
              <GlobalInputField label="Contraseña API" value={apiPass} onChange={setApiPass} />
            </div>
            <button
              type="button"
              onClick={() => setApiPass(randomSecret(14))}
              title="Generar contraseña"
              className="h-10 w-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          <GlobalInputField label="Puerto API" value={apiPort} onChange={setApiPort} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <GlobalInputField label="IP autorizada (VPS/VPN)" value={allowedApiIp} onChange={setAllowedApiIp} />
          {mode !== 'direct_api' && (
            <>
              <GlobalInputField label="Host / DDNS del VPS" value={vpsHost} onChange={setVpsHost} />
              <GlobalInputField label="Puerto VPN" value={vpnPort} onChange={setVpnPort} />
            </>
          )}
        </div>

        {mode === 'v7_wireguard' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlobalInputField label="IP Túnel MikroTik" value={tunnelIp} onChange={setTunnelIp} />
            <GlobalInputField label="Public Key WireGuard VPS" value={wgServerPubKey} onChange={setWgServerPubKey} />
          </div>
        )}

        {mode === 'v6_sstp' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GlobalInputField label="Usuario SSTP" value={sstpUser} onChange={setSstpUser} />
            <GlobalInputField label="Contraseña SSTP" value={sstpPass} onChange={setSstpPass} />
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
              Script RouterOS listo para pegar
            </span>
            <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <Shield className="w-3 h-3" /> Permisos mínimos seguros
            </span>
          </div>
          <pre
            className="p-3.5 rounded-2xl border text-[11.5px] font-mono overflow-x-auto leading-relaxed max-h-64"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            {script}
          </pre>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-full border text-xs font-semibold cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copiado' : 'Copiar script'}
          </button>
        </div>
      </div>
    </GlobalContentModal>
  );
}
