import 'dotenv/config';
import dgram from 'node:dgram';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.m4v', '.avi', '.ts', '.mpg', '.mpeg']);
const AUDIO_EXTS = new Set(['.mp3', '.flac', '.m4a', '.wav', '.ogg', '.aac']);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const SUBTITLE_EXTS = new Set(['.vtt', '.srt']);

interface DiscoveredDevice {
  id: string;
  name: string;
  host: string;
  port: number;
  protocol: 'dlna' | 'smb' | 'webdav' | 'jellyfin' | 'local';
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

interface BrowsedMediaItem {
  id: string;
  title: string;
  kind: 'movie' | 'series' | 'documentary' | 'music' | 'video';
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
  nasProtocol: 'dlna' | 'smb' | 'webdav' | 'jellyfin' | 'local';
  filePath: string;
  streamUrl: string;
  subtitleUrl?: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Stream';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

function cleanMediaTitle(filename: string): { title: string; year: number; resolution: string; codec: string } {
  const base = filename.replace(/\.[^/.]+$/, '');
  const yearMatch = base.match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();

  const resMatch = base.match(/\b(2160p|4K|1080p|720p|480p)\b/i);
  const resolution = resMatch ? resMatch[1].toUpperCase().replace('2160P', '4K UHD') : '1080p HD';

  const codecMatch = base.match(/\b(x265|HEVC|H\.?265|x264|H\.?264|AV1|VP9)\b/i);
  const codec = codecMatch ? codecMatch[1].toUpperCase() : 'H.264';

  let title = base
    .replace(/\b(19\d{2}|20\d{2}|2160p|4K|1080p|720p|480p|x265|x264|HEVC|H\.?265|H\.?264|BluRay|WEB-DL|WEBRip|HDR10|HDR|AAC|AC3|DTS|REMUX)\b/gi, ' ')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) title = base;
  return { title, year, resolution, codec };
}

function getMimeType(filePathOrUrl: string): string {
  const ext = path.extname(filePathOrUrl.split('?')[0]).toLowerCase();
  const map: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.ts': 'video/mp2t',
    '.mpg': 'video/mpeg',
    '.mpeg': 'video/mpeg',
    '.mp3': 'audio/mpeg',
    '.flac': 'audio/flac',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.aac': 'audio/aac',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.vtt': 'text/vtt; charset=utf-8',
    '.srt': 'text/plain; charset=utf-8',
  };
  return map[ext] || 'application/octet-stream';
}

function getLocalNetworkInterfaces() {
  const nets = os.networkInterfaces();
  const results: Array<{ name: string; address: string; cidr: string | null }> = [];
  for (const [name, list] of Object.entries(nets)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        results.push({ name, address: iface.address, cidr: iface.cidr });
      }
    }
  }
  return results;
}

function isPrivateOrLanIp(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  if (/^10\./.test(hostname)) return true;
  if (/^192\.168\./.test(hostname)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)) return true;
  return false;
}

function isAllowedRemoteUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    // Block cloud link-local metadata IP
    if (parsed.hostname === '169.254.169.254' || parsed.hostname.startsWith('169.254.')) return false;
    return true;
  } catch {
    return false;
  }
}

function isAllowedLocalPath(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  const cwd = process.cwd();
  const allowedPrefixes = [
    path.resolve(cwd, 'media'),
    '/Volumes',
    '/mnt',
    '/media',
    '/srv',
    path.join(os.homedir(), 'Movies'),
    path.join(os.homedir(), 'Videos'),
    path.join(os.homedir(), 'Music'),
    path.join(os.homedir(), 'Downloads'),
  ];
  if (process.env.NAS_MEDIA_DIR) {
    allowedPrefixes.push(path.resolve(process.env.NAS_MEDIA_DIR));
  }
  return allowedPrefixes.some(
    (prefix) => resolved === prefix || resolved.startsWith(prefix + path.sep),
  );
}

function checkTcpPort(host: string, port: number, timeoutMs = 280): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
    socket.connect(port, host);
  });
}

async function discoverSsdpDevices(timeoutMs = 1500): Promise<DiscoveredDevice[]> {
  const locations = new Map<string, string>();
  await new Promise<void>((resolve) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const searchTargets = [
      'urn:schemas-upnp-org:device:MediaServer:1',
      'urn:schemas-upnp-org:service:ContentDirectory:1',
    ];

    const timer = setTimeout(() => {
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve();
    }, timeoutMs);

    socket.on('error', () => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // ignore
      }
      resolve();
    });

    socket.on('message', (msg, rinfo) => {
      const text = msg.toString('utf8');
      const locMatch = text.match(/^LOCATION:\s*(.+)$/im);
      if (locMatch) {
        const location = locMatch[1].trim();
        if (!locations.has(location)) {
          locations.set(location, rinfo.address);
        }
      }
    });

    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
        for (const st of searchTargets) {
          const payload = Buffer.from(
            [
              'M-SEARCH * HTTP/1.1',
              'HOST: 239.255.255.250:1900',
              'MAN: "ssdp:discover"',
              'MX: 1',
              `ST: ${st}`,
              '',
              '',
            ].join('\r\n'),
          );
          socket.send(payload, 0, payload.length, 1900, '239.255.255.250');
        }
      } catch {
        // Multicast might not be available in containerized networks
      }
    });
  });

  const devices: DiscoveredDevice[] = [];
  for (const [locationUrl, rinfoIp] of locations.entries()) {
    if (!isAllowedRemoteUrl(locationUrl)) continue;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1200);
      const res = await fetch(locationUrl, { signal: controller.signal });
      clearTimeout(t);
      if (!res.ok) continue;
      const xml = await res.text();
      const parsedUrl = new URL(locationUrl);
      const friendlyName = xml.match(/<friendlyName>([^<]+)<\/friendlyName>/i)?.[1]?.trim() || `DLNA Media Server (${rinfoIp})`;
      const manufacturer = xml.match(/<manufacturer>([^<]+)<\/manufacturer>/i)?.[1]?.trim();
      const model = xml.match(/<modelName>([^<]+)<\/modelName>/i)?.[1]?.trim();

      let controlPath = '';
      const serviceBlocks = xml.match(/<service>[\s\S]*?<\/service>/gi) || [];
      for (const block of serviceBlocks) {
        if (/ContentDirectory/i.test(block)) {
          controlPath = block.match(/<controlURL>([^<]+)<\/controlURL>/i)?.[1]?.trim() || '';
          break;
        }
      }
      const controlUrl = controlPath ? new URL(controlPath, parsedUrl.origin).toString() : undefined;

      devices.push({
        id: `dlna-${parsedUrl.hostname}-${parsedUrl.port || 80}`,
        name: friendlyName,
        host: parsedUrl.hostname,
        port: Number(parsedUrl.port || 80),
        protocol: 'dlna',
        manufacturer,
        model,
        controlUrl,
        baseUrl: parsedUrl.origin,
        connected: false,
        discoveredVia: 'ssdp',
      });
    } catch {
      // Ignore unreachable descriptor
    }
  }
  return devices;
}

async function scanLocalSubnetPorts(localIp: string): Promise<DiscoveredDevice[]> {
  if (!isPrivateOrLanIp(localIp) || localIp === '127.0.0.1') {
    return [];
  }
  const parts = localIp.split('.');
  if (parts.length !== 4) return [];
  const prefix = `${parts[0]}.${parts[1]}.${parts[2]}`;

  // Probe likely NAS host octets first (.1-.30, .50, .100-.115, .200-.210, .250-.254) so scan finishes fast (<2s)
  const candidateOctets = new Set<number>([
    1, 2, 3, 4, 5, 10, 11, 12, 15, 20, 21, 22, 25, 30, 40, 50, 51, 52,
    100, 101, 102, 103, 104, 105, 110, 120, 150, 200, 201, 210, 220, 250, 254,
  ]);
  const selfOctet = Number(parts[3]);
  candidateOctets.delete(selfOctet);

  const nasPorts: Array<{ port: number; protocol: DiscoveredDevice['protocol']; label: string }> = [
    { port: 445, protocol: 'smb', label: 'SMB File Share' },
    { port: 5000, protocol: 'webdav', label: 'Synology NAS' },
    { port: 5005, protocol: 'webdav', label: 'WebDAV NAS' },
    { port: 8096, protocol: 'jellyfin', label: 'Jellyfin / Emby' },
    { port: 8200, protocol: 'dlna', label: 'MiniDLNA Server' },
    { port: 32400, protocol: 'dlna', label: 'Plex Media Server' },
  ];

  const found: DiscoveredDevice[] = [];
  const probes: Promise<void>[] = [];

  for (const octet of candidateOctets) {
    const ip = `${prefix}.${octet}`;
    for (const svc of nasPorts) {
      probes.push(
        checkTcpPort(ip, svc.port, 250).then((open) => {
          if (open) {
            found.push({
              id: `${svc.protocol}-${ip}-${svc.port}`,
              name: `${svc.label} (${ip})`,
              host: ip,
              port: svc.port,
              protocol: svc.protocol,
              baseUrl: `http://${ip}:${svc.port}`,
              connected: false,
              discoveredVia: 'subnet-scan',
            });
          }
        }),
      );
    }
  }

  await Promise.all(probes);
  return found;
}

function scanLocalMountDirectories(): DiscoveredDevice[] {
  const candidates: Array<{ dir: string; label: string }> = [];
  if (process.env.NAS_MEDIA_DIR) {
    candidates.push({ dir: path.resolve(process.env.NAS_MEDIA_DIR), label: 'Configured NAS Mount' });
  }
  const projectMedia = path.resolve(process.cwd(), 'media');
  if (fs.existsSync(projectMedia)) {
    candidates.push({ dir: projectMedia, label: 'Local Media Library' });
  }
  for (const root of ['/Volumes', '/mnt', '/media']) {
    try {
      if (!fs.existsSync(root)) continue;
      const entries = fs.readdirSync(root, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name === 'Macintosh HD' || entry.name.startsWith('.')) continue;
        candidates.push({
          dir: path.join(root, entry.name),
          label: `Mounted Share · ${entry.name}`,
        });
      }
    } catch {
      // ignore permission errors
    }
  }

  return candidates.map((c) => ({
    id: `local-${Buffer.from(c.dir).toString('base64url').slice(0, 18)}`,
    name: c.label,
    host: 'localhost',
    port: 0,
    protocol: 'local',
    sharePath: c.dir,
    connected: false,
    discoveredVia: 'local-mount',
  }));
}

function scanDirectoryForMedia(rootDir: string, nasName: string, maxDepth = 4): BrowsedMediaItem[] {
  const items: BrowsedMediaItem[] = [];
  if (!fs.existsSync(rootDir)) return items;

  function walk(dir: string, depth: number) {
    if (depth > maxDepth || items.length >= 200) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const imageFiles = entries
      .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
      .map((e) => e.name);
    const subtitleFiles = entries
      .filter((e) => e.isFile() && SUBTITLE_EXTS.has(path.extname(e.name).toLowerCase()))
      .map((e) => e.name);

    const folderPoster = imageFiles.find((f) => /^(poster|cover|folder|backdrop)\./i.test(f));

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;

      const ext = path.extname(entry.name).toLowerCase();
      const isVideo = VIDEO_EXTS.has(ext);
      const isAudio = AUDIO_EXTS.has(ext);
      if (!isVideo && !isAudio) continue;

      let statSize = 0;
      try {
        statSize = fs.statSync(fullPath).size;
      } catch {
        // ignore
      }

      const stem = entry.name.slice(0, -ext.length);
      const exactPoster = imageFiles.find((f) => f.toLowerCase().startsWith(stem.toLowerCase() + '.'));
      const matchedArt = exactPoster || folderPoster;
      const artPath = matchedArt ? path.join(dir, matchedArt) : '';

      const exactSub = subtitleFiles.find((f) => f.toLowerCase().startsWith(stem.toLowerCase() + '.'));
      const subPath = exactSub ? path.join(dir, exactSub) : '';

      const meta = cleanMediaTitle(entry.name);
      const encodedPath = encodeURIComponent(fullPath);

      items.push({
        id: `local-${Buffer.from(fullPath).toString('base64url').slice(0, 24)}`,
        title: meta.title,
        kind: isAudio ? 'music' : /s\d{1,2}e\d{1,2}/i.test(entry.name) ? 'series' : 'movie',
        year: meta.year,
        genre: isAudio ? 'NAS Audio' : 'NAS Video',
        duration: isAudio ? 'Audio' : 'NAS Stream',
        durationSeconds: 0,
        resolution: isAudio ? 'Lossless / Audio' : meta.resolution,
        codec: isAudio ? ext.replace('.', '').toUpperCase() : meta.codec,
        container: ext.replace('.', '').toUpperCase(),
        audioTrack: isAudio ? 'Stereo' : '5.1 / Stereo',
        fileSize: formatBytes(statSize),
        synopsis: `Direct LAN media file from ${nasName}: ${entry.name}`,
        thumbnailUrl: artPath ? `/api/art?path=${encodeURIComponent(artPath)}` : '',
        backdropUrl: artPath ? `/api/art?path=${encodeURIComponent(artPath)}` : '',
        nasName,
        nasProtocol: 'local',
        filePath: fullPath,
        streamUrl: `/api/stream?path=${encodedPath}`,
        subtitleUrl: subPath ? `/api/subtitles?path=${encodeURIComponent(subPath)}` : undefined,
      });
    }
  }

  walk(rootDir, 0);
  return items;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function browseDlnaServer(controlUrl: string, nasName: string, objectId = '0', depth = 0): Promise<BrowsedMediaItem[]> {
  if (!isAllowedRemoteUrl(controlUrl) || depth > 2) return [];
  const soapBody = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
  <s:Body>
    <u:Browse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">
      <ObjectID>${objectId}</ObjectID>
      <BrowseFlag>BrowseDirectChildren</BrowseFlag>
      <Filter>*</Filter>
      <StartingIndex>0</StartingIndex>
      <RequestedCount>80</RequestedCount>
      <SortCriteria></SortCriteria>
    </u:Browse>
  </s:Body>
</s:Envelope>`;

  const res = await fetch(controlUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml; charset="utf-8"',
      SOAPACTION: '"urn:schemas-upnp-org:service:ContentDirectory:1#Browse"',
    },
    body: soapBody,
  });
  if (!res.ok) {
    throw new Error(`DLNA server responded with ${res.status}`);
  }
  const xml = await res.text();
  const resultMatch = xml.match(/<Result>([\s\S]*?)<\/Result>/i);
  if (!resultMatch) return [];
  const didl = decodeXmlEntities(resultMatch[1]);

  const items: BrowsedMediaItem[] = [];
  const itemMatches = didl.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of itemMatches) {
    const title = block.match(/<dc:title>([^<]+)<\/dc:title>/i)?.[1]?.trim() || 'Untitled Media';
    const resUrl = block.match(/<res[^>]*>([^<]+)<\/res>/i)?.[1]?.trim();
    if (!resUrl || !isAllowedRemoteUrl(resUrl)) continue;
    const artUrl = block.match(/<upnp:albumArtURI[^>]*>([^<]+)<\/upnp:albumArtURI>/i)?.[1]?.trim();
    const duration = block.match(/duration="([^"]+)"/i)?.[1] || 'NAS Stream';
    const sizeBytes = Number(block.match(/size="(\d+)"/i)?.[1] || '0');
    const resolution = block.match(/resolution="([^"]+)"/i)?.[1] || 'HD';
    const mime = block.match(/protocolInfo="http-get:\*:([^:]+):/i)?.[1] || 'video/mp4';
    const isAudio = mime.startsWith('audio/');
    const meta = cleanMediaTitle(title);

    items.push({
      id: `dlna-${Buffer.from(resUrl).toString('base64url').slice(0, 24)}`,
      title: meta.title,
      kind: isAudio ? 'music' : 'movie',
      year: meta.year,
      genre: isAudio ? 'DLNA Audio' : 'DLNA Video',
      duration: duration.replace(/\.\d+$/, ''),
      durationSeconds: 0,
      resolution,
      codec: mime.split('/')[1]?.toUpperCase() || 'STREAM',
      container: mime.split('/')[1]?.toUpperCase() || 'MP4',
      audioTrack: 'DLNA Stream',
      fileSize: formatBytes(sizeBytes),
      synopsis: `Streamed directly via DLNA/UPnP from ${nasName}.`,
      thumbnailUrl: artUrl && isAllowedRemoteUrl(artUrl) ? `/api/art?url=${encodeURIComponent(artUrl)}` : '',
      backdropUrl: artUrl && isAllowedRemoteUrl(artUrl) ? `/api/art?url=${encodeURIComponent(artUrl)}` : '',
      nasName,
      nasProtocol: 'dlna',
      filePath: resUrl,
      streamUrl: `/api/stream?url=${encodeURIComponent(resUrl)}`,
    });
  }

  // Recurse into top folders if no direct media items at root
  if (items.length === 0 && depth < 2) {
    const containerMatches = didl.match(/<container\b[^>]*id="([^"]+)"/gi) || [];
    for (const cTag of containerMatches.slice(0, 5)) {
      const cid = cTag.match(/id="([^"]+)"/i)?.[1];
      if (cid) {
        try {
          const childItems = await browseDlnaServer(controlUrl, nasName, cid, depth + 1);
          items.push(...childItems);
        } catch {
          // continue
        }
      }
    }
  }
  return items;
}

async function browseWebDavServer(
  baseUrl: string,
  nasName: string,
  username?: string,
  password?: string,
  depth = 0,
): Promise<BrowsedMediaItem[]> {
  if (!isAllowedRemoteUrl(baseUrl) || depth > 2) return [];
  const headers: Record<string, string> = {
    Depth: '1',
    'Content-Type': 'application/xml',
  };
  if (username) {
    const token = Buffer.from(`${username}:${password || ''}`).toString('base64');
    headers.Authorization = `Basic ${token}`;
  }

  const res = await fetch(baseUrl, {
    method: 'PROPFIND',
    headers,
    body: `<?xml version="1.0" encoding="utf-8" ?><D:propfind xmlns:D="DAV:"><D:prop><D:displayname/><D:getcontentlength/><D:getcontenttype/><D:resourcetype/></D:prop></D:propfind>`,
  });
  if (!res.ok) {
    throw new Error(`WebDAV responded with HTTP ${res.status}`);
  }
  const xml = await res.text();
  const responses = xml.match(/<(?:\w+:)?response\b[\s\S]*?<\/(?:\w+:)?response>/gi) || [];
  const origin = new URL(baseUrl).origin;
  const normalizedBase = baseUrl.replace(/\/+$/, '');

  const items: BrowsedMediaItem[] = [];
  const subFolders: string[] = [];

  for (const block of responses) {
    const href = block.match(/<(?:\w+:)?href>([^<]+)<\/(?:\w+:)?href>/i)?.[1]?.trim();
    if (!href) continue;
    const fullUrl = href.startsWith('http') ? href : `${origin}${href.startsWith('/') ? '' : '/'}${href}`;
    if (fullUrl.replace(/\/+$/, '') === normalizedBase) continue;

    const isCollection = /<(?:\w+:)?collection\s*\/>/i.test(block);
    if (isCollection) {
      subFolders.push(fullUrl);
      continue;
    }

    const decodedName = decodeURIComponent(path.basename(fullUrl.split('?')[0]));
    const ext = path.extname(decodedName).toLowerCase();
    const isVideo = VIDEO_EXTS.has(ext);
    const isAudio = AUDIO_EXTS.has(ext);
    if (!isVideo && !isAudio) continue;

    const sizeBytes = Number(block.match(/<(?:\w+:)?getcontentlength>(\d+)<\/(?:\w+:)?getcontentlength>/i)?.[1] || '0');
    const meta = cleanMediaTitle(decodedName);
    const authParam = username ? `&auth=${encodeURIComponent(Buffer.from(`${username}:${password || ''}`).toString('base64'))}` : '';

    items.push({
      id: `webdav-${Buffer.from(fullUrl).toString('base64url').slice(0, 24)}`,
      title: meta.title,
      kind: isAudio ? 'music' : 'movie',
      year: meta.year,
      genre: isAudio ? 'WebDAV Audio' : 'WebDAV Video',
      duration: 'NAS Stream',
      durationSeconds: 0,
      resolution: meta.resolution,
      codec: meta.codec,
      container: ext.replace('.', '').toUpperCase(),
      audioTrack: 'WebDAV Stream',
      fileSize: formatBytes(sizeBytes),
      synopsis: `Streamed directly via WebDAV from ${nasName}.`,
      thumbnailUrl: '',
      backdropUrl: '',
      nasName,
      nasProtocol: 'webdav',
      filePath: fullUrl,
      streamUrl: `/api/stream?url=${encodeURIComponent(fullUrl)}${authParam}`,
    });
  }

  for (const folder of subFolders.slice(0, 6)) {
    try {
      const subItems = await browseWebDavServer(folder, nasName, username, password, depth + 1);
      items.push(...subItems);
    } catch {
      // continue
    }
  }
  return items;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'CineNAS Media Server' });
  });

  app.post('/api/nas/discover', async (_req: Request, res: Response) => {
    const started = Date.now();
    const interfaces = getLocalNetworkInterfaces();
    const primary = interfaces[0]?.address || '127.0.0.1';
    const subnet = primary.includes('.') ? `${primary.split('.').slice(0, 3).join('.')}.0/24` : 'localhost';

    const [ssdpDevices, subnetDevices] = await Promise.all([
      discoverSsdpDevices(1400).catch(() => [] as DiscoveredDevice[]),
      scanLocalSubnetPorts(primary).catch(() => [] as DiscoveredDevice[]),
    ]);
    const localMounts = scanLocalMountDirectories();

    // Deduplicate by host+port+protocol
    const merged = new Map<string, DiscoveredDevice>();
    for (const dev of [...ssdpDevices, ...subnetDevices, ...localMounts]) {
      const key = `${dev.protocol}:${dev.host}:${dev.port}:${dev.sharePath || ''}`;
      if (!merged.has(key)) {
        merged.set(key, dev);
      }
    }

    res.json({
      localIp: primary,
      subnet,
      interfaces,
      devices: Array.from(merged.values()),
      scannedAt: new Date().toISOString(),
      scanDurationMs: Date.now() - started,
    });
  });

  app.post('/api/nas/browse', async (req: Request, res: Response) => {
    try {
      const { protocol, host, port, controlUrl, baseUrl, sharePath, name, username, password } = req.body || {};
      const nasName = String(name || host || 'Network NAS');

      if (protocol === 'local' || sharePath) {
        const targetDir = String(sharePath || '');
        if (!targetDir || !isAllowedLocalPath(targetDir)) {
          res.status(400).json({
            error: 'Directory path must be inside /Volumes, /mnt, /media, /srv, ~/Movies, ~/Videos, ~/Downloads, or ./media.',
          });
          return;
        }
        const items = scanDirectoryForMedia(path.resolve(targetDir), nasName);
        res.json({ items, nasName, protocol: 'local' });
        return;
      }

      if (protocol === 'dlna') {
        const targetControl = controlUrl || (baseUrl ? `${String(baseUrl).replace(/\/$/, '')}/ctl/ContentDir` : '');
        if (!targetControl || !isAllowedRemoteUrl(targetControl)) {
          res.status(400).json({ error: 'A valid DLNA ContentDirectory control URL is required.' });
          return;
        }
        const items = await browseDlnaServer(targetControl, nasName);
        res.json({ items, nasName, protocol: 'dlna' });
        return;
      }

      if (protocol === 'webdav') {
        const targetBase = baseUrl || (host ? `http://${host}:${port || 5005}/` : '');
        if (!targetBase || !isAllowedRemoteUrl(targetBase)) {
          res.status(400).json({ error: 'A valid WebDAV URL (e.g. http://192.168.1.50:5005/Movies) is required.' });
          return;
        }
        const items = await browseWebDavServer(targetBase, nasName, username, password);
        res.json({ items, nasName, protocol: 'webdav' });
        return;
      }

      res.status(400).json({
        error:
          'SMB shares on Linux/macOS/Fire TV should be mounted locally (/Volumes/Share or /mnt/nas) or exposed via DLNA/WebDAV on your NAS.',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to browse NAS share';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/art', async (req: Request, res: Response) => {
    const filePath = typeof req.query.path === 'string' ? req.query.path : '';
    const remoteUrl = typeof req.query.url === 'string' ? req.query.url : '';

    if (filePath) {
      const resolved = path.resolve(filePath);
      if (!isAllowedLocalPath(resolved) || !fs.existsSync(resolved)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', getMimeType(resolved));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      fs.createReadStream(resolved).pipe(res);
      return;
    }

    if (remoteUrl && isAllowedRemoteUrl(remoteUrl)) {
      try {
        const upstream = await fetch(remoteUrl);
        if (!upstream.ok || !upstream.body) {
          res.status(404).end();
          return;
        }
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
        Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream).pipe(res);
        return;
      } catch {
        res.status(404).end();
        return;
      }
    }

    res.status(400).end();
  });

  app.get('/api/subtitles', (req: Request, res: Response) => {
    const filePath = typeof req.query.path === 'string' ? req.query.path : '';
    if (!filePath) {
      res.status(400).end();
      return;
    }
    const resolved = path.resolve(filePath);
    if (!isAllowedLocalPath(resolved) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    const raw = fs.readFileSync(resolved, 'utf8');
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    if (resolved.toLowerCase().endsWith('.srt')) {
      // Convert SRT timestamps (00:00:01,500) to WebVTT (00:00:01.500)
      const vtt = 'WEBVTT\n\n' + raw.replace(/\r\n/g, '\n').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      res.send(vtt);
      return;
    }
    res.send(raw);
  });

  app.get('/api/stream', async (req: Request, res: Response) => {
    const filePath = typeof req.query.path === 'string' ? req.query.path : '';
    const remoteUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const authB64 = typeof req.query.auth === 'string' ? req.query.auth : '';

    if (filePath) {
      const resolved = path.resolve(filePath);
      if (!isAllowedLocalPath(resolved) || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Media file not found or outside allowed mount path.' });
        return;
      }
      const stat = fs.statSync(resolved);
      const total = stat.size;
      const mime = getMimeType(resolved);
      const range = req.headers.range;

      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (!match) {
          res.status(416).end();
          return;
        }
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : Math.min(start + 4 * 1024 * 1024 - 1, total - 1);
        if (start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': mime,
        });
        fs.createReadStream(resolved, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        'Content-Length': total,
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(resolved).pipe(res);
      return;
    }

    if (remoteUrl && isAllowedRemoteUrl(remoteUrl)) {
      try {
        const headers: Record<string, string> = {};
        if (req.headers.range) headers.Range = req.headers.range;
        if (authB64) headers.Authorization = `Basic ${authB64}`;

        const upstream = await fetch(remoteUrl, { headers });
        if (!upstream.body) {
          res.status(502).end();
          return;
        }
        res.status(upstream.status);
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
          const val = upstream.headers.get(h);
          if (val) res.setHeader(h, val);
        }
        Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream).pipe(res);
        return;
      } catch {
        res.status(502).json({ error: 'Unable to reach remote NAS stream.' });
        return;
      }
    }

    res.status(400).json({ error: 'Missing media path or stream URL.' });
  });

  function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j += 1) {
        const mask = -(crc & 1);
        crc = (crc >>> 1) ^ (0xedb88320 & mask);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function createZipArchive(entries: Array<{ name: string; content: string }>): Buffer {
    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBuf = Buffer.from(entry.name, 'utf8');
      const dataBuf = Buffer.from(entry.content, 'utf8');
      const crc = crc32(dataBuf);

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4);
      localHeader.writeUInt16LE(0x0800, 6);
      localHeader.writeUInt16LE(0, 8); // store
      localHeader.writeUInt16LE(0, 10);
      localHeader.writeUInt16LE(0, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(dataBuf.length, 18);
      localHeader.writeUInt32LE(dataBuf.length, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);

      localParts.push(localHeader, nameBuf, dataBuf);

      const centralHeader = Buffer.alloc(46);
      centralHeader.writeUInt32LE(0x02014b50, 0);
      centralHeader.writeUInt16LE(20, 4);
      centralHeader.writeUInt16LE(20, 6);
      centralHeader.writeUInt16LE(0x0800, 8);
      centralHeader.writeUInt16LE(0, 10);
      centralHeader.writeUInt16LE(0, 12);
      centralHeader.writeUInt16LE(0, 14);
      centralHeader.writeUInt32LE(crc, 16);
      centralHeader.writeUInt32LE(dataBuf.length, 20);
      centralHeader.writeUInt32LE(dataBuf.length, 24);
      centralHeader.writeUInt16LE(nameBuf.length, 28);
      centralHeader.writeUInt16LE(0, 30);
      centralHeader.writeUInt16LE(0, 32);
      centralHeader.writeUInt16LE(0, 34);
      centralHeader.writeUInt16LE(0, 36);
      centralHeader.writeUInt32LE(0, 38);
      centralHeader.writeUInt32LE(offset, 42);

      centralParts.push(centralHeader, nameBuf);
      offset += localHeader.length + nameBuf.length + dataBuf.length;
    }

    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDir, eocd]);
  }

  function buildFireTvProjectFiles(serverUrl: string, fireTvIp: string) {
    return [
      {
        path: 'app/src/main/AndroidManifest.xml',
        language: 'xml',
        content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />

    <uses-feature
        android:name="android.software.leanback"
        android:required="true" />
    <uses-feature
        android:name="android.hardware.touchscreen"
        android:required="false" />

    <application
        android:allowBackup="true"
        android:label="CineNAS"
        android:banner="@drawable/tv_banner"
        android:usesCleartextTraffic="true"
        android:hardwareAccelerated="true"
        android:theme="@android:style/Theme.NoTitleBar.Fullscreen">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:screenOrientation="landscape"
            android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
      },
      {
        path: 'app/src/main/java/com/cinenas/firetv/MainActivity.kt',
        language: 'kotlin',
        content: `package com.cinenas.firetv

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private val serverUrl = "${serverUrl}"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemUi()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()
            isFocusable = true
            isFocusableInTouchMode = true
        }

        setContentView(webView)
        webView.loadUrl(serverUrl)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            val jsKey = when (event.keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> "ArrowUp"
                KeyEvent.KEYCODE_DPAD_DOWN -> "ArrowDown"
                KeyEvent.KEYCODE_DPAD_LEFT -> "ArrowLeft"
                KeyEvent.KEYCODE_DPAD_RIGHT -> "ArrowRight"
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> "Enter"
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> " "
                KeyEvent.KEYCODE_BACK -> "Escape"
                else -> null
            }
            if (jsKey != null) {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new KeyboardEvent('keydown', { key: '$jsKey', bubbles: true }));",
                    null
                )
                if (event.keyCode == KeyEvent.KEYCODE_BACK) {
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun hideSystemUi() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        )
    }
}
`,
      },
      {
        path: 'app/src/main/res/drawable/tv_banner.xml',
        language: 'xml',
        content: `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="#0A0A0C" />
            <size android:width="320dp" android:height="180dp" />
        </shape>
    </item>
    <item android:left="28dp" android:top="28dp" android:right="252dp" android:bottom="28dp">
        <shape android:shape="rectangle">
            <solid android:color="#E50914" />
            <corners android:radius="8dp" />
        </shape>
    </item>
</layer-list>
`,
      },
      {
        path: 'app/build.gradle.kts',
        language: 'kotlin',
        content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.cinenas.firetv"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.cinenas.firetv"
        minSdk = 25
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}
`,
      },
      {
        path: 'build.gradle.kts',
        language: 'kotlin',
        content: `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`,
      },
      {
        path: 'settings.gradle.kts',
        language: 'kotlin',
        content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "CineNAS-FireTV"
include(":app")
`,
      },
      {
        path: 'gradle.properties',
        language: 'properties',
        content: `org.gradle.jvmargs=-Xmx1536m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
`,
      },
      {
        path: 'gradle/wrapper/gradle-wrapper.properties',
        language: 'properties',
        content: `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.7-bin.zip
networkTimeout=10000
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`,
      },
      {
        path: '.github/workflows/build-apk.yml',
        language: 'yaml',
        content: `name: Build Fire TV APK

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - uses: android-actions/setup-android@v3
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: 8.7
      - name: Build Debug APK
        run: gradle assembleDebug
      - uses: actions/upload-artifact@v4
        with:
          name: cinenas-firetv-apk
          path: app/build/outputs/apk/debug/app-debug.apk
`,
      },
      {
        path: 'build-and-install.sh',
        language: 'bash',
        content: `#!/usr/bin/env bash
set -e
FIRE_TV_IP="\${1:-${fireTvIp}}"

echo "Building debug APK..."
gradle assembleDebug

APK_PATH="app/build/outputs/apk/debug/app-debug.apk"
echo "Connecting to Fire TV Stick at $FIRE_TV_IP:5555..."
adb connect "$FIRE_TV_IP:5555"
adb install -r "$APK_PATH"
adb shell monkey -p com.cinenas.firetv -c android.intent.category.LEANBACK_LAUNCHER 1
`,
      },
      {
        path: 'README.txt',
        language: 'text',
        content: `CineNAS Fire TV Stick Android Wrapper
=====================================
Server URL: ${serverUrl}
Fire TV IP: ${fireTvIp}

Option 1: Build APK in Android Studio
1. Extract this ZIP into a folder and open that folder in Android Studio
   (you should see build.gradle.kts and settings.gradle.kts at the top level).
2. Wait for Gradle sync to finish, then click Build -> Build Bundle(s) / APK(s) -> Build APK(s).
3. Sideload over Wi-Fi:
   adb connect ${fireTvIp}:5555
   adb install -r app/build/outputs/apk/debug/app-debug.apk

Option 2: Build & Install from Terminal (Gradle + ADB installed)
   chmod +x build-and-install.sh
   ./build-and-install.sh ${fireTvIp}
`,
      },
    ];
  }

  app.get('/api/firetv/project', (req: Request, res: Response) => {
    const serverUrl = typeof req.query.serverUrl === 'string' && req.query.serverUrl.trim()
      ? req.query.serverUrl.trim()
      : 'http://192.168.1.50:3000';
    const fireTvIp = typeof req.query.fireTvIp === 'string' && req.query.fireTvIp.trim()
      ? req.query.fireTvIp.trim()
      : '192.168.1.42';

    const files = buildFireTvProjectFiles(serverUrl, fireTvIp);
    res.json({ serverUrl, fireTvIp, files });
  });

  app.get('/api/firetv/download-project', (req: Request, res: Response) => {
    const serverUrl = typeof req.query.serverUrl === 'string' && req.query.serverUrl.trim()
      ? req.query.serverUrl.trim()
      : 'http://192.168.1.50:3000';
    const fireTvIp = typeof req.query.fireTvIp === 'string' && req.query.fireTvIp.trim()
      ? req.query.fireTvIp.trim()
      : '192.168.1.42';

    const files = buildFireTvProjectFiles(serverUrl, fireTvIp);
    const zipBuffer = createZipArchive(
      files.map((f) => ({ name: f.path, content: f.content })),
    );

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="cinenas-firetv-android-project.zip"');
    res.setHeader('Content-Length', zipBuffer.length);
    res.send(zipBuffer);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineNAS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
