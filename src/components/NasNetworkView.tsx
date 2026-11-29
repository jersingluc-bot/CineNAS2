import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Plus,
  RefreshCw,
  Server,
  Wifi,
} from 'lucide-react';
import {
  MediaItem,
  NasCredentials,
  NasDevice,
  NasProtocol,
  NetworkDiscoveryResult,
} from '../types/media';

interface NasNetworkViewProps {
  discovery: NetworkDiscoveryResult | null;
  isScanning: boolean;
  devices: NasDevice[];
  onScanNetwork: () => void;
  onBrowseDevice: (device: NasDevice, creds?: NasCredentials) => Promise<void>;
  onAddManualDevice: (device: NasDevice, creds?: NasCredentials) => Promise<void>;
  onLocalFolderLoaded: (items: MediaItem[], folderLabel: string) => void;
  statusMessage: string | null;
  errorMessage: string | null;
}

const VIDEO_RE = /\.(mp4|mkv|webm|mov|m4v|avi|ts|mpg|mpeg)$/i;
const AUDIO_RE = /\.(mp3|flac|m4a|wav|ogg|aac)$/i;
const IMAGE_RE = /\.(jpg|jpeg|png|webp)$/i;

export const NasNetworkView: React.FC<NasNetworkViewProps> = ({
  discovery,
  isScanning,
  devices,
  onScanNetwork,
  onBrowseDevice,
  onAddManualDevice,
  onLocalFolderLoaded,
  statusMessage,
  errorMessage,
}) => {
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [protocol, setProtocol] = useState<NasProtocol>('webdav');
  const [nasName, setNasName] = useState('Home Synology NAS');
  const [endpoint, setEndpoint] = useState('http://192.168.1.50:5005/Movies');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [connectingId, setConnectingId] = useState<string | null>(null);

  const handleConnect = async (device: NasDevice) => {
    setConnectingId(device.id);
    try {
      await onBrowseDevice(device);
    } finally {
      setConnectingId(null);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!endpoint.trim()) return;

    const isLocalPath = protocol === 'local' || endpoint.startsWith('/');
    const parsedHost = isLocalPath
      ? 'localhost'
      : (() => {
          try {
            return new URL(endpoint).hostname;
          } catch {
            return endpoint.trim();
          }
        })();

    const device: NasDevice = {
      id: `manual-${Date.now()}`,
      name: nasName.trim() || 'Network NAS',
      host: parsedHost,
      port: protocol === 'webdav' ? 5005 : protocol === 'dlna' ? 8200 : 0,
      protocol: isLocalPath ? 'local' : protocol,
      baseUrl: !isLocalPath && protocol === 'webdav' ? endpoint.trim() : undefined,
      controlUrl: !isLocalPath && protocol === 'dlna' ? endpoint.trim() : undefined,
      sharePath: isLocalPath ? endpoint.trim() : undefined,
      requiresAuth: Boolean(username.trim()),
      connected: false,
      discoveredVia: 'manual',
    };

    setConnectingId(device.id);
    try {
      await onAddManualDevice(device, username ? { username, password } : undefined);
    } finally {
      setConnectingId(null);
    }
  };

  const handleFolderPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    const imageMap = new Map<string, string>();

    for (const f of files) {
      if (IMAGE_RE.test(f.name)) {
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
        const objUrl = URL.createObjectURL(f);
        imageMap.set(rel.toLowerCase(), objUrl);
        if (/^(poster|cover|folder|backdrop)\./i.test(f.name)) {
          imageMap.set(`folder:${dir.toLowerCase()}`, objUrl);
        }
      }
    }

    const mediaItems: MediaItem[] = [];
    const rootFolderName =
      ((files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '').split('/')[0] ||
      'Mounted Folder';

    for (const f of files) {
      const isVideo = VIDEO_RE.test(f.name);
      const isAudio = AUDIO_RE.test(f.name);
      if (!isVideo && !isAudio) continue;

      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
      const stem = f.name.replace(/\.[^/.]+$/, '');
      const exactArt =
        imageMap.get(`${dir ? dir + '/' : ''}${stem}.jpg`.toLowerCase()) ||
        imageMap.get(`${dir ? dir + '/' : ''}${stem}.png`.toLowerCase()) ||
        imageMap.get(`folder:${dir.toLowerCase()}`) ||
        '';

      const ext = f.name.split('.').pop()?.toUpperCase() || 'MP4';
      const cleanedTitle = stem.replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const sizeMb = f.size / (1024 * 1024);

      mediaItems.push({
        id: `picked-${rel}-${f.size}`,
        title: cleanedTitle || f.name,
        kind: isAudio ? 'music' : /s\d{1,2}e\d{1,2}/i.test(f.name) ? 'series' : 'movie',
        year: new Date(f.lastModified).getFullYear(),
        genre: isAudio ? 'Local Audio' : 'Mounted Share',
        duration: isAudio ? 'Audio' : 'Direct Play',
        durationSeconds: 0,
        resolution: isAudio ? 'Audio' : 'HD / 4K',
        codec: ext,
        container: ext,
        audioTrack: 'Direct Stream',
        fileSize: sizeMb >= 1024 ? `${(sizeMb / 1024).toFixed(1)} GB` : `${Math.round(sizeMb)} MB`,
        synopsis: `Direct playback from local or mounted NAS folder: ${rel}`,
        thumbnailUrl: exactArt,
        backdropUrl: exactArt,
        nasName: rootFolderName,
        nasProtocol: 'local',
        filePath: rel,
        streamUrl: URL.createObjectURL(f),
      });
    }

    onLocalFolderLoaded(mediaItems, rootFolderName);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 md:px-12 py-10 space-y-10">
      {/* Header & Primary Auto-Discovery Trigger */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-white/10">
        <div>
          <p className="text-xs font-medium text-zinc-400 mb-2">
            Local Network &amp; Storage Discovery
          </p>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
            NAS Network Connections
          </h1>
          <p className="text-sm text-zinc-400 mt-2 max-w-2xl">
            Automatically probes your LAN for DLNA/UPnP Media Servers, Synology/QNAP WebDAV endpoints, SMB file shares, and locally mounted NAS volumes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Open NAS / Local Folder</span>
          </button>
          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
            className="hidden"
            onChange={handleFolderPick}
          />

          <button
            type="button"
            onClick={onScanNetwork}
            disabled={isScanning}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E50914] hover:bg-[#f6121d] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Scanning Network...' : 'Auto-Discover NAS'}</span>
          </button>
        </div>
      </div>

      {/* Network Telemetry Strip */}
      {discovery && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="rounded-lg bg-[#141418] border border-white/10 p-4">
            <p className="text-xs text-zinc-400 mb-1">Host LAN IP</p>
            <p className="font-mono font-semibold text-white tabular-nums">{discovery.localIp}</p>
          </div>
          <div className="rounded-lg bg-[#141418] border border-white/10 p-4">
            <p className="text-xs text-zinc-400 mb-1">Scanned Subnet</p>
            <p className="font-mono font-semibold text-white tabular-nums">{discovery.subnet}</p>
          </div>
          <div className="rounded-lg bg-[#141418] border border-white/10 p-4">
            <p className="text-xs text-zinc-400 mb-1">Discovered Endpoints</p>
            <p className="font-mono font-semibold text-white tabular-nums">
              {devices.length} found in {discovery.scanDurationMs}ms
            </p>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-lg bg-red-950/50 border border-red-500/30 px-4 py-3 text-sm text-red-200">
          {errorMessage}
        </div>
      )}

      {/* Discovered Devices Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">Discovered Devices &amp; Mounts</h2>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            SSDP · SMB 445 · WebDAV 5005 · DLNA
          </span>
        </div>

        {devices.length === 0 ? (
          <div className="rounded-xl bg-[#141418] border border-white/10 p-8 text-center">
            <Wifi className="w-8 h-8 text-zinc-500 mx-auto mb-3" />
            <p className="text-base font-semibold text-white">No NAS endpoints detected on this network yet</p>
            <p className="text-sm text-zinc-400 mt-1 max-w-lg mx-auto">
              Run Auto-Discover on your home LAN where CineNAS is hosted, add a WebDAV/DLNA URL manually below, or use Open NAS / Local Folder to stream directly from a mounted share.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {devices.map((device) => (
              <div
                key={device.id}
                className="rounded-xl bg-[#141418] border border-white/10 p-5 flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <div className="w-11 h-11 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                    {device.protocol === 'local' ? (
                      <HardDrive className="w-5 h-5 text-zinc-200" />
                    ) : (
                      <Server className="w-5 h-5 text-zinc-200" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-white truncate">{device.name}</h3>
                    <p className="text-xs text-zinc-400 font-mono tabular-nums mt-0.5 truncate">
                      {device.protocol.toUpperCase()}
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      {device.sharePath || `${device.host}${device.port ? `:${device.port}` : ''}`}
                    </p>
                    <p className="text-xs text-zinc-500 mt-1">
                      {device.connected
                        ? `Connected · ${device.mediaCount ?? 0} media items indexed`
                        : `Found via ${device.discoveredVia}`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleConnect(device)}
                  disabled={connectingId === device.id}
                  className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    device.connected
                      ? 'bg-zinc-800 hover:bg-zinc-700 text-white'
                      : 'bg-white hover:bg-zinc-200 text-[#0A0A0C]'
                  }`}
                >
                  {connectingId === device.id
                    ? 'Indexing...'
                    : device.connected
                      ? 'Rescan'
                      : 'Connect'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Manual NAS Share Form */}
      <section className="rounded-xl bg-[#141418] border border-white/10 p-6 md:p-8">
        <h2 className="text-xl font-bold text-white mb-1">Connect NAS Manually</h2>
        <p className="text-sm text-zinc-400 mb-6">
          Point directly to a Synology/QNAP WebDAV share, DLNA ContentDirectory URL, or a mounted SMB/NFS folder path on your host machine.
        </p>

        <form onSubmit={handleManualSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Protocol</label>
            <select
              value={protocol}
              onChange={(e) => {
                const next = e.target.value as NasProtocol;
                setProtocol(next);
                if (next === 'webdav') setEndpoint('http://192.168.1.50:5005/Movies');
                if (next === 'dlna') setEndpoint('http://192.168.1.50:8200/ctl/ContentDir');
                if (next === 'local') setEndpoint('/Volumes/NAS/Movies');
              }}
              className="w-full rounded-md bg-[#0A0A0C] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white"
            >
              <option value="webdav">WebDAV (Synology / QNAP / Nextcloud)</option>
              <option value="dlna">DLNA / UPnP ContentDirectory</option>
              <option value="local">Mounted SMB / NFS Folder Path</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Display Name</label>
            <input
              type="text"
              value={nasName}
              onChange={(e) => setNasName(e.target.value)}
              placeholder="Home Synology NAS"
              className="w-full rounded-md bg-[#0A0A0C] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              {protocol === 'local' ? 'Mounted Share Path' : 'NAS Endpoint URL'}
            </label>
            <input
              type="text"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder={
                protocol === 'local'
                  ? '/Volumes/Media or /mnt/nas'
                  : 'http://192.168.1.50:5005/Movies'
              }
              className="w-full rounded-md bg-[#0A0A0C] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:ring-2 focus:ring-white"
            />
          </div>

          {protocol === 'webdav' && (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Username (optional)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="media_user"
                  className="w-full rounded-md bg-[#0A0A0C] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Password (optional)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-md bg-[#0A0A0C] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white"
                />
              </div>
            </>
          )}

          <div className="md:col-span-2 pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-white text-[#0A0A0C] hover:bg-zinc-200 text-sm font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Connect &amp; Index Media</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
