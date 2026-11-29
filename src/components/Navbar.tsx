import React from 'react';
import { HardDrive, RefreshCw } from 'lucide-react';

export type NavTab = 'home' | 'movies' | 'series' | 'nas' | 'firetv';

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onScanNas: () => void;
  isScanning: boolean;
  connectedNasCount: number;
  focusedKey?: string;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'movies', label: 'Movies' },
  { id: 'series', label: 'Series' },
  { id: 'nas', label: 'NAS Network' },
  { id: 'firetv', label: 'Fire TV Setup' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  onScanNas,
  isScanning,
  connectedNasCount,
  focusedKey,
}) => {
  return (
    <header className="sticky top-0 z-40 flex items-center justify-between gap-8 px-6 md:px-12 py-4 bg-gradient-to-b from-[#0A0A0C] via-[#0A0A0C]/90 to-transparent backdrop-blur-sm">
      {/* Zone 1: Single-line wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('home')}
        className="text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm"
      >
        <span className="text-[#E50914]">Cine</span>NAS
      </button>

      {/* Zone 2: Clean single-line typography nav links */}
      <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const isFocused = focusedKey === `nav-${item.id}`;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer rounded-sm px-1.5 ${
                isActive ? 'text-white font-semibold' : 'text-zinc-400 hover:text-white'
              } ${isFocused ? 'tv-focus-ring bg-white/10 text-white' : ''}`}
            >
              {item.label}
              {isActive && (
                <span className="absolute left-1.5 right-1.5 -bottom-1 h-0.5 bg-[#E50914] rounded-full" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onScanNas}
          disabled={isScanning}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
            connectedNasCount > 0
              ? 'bg-zinc-800/90 hover:bg-zinc-700 text-white border border-white/15'
              : 'bg-[#E50914] hover:bg-[#f6121d] text-white'
          } ${focusedKey === 'nav-scan' ? 'tv-focus-ring scale-105' : ''}`}
        >
          {isScanning ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <HardDrive className="w-3.5 h-3.5" />
          )}
          <span>
            {isScanning
              ? 'Scanning LAN...'
              : connectedNasCount > 0
                ? `NAS Connected (${connectedNasCount})`
                : 'Scan NAS'}
          </span>
        </button>
      </div>
    </header>
  );
};
