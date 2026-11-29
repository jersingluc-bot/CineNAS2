import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Maximize,
  Music,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MediaEpisode, MediaItem } from '../types/media';

interface VideoPlayerProps {
  item: MediaItem;
  episode?: MediaEpisode;
  startSeconds?: number;
  onClose: () => void;
  onProgressUpdate?: (itemId: string, seconds: number, percent: number) => void;
}

function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  item,
  episode,
  startSeconds = 0,
  onClose,
  onProgressUpdate,
}) => {
  const activeStreamUrl = episode?.streamUrl || item.streamUrl;
  const hasRealStream = Boolean(activeStreamUrl);
  const totalEstimated = episode?.durationSeconds || item.durationSeconds || 3600;

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(startSeconds);
  const [duration, setDuration] = useState(totalEstimated);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showControls, setShowControls] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);

  const displayTitle = episode
    ? `${item.title} — S${String(episode.season).padStart(2, '0')}E${String(episode.episode).padStart(2, '0')}: ${episode.title}`
    : item.title;

  const resetHideTimer = () => {
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setShowControls(false);
    }, 3500);
  };

  useEffect(() => {
    resetHideTimer();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  // Synthetic preview reel clock when playing a showcase item without a physical video URL
  useEffect(() => {
    if (hasRealStream || !isPlaying) return;
    const id = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + playbackRate;
        if (next >= duration) return 0;
        if (onProgressUpdate && Math.floor(next) % 5 === 0) {
          onProgressUpdate(item.id, next, Math.round((next / duration) * 100));
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasRealStream, isPlaying, playbackRate, duration, item.id, onProgressUpdate]);

  const togglePlay = () => {
    resetHideTimer();
    if (hasRealStream) {
      const mediaEl = item.kind === 'music' ? audioRef.current : videoRef.current;
      if (mediaEl) {
        if (mediaEl.paused) {
          mediaEl.play().catch(() => {});
          setIsPlaying(true);
        } else {
          mediaEl.pause();
          setIsPlaying(false);
        }
        return;
      }
    }
    setIsPlaying((p) => !p);
  };

  const seekBy = (delta: number) => {
    resetHideTimer();
    if (hasRealStream) {
      const mediaEl = item.kind === 'music' ? audioRef.current : videoRef.current;
      if (mediaEl) {
        const target = Math.max(0, Math.min(mediaEl.duration || duration, mediaEl.currentTime + delta));
        mediaEl.currentTime = target;
        setCurrentTime(target);
        return;
      }
    }
    setCurrentTime((prev) => Math.max(0, Math.min(duration, prev + delta)));
  };

  const seekTo = (value: number) => {
    resetHideTimer();
    if (hasRealStream) {
      const mediaEl = item.kind === 'music' ? audioRef.current : videoRef.current;
      if (mediaEl) {
        mediaEl.currentTime = value;
      }
    }
    setCurrentTime(value);
  };

  const toggleMute = () => {
    resetHideTimer();
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
    if (audioRef.current) audioRef.current.muted = next;
  };

  const cycleSpeed = () => {
    resetHideTimer();
    const speeds = [1, 1.25, 1.5, 2];
    const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
    setPlaybackRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Fire TV D-pad & remote shortcuts inside player
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        onClose();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        resetHideTimer();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={resetHideTimer}
      onClick={resetHideTimer}
      className="fixed inset-0 z-50 bg-black flex flex-col justify-between select-none"
    >
      {/* Media Surface */}
      {hasRealStream && item.kind !== 'music' ? (
        <video
          ref={videoRef}
          src={activeStreamUrl}
          autoPlay
          playsInline
          onClick={togglePlay}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (el.duration && Number.isFinite(el.duration)) setDuration(el.duration);
            if (startSeconds > 0) el.currentTime = startSeconds;
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            setCurrentTime(el.currentTime);
            if (onProgressUpdate && el.duration > 0 && Math.floor(el.currentTime) % 5 === 0) {
              onProgressUpdate(item.id, el.currentTime, Math.round((el.currentTime / el.duration) * 100));
            }
          }}
          onError={() =>
            setStreamError(
              'Browser cannot natively decode this container/codec (e.g. DTS/HEVC MKV). On Fire TV, use ExoPlayer/WebView hardware decode or transcode via Jellyfin/DLNA.',
            )
          }
          className="absolute inset-0 w-full h-full object-contain bg-black"
        >
          {item.subtitleUrl && (
            <track kind="subtitles" src={item.subtitleUrl} srcLang="en" label="English" default />
          )}
        </video>
      ) : hasRealStream && item.kind === 'music' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#141418] via-[#0A0A0C] to-black">
          <audio
            ref={audioRef}
            src={activeStreamUrl}
            autoPlay
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (el.duration && Number.isFinite(el.duration)) setDuration(el.duration);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          />
          <div className="w-28 h-28 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-6">
            <Music className="w-12 h-12 text-[#E50914]" />
          </div>
          <h2 className="text-3xl font-bold text-white">{displayTitle}</h2>
          <p className="text-sm text-zinc-400 mt-2">{item.nasName} · {item.container}</p>
        </div>
      ) : (
        /* Cinematic Preview Canvas for showcase titles without an attached NAS video file */
        <div
          onClick={togglePlay}
          className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black"
        >
          {item.backdropUrl && (
            <img
              src={item.backdropUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover transition-transform duration-[4000ms] ease-out ${
                isPlaying ? 'scale-105 opacity-75' : 'scale-100 opacity-50'
              }`}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/60" />
          <div className="relative z-10 max-w-xl text-center px-6">
            <p className="text-xs font-mono text-zinc-300 mb-2">
              {item.nasName} · {item.resolution} · {item.audioTrack}
            </p>
            <h2 className="text-3xl md:text-5xl font-extrabold text-white tracking-tight mb-3">
              {displayTitle}
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Showcase preview mode. Connect a NAS share in NAS Network or load a local video file from More Info to stream raw media.
            </p>
          </div>
        </div>
      )}

      {streamError && (
        <div className="relative z-20 m-auto max-w-lg rounded-xl bg-[#141418]/95 border border-white/15 p-6 text-center">
          <p className="text-base font-bold text-white mb-2">Playback Format Notice</p>
          <p className="text-sm text-zinc-300 mb-4">{streamError}</p>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-md bg-[#E50914] text-white text-sm font-semibold cursor-pointer"
          >
            Back to Library
          </button>
        </div>
      )}

      {/* Top OSD Bar */}
      <div
        className={`relative z-20 flex items-center justify-between px-6 md:px-10 py-6 bg-gradient-to-b from-black/85 to-transparent transition-opacity duration-200 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2.5 text-white hover:text-zinc-300 text-sm font-semibold cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Back to Browse</span>
        </button>

        <div className="text-right">
          <p className="text-sm md:text-base font-bold text-white">{displayTitle}</p>
          <p className="text-xs text-zinc-400">
            {item.nasName} · {item.resolution}
          </p>
        </div>
      </div>

      {/* Bottom OSD Controls */}
      <div
        className={`relative z-20 px-6 md:px-10 pb-8 pt-12 bg-gradient-to-t from-black/90 via-black/60 to-transparent transition-opacity duration-200 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Scrubber */}
        <div className="flex items-center gap-4 mb-4">
          <span className="text-xs font-mono tabular-nums text-zinc-300 w-14 text-right">
            {formatClock(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Seek timeline"
            min={0}
            max={Math.max(1, duration)}
            value={Math.min(duration, currentTime)}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="flex-1 h-1.5 accent-[#E50914] bg-white/25 rounded-lg cursor-pointer"
            style={{
              background: `linear-gradient(to right, #E50914 ${progressPct}%, rgba(255,255,255,0.22) ${progressPct}%)`,
            }}
          />
          <span className="text-xs font-mono tabular-nums text-zinc-400 w-14">
            {formatClock(duration)}
          </span>
        </div>

        {/* Transport buttons */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-11 h-11 rounded-full bg-white text-[#0A0A0C] flex items-center justify-center hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              className="p-2.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              className="p-2.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCw className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="p-2.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={cycleSpeed}
              className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-mono tabular-nums text-white transition-colors cursor-pointer"
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              className="p-2.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Maximize className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
