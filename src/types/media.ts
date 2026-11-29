export type MediaKind = 'movie' | 'series' | 'documentary' | 'music' | 'video';

export type NasProtocol = 'dlna' | 'smb' | 'webdav' | 'jellyfin' | 'local';

export interface MediaEpisode {
  id: string;
  title: string;
  season: number;
  episode: number;
  duration: string;
  durationSeconds: number;
  synopsis: string;
  streamUrl: string;
  thumbnailUrl?: string;
}

export interface MediaItem {
  id: string;
  title: string;
  kind: MediaKind;
  year: number;
  genre: string;
  duration: string;
  durationSeconds: number;
  resolution: string;
  codec: string;
  container: string;
  audioTrack: string;
  fileSize: string;
  synopsis: string;
  thumbnailUrl: string;
  backdropUrl: string;
  nasName: string;
  nasProtocol: NasProtocol;
  filePath: string;
  streamUrl: string;
  subtitleUrl?: string;
  progressPercent?: number;
  resumeSeconds?: number;
  isDemoShowcase?: boolean;
  episodes?: MediaEpisode[];
}

export interface NasDevice {
  id: string;
  name: string;
  host: string;
  port: number;
  protocol: NasProtocol;
  manufacturer?: string;
  model?: string;
  controlUrl?: string;
  baseUrl?: string;
  sharePath?: string;
  requiresAuth?: boolean;
  connected: boolean;
  mediaCount?: number;
  discoveredVia: 'ssdp' | 'subnet-scan' | 'local-mount' | 'manual';
}

export interface NetworkDiscoveryResult {
  localIp: string;
  subnet: string;
  interfaces: Array<{ name: string; address: string; cidr: string | null }>;
  devices: NasDevice[];
  scannedAt: string;
  scanDurationMs: number;
}

export interface NasCredentials {
  username?: string;
  password?: string;
}

export interface FireTvAndroidFile {
  path: string;
  language: string;
  content: string;
}
