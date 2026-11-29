import { useCallback, useEffect, useMemo, useState } from 'react';
import { FireTvSetupView } from './components/FireTvSetupView';
import { HeroBanner } from './components/HeroBanner';
import { MediaDetailModal } from './components/MediaDetailModal';
import { MediaRow } from './components/MediaRow';
import { NasNetworkView } from './components/NasNetworkView';
import { Navbar, NavTab } from './components/Navbar';
import { VideoPlayer } from './components/VideoPlayer';
import { STARTER_CATALOG } from './data/catalog';
import {
  MediaEpisode,
  MediaItem,
  NasCredentials,
  NasDevice,
  NetworkDiscoveryResult,
} from './types/media';

interface ActivePlayback {
  item: MediaItem;
  episode?: MediaEpisode;
  startSeconds: number;
}

const PROGRESS_STORAGE_KEY = 'cinenas_progress_v1';

function loadSavedProgress(): Record<string, { seconds: number; percent: number }> {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [nasItems, setNasItems] = useState<MediaItem[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, { seconds: number; percent: number }>>(
    () => loadSavedProgress(),
  );
  const [discovery, setDiscovery] = useState<NetworkDiscoveryResult | null>(null);
  const [devices, setDevices] = useState<NasDevice[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [nasStatus, setNasStatus] = useState<string | null>(null);
  const [nasError, setNasError] = useState<string | null>(null);

  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [activePlayback, setActivePlayback] = useState<ActivePlayback | null>(null);

  // D-Pad focus coordinates: row -1 = Hero buttons (col 0: Play, col 1: More Info), row >= 0 = media rows
  const [focusPos, setFocusPos] = useState<{ row: number; col: number } | null>(null);

  const mergedLibrary = useMemo(() => {
    const combined = [...nasItems, ...STARTER_CATALOG];
    return combined.map((item) => {
      const saved = progressMap[item.id];
      if (!saved) return item;
      return {
        ...item,
        resumeSeconds: saved.seconds,
        progressPercent: saved.percent,
      };
    });
  }, [nasItems, progressMap]);

  const browseNasDevice = useCallback(async (device: NasDevice, creds?: NasCredentials) => {
    setNasError(null);
    setNasStatus(null);
    try {
      const res = await fetch('/api/nas/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          protocol: device.protocol,
          host: device.host,
          port: device.port,
          controlUrl: device.controlUrl,
          baseUrl: device.baseUrl,
          sharePath: device.sharePath,
          name: device.name,
          username: creds?.username,
          password: creds?.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to browse NAS share.');
      }

      const incoming: MediaItem[] = Array.isArray(data.items) ? data.items : [];
      setNasItems((prev) => {
        const filtered = prev.filter((item) => item.nasName !== device.name);
        return [...incoming, ...filtered];
      });
      setDevices((prev) => {
        const exists = prev.some((d) => d.id === device.id);
        const updated = { ...device, connected: true, mediaCount: incoming.length };
        return exists
          ? prev.map((d) => (d.id === device.id ? updated : d))
          : [updated, ...prev];
      });
      setNasStatus(
        incoming.length > 0
          ? `Connected to ${device.name} — indexed ${incoming.length} playable media files.`
          : `Connected to ${device.name}, but no video or audio files were found in that path.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to NAS endpoint.';
      setNasError(msg);
    }
  }, []);

  const runNetworkDiscovery = useCallback(
    async (autoConnectFirst = false) => {
      setIsScanning(true);
      setNasError(null);
      try {
        const res = await fetch('/api/nas/discover', { method: 'POST' });
        if (!res.ok) throw new Error('Network scan failed.');
        const data: NetworkDiscoveryResult = await res.json();
        setDiscovery(data);
        setDevices((prev) => {
          const connectedMap = new Map(prev.filter((d) => d.connected).map((d) => [d.id, d]));
          return data.devices.map((d) => connectedMap.get(d.id) || d);
        });

        // Automatically connect to discovered DLNA or local mounted NAS shares when found
        if (autoConnectFirst) {
          const autoTarget = data.devices.find(
            (d) => d.protocol === 'dlna' || d.protocol === 'local',
          );
          if (autoTarget) {
            await browseNasDevice(autoTarget);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network discovery error.';
        setNasError(msg);
      } finally {
        setIsScanning(false);
      }
    },
    [browseNasDevice],
  );

  // Automatic NAS discovery on initial startup
  useEffect(() => {
    runNetworkDiscovery(true);
  }, [runNetworkDiscovery]);

  const handleProgressUpdate = useCallback((itemId: string, seconds: number, percent: number) => {
    setProgressMap((prev) => {
      const next = { ...prev, [itemId]: { seconds, percent } };
      try {
        localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handlePlayItem = useCallback(
    (item: MediaItem, startSeconds?: number, episode?: MediaEpisode) => {
      setSelectedItem(null);
      setActivePlayback({
        item,
        episode,
        startSeconds: typeof startSeconds === 'number' ? startSeconds : item.resumeSeconds || 0,
      });
    },
    [],
  );

  const handleAttachLocalFile = useCallback((itemId: string, file: File) => {
    const objectUrl = URL.createObjectURL(file);
    setNasItems((prev) => {
      const existing = STARTER_CATALOG.find((i) => i.id === itemId);
      if (!existing) return prev;
      const patched: MediaItem = {
        ...existing,
        id: `${existing.id}-local-${Date.now()}`,
        title: existing.title,
        nasName: 'Local File',
        filePath: file.name,
        streamUrl: objectUrl,
        isDemoShowcase: false,
      };
      return [patched, ...prev];
    });
    setSelectedItem(null);
  }, []);

  const handleLocalFolderLoaded = useCallback((items: MediaItem[], folderLabel: string) => {
    setNasItems((prev) => {
      const filtered = prev.filter((item) => item.nasName !== folderLabel);
      return [...items, ...filtered];
    });
    const folderDevice: NasDevice = {
      id: `folder-${folderLabel}`,
      name: folderLabel,
      host: 'localhost',
      port: 0,
      protocol: 'local',
      sharePath: folderLabel,
      connected: true,
      mediaCount: items.length,
      discoveredVia: 'local-mount',
    };
    setDevices((prev) => [folderDevice, ...prev.filter((d) => d.id !== folderDevice.id)]);
    setNasError(null);
    setNasStatus(`Loaded ${items.length} media files from "${folderLabel}".`);
    if (items.length > 0) {
      setActiveTab('home');
    }
  }, []);

  const heroItem = useMemo(() => {
    const nasFirst = nasItems.find((i) => i.backdropUrl);
    return nasFirst || mergedLibrary[0];
  }, [nasItems, mergedLibrary]);

  const rows = useMemo(() => {
    if (activeTab === 'movies') {
      const movies = mergedLibrary.filter((i) => i.kind === 'movie' || i.kind === 'documentary');
      return [
        { id: 'movies-all', title: 'Movies on Network', subtitle: '4K & HD library', items: movies },
        {
          id: 'movies-nas',
          title: 'Mounted & Discovered NAS Files',
          items: movies.filter((i) => !i.isDemoShowcase),
        },
      ].filter((r) => r.items.length > 0);
    }

    if (activeTab === 'series') {
      const series = mergedLibrary.filter((i) => i.kind === 'series');
      return [
        { id: 'series-all', title: 'TV Series & Episodes', subtitle: 'Multi-episode collections', items: series },
      ].filter((r) => r.items.length > 0);
    }

    const continueWatching = mergedLibrary.filter(
      (i) => typeof i.progressPercent === 'number' && i.progressPercent > 0,
    );
    const nasDirect = mergedLibrary.filter((i) => !i.isDemoShowcase);
    const movies = mergedLibrary.filter((i) => i.kind === 'movie' || i.kind === 'documentary');
    const series = mergedLibrary.filter((i) => i.kind === 'series');

    return [
      { id: 'nas-direct', title: 'Your NAS Media', subtitle: 'Direct LAN stream', items: nasDirect },
      { id: 'continue', title: 'Continue Watching', items: continueWatching },
      { id: 'movies', title: 'Movies & Documentaries', items: movies },
      { id: 'series', title: 'Series on NAS', items: series },
    ].filter((r) => r.items.length > 0);
  }, [activeTab, mergedLibrary]);

  // 10-foot Fire TV D-pad remote keyboard navigation
  useEffect(() => {
    if (activePlayback || selectedItem) return;
    if (activeTab !== 'home' && activeTab !== 'movies' && activeTab !== 'series') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (
        e.key !== 'ArrowDown' &&
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight' &&
        e.key !== 'Enter'
      ) {
        return;
      }

      if (e.key === 'Enter' && focusPos) {
        e.preventDefault();
        if (focusPos.row === -1) {
          if (focusPos.col === 0) handlePlayItem(heroItem);
          else setSelectedItem(heroItem);
        } else {
          const item = rows[focusPos.row]?.items[focusPos.col];
          if (item) setSelectedItem(item);
        }
        return;
      }

      e.preventDefault();
      setFocusPos((prev) => {
        if (!prev) return { row: -1, col: 0 };
        if (e.key === 'ArrowDown') {
          const nextRow = Math.min(rows.length - 1, prev.row + 1);
          const maxCol = nextRow === -1 ? 1 : Math.max(0, (rows[nextRow]?.items.length || 1) - 1);
          return { row: nextRow, col: Math.min(prev.col, maxCol) };
        }
        if (e.key === 'ArrowUp') {
          const nextRow = Math.max(-1, prev.row - 1);
          const maxCol = nextRow === -1 ? 1 : Math.max(0, (rows[nextRow]?.items.length || 1) - 1);
          return { row: nextRow, col: Math.min(prev.col, maxCol) };
        }
        if (e.key === 'ArrowRight') {
          const maxCol = prev.row === -1 ? 1 : Math.max(0, (rows[prev.row]?.items.length || 1) - 1);
          return { row: prev.row, col: Math.min(maxCol, prev.col + 1) };
        }
        if (e.key === 'ArrowLeft') {
          return { row: prev.row, col: Math.max(0, prev.col - 1) };
        }
        return prev;
      });
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePlayback, selectedItem, activeTab, focusPos, rows, heroItem, handlePlayItem]);

  const connectedNasCount = devices.filter((d) => d.connected).length;
  const heroFocusedKey =
    focusPos?.row === -1 ? (focusPos.col === 0 ? 'hero-play' : 'hero-info') : undefined;

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F5F7] flex flex-col">
      <Navbar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setFocusPos(null);
        }}
        onScanNas={() => {
          setActiveTab('nas');
          runNetworkDiscovery(true);
        }}
        isScanning={isScanning}
        connectedNasCount={connectedNasCount}
      />

      {/* Mobile bottom/secondary compact tab switcher */}
      <div className="flex md:hidden items-center gap-2 px-4 pb-3 overflow-x-auto no-scrollbar border-b border-white/10">
        {(['home', 'movies', 'series', 'nas', 'firetv'] as NavTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === tab ? 'bg-white text-[#0A0A0C] font-semibold' : 'text-zinc-400'
            }`}
          >
            {tab === 'home'
              ? 'Home'
              : tab === 'movies'
                ? 'Movies'
                : tab === 'series'
                  ? 'Series'
                  : tab === 'nas'
                    ? 'NAS Network'
                    : 'Fire TV Setup'}
          </button>
        ))}
      </div>

      <main className="flex-1 pb-16">
        {(activeTab === 'home' || activeTab === 'movies' || activeTab === 'series') && (
          <>
            {heroItem && (
              <HeroBanner
                item={heroItem}
                onPlay={(item) => handlePlayItem(item)}
                onMoreInfo={(item) => setSelectedItem(item)}
                focusedKey={heroFocusedKey}
              />
            )}

            <div className="-mt-8 relative z-20 space-y-4">
              {rows.map((row, idx) => (
                <MediaRow
                  key={row.id}
                  title={row.title}
                  subtitle={row.subtitle}
                  items={row.items}
                  rowIndex={idx}
                  focusedRow={focusPos?.row ?? null}
                  focusedCol={focusPos?.col ?? null}
                  onSelect={(item) => setSelectedItem(item)}
                  onPlay={(item) => handlePlayItem(item)}
                />
              ))}
            </div>
          </>
        )}

        {activeTab === 'nas' && (
          <NasNetworkView
            discovery={discovery}
            isScanning={isScanning}
            devices={devices}
            onScanNetwork={() => runNetworkDiscovery(false)}
            onBrowseDevice={browseNasDevice}
            onAddManualDevice={browseNasDevice}
            onLocalFolderLoaded={handleLocalFolderLoaded}
            statusMessage={nasStatus}
            errorMessage={nasError}
          />
        )}

        {activeTab === 'firetv' && (
          <FireTvSetupView detectedLanIp={discovery?.localIp} />
        )}
      </main>

      <footer className="px-6 md:px-12 py-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
        <span>CineNAS · 10-Foot Fire TV Stick Media Interface</span>
        <div className="flex items-center gap-6">
          <span>Remote D-Pad: Arrow Keys + Enter + Esc</span>
          <button
            type="button"
            onClick={() => setActiveTab('firetv')}
            className="text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            ADB Over Wi-Fi Guide
          </button>
        </div>
      </footer>

      {selectedItem && (
        <MediaDetailModal
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onPlay={handlePlayItem}
          onAttachLocalFile={handleAttachLocalFile}
        />
      )}

      {activePlayback && (
        <VideoPlayer
          item={activePlayback.item}
          episode={activePlayback.episode}
          startSeconds={activePlayback.startSeconds}
          onClose={() => setActivePlayback(null)}
          onProgressUpdate={handleProgressUpdate}
        />
      )}
    </div>
  );
}
