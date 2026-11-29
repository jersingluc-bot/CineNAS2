import React, { useEffect, useState } from 'react';
import { FolderOpen, Play, RotateCcw, X } from 'lucide-react';
import { MediaEpisode, MediaItem } from '../types/media';

interface MediaDetailModalProps {
  item: MediaItem;
  onClose: () => void;
  onPlay: (item: MediaItem, startSeconds?: number, episode?: MediaEpisode) => void;
  onAttachLocalFile?: (itemId: string, file: File) => void;
}

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
  item,
  onClose,
  onPlay,
  onAttachLocalFile,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 md:p-8 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-xl overflow-hidden bg-[#141418] border border-white/10 shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          type="button"
          aria-label="Close details"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-white"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Backdrop header */}
        <div className="relative h-64 sm:h-80 w-full bg-[#101014]">
          {item.backdropUrl && !imgError ? (
            <img
              src={item.backdropUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-[#141418]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#141418] via-[#141418]/45 to-transparent" />

          <div className="absolute left-6 right-6 bottom-6">
            <p className="text-xs font-medium text-zinc-300 mb-1.5">
              {item.nasName}
              <span aria-hidden="true" className="mx-2 text-zinc-500">·</span>
              {item.genre}
            </p>
            <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
              {item.title}
            </h2>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onPlay(item, item.resumeSeconds || 0)}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md bg-white text-[#0A0A0C] font-bold text-sm hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{item.resumeSeconds ? 'Resume Playback' : 'Play Now'}</span>
            </button>

            {item.resumeSeconds && item.resumeSeconds > 0 ? (
              <button
                type="button"
                onClick={() => onPlay(item, 0)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-white font-medium text-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Start Over</span>
              </button>
            ) : null}

            {item.isDemoShowcase && onAttachLocalFile && (
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 font-medium text-sm transition-colors cursor-pointer">
                <FolderOpen className="w-4 h-4" />
                <span>Load Local Video File</span>
                <input
                  type="file"
                  accept="video/*,audio/*,.mkv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onAttachLocalFile(item.id, file);
                  }}
                />
              </label>
            )}
          </div>

          <p className="text-sm md:text-base text-zinc-200 leading-relaxed">
            {item.synopsis}
          </p>

          {/* Technical NAS Stream Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/10 text-xs">
            <div>
              <p className="text-zinc-500 mb-1">Video Format</p>
              <p className="text-white font-medium tabular-nums">
                {item.resolution} · {item.codec}
              </p>
            </div>
            <div>
              <p className="text-zinc-500 mb-1">Audio & Container</p>
              <p className="text-white font-medium">
                {item.audioTrack} · {item.container}
              </p>
            </div>
            <div>
              <p className="text-zinc-500 mb-1">File Size</p>
              <p className="text-white font-medium tabular-nums">{item.fileSize}</p>
            </div>
            <div>
              <p className="text-zinc-500 mb-1">Network Source</p>
              <p className="text-white font-medium truncate">{item.nasProtocol.toUpperCase()}</p>
            </div>
          </div>

          <div className="pt-2 text-xs font-mono text-zinc-400 break-all">
            {item.filePath}
          </div>

          {/* Series Episodes List */}
          {item.episodes && item.episodes.length > 0 && (
            <div className="pt-4 border-t border-white/10 space-y-3">
              <h3 className="text-base font-bold text-white">Episodes</h3>
              <div className="divide-y divide-white/10">
                {item.episodes.map((ep) => (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => onPlay(item, 0, ep)}
                    className="w-full flex items-center justify-between gap-4 py-3 px-3 rounded-lg hover:bg-white/5 text-left transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span className="text-sm font-mono tabular-nums text-zinc-500 w-12 shrink-0">
                        S{String(ep.season).padStart(2, '0')}E{String(ep.episode).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white group-hover:text-[#E50914] transition-colors truncate">
                          {ep.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">{ep.synopsis}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono tabular-nums text-zinc-400">
                        {ep.duration}
                      </span>
                      <Play className="w-4 h-4 text-zinc-300 group-hover:text-white" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
