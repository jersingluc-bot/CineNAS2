import React, { useState } from 'react';
import { Film, Music, Play } from 'lucide-react';
import { MediaItem } from '../types/media';

interface MediaCardProps {
  item: MediaItem;
  onSelect: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  isFocused?: boolean;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  onSelect,
  onPlay,
  isFocused = false,
}) => {
  const [imgError, setImgError] = useState(false);
  const hasImage = Boolean(item.thumbnailUrl) && !imgError;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={`group relative flex-none w-[240px] sm:w-[270px] md:w-[296px] text-left cursor-pointer transition-transform duration-200 focus:outline-none ${
        isFocused ? 'scale-[1.06] z-20' : 'hover:scale-[1.04] hover:z-20'
      }`}
    >
      {/* 16:9 / 4:3 Cover Art Thumbnail Container */}
      <div
        className={`relative aspect-[16/10] w-full overflow-hidden rounded-lg bg-[#16161B] transition-shadow duration-200 ${
          isFocused
            ? 'tv-focus-ring'
            : 'ring-1 ring-white/10 group-hover:ring-white/40 group-hover:shadow-2xl'
        }`}
      >
        {hasImage ? (
          <img
            src={item.thumbnailUrl}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col justify-between p-4 bg-gradient-to-br from-[#1B1B22] via-[#121216] to-[#0B0B0E]">
            <div className="flex items-center justify-between text-zinc-500">
              {item.kind === 'music' ? (
                <Music className="w-5 h-5 text-zinc-400" />
              ) : (
                <Film className="w-5 h-5 text-zinc-400" />
              )}
              <span className="text-[11px] font-mono text-zinc-400">{item.container}</span>
            </div>
            <div>
              <p className="text-base font-bold text-white leading-snug line-clamp-2">
                {item.title}
              </p>
              <p className="text-xs text-zinc-400 mt-1 truncate">{item.nasName}</p>
            </div>
          </div>
        )}

        {/* Measured bottom scrim for thumbnail legibility */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />

        {/* Quick Play Overlay Action */}
        <button
          type="button"
          aria-label={`Play ${item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onPlay(item);
          }}
          className={`absolute right-3 bottom-3 w-9 h-9 rounded-full bg-white text-[#0A0A0C] flex items-center justify-center shadow-lg transition-all duration-150 cursor-pointer ${
            isFocused
              ? 'opacity-100 scale-100'
              : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
          }`}
        >
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </button>

        {/* Resume playback bar */}
        {typeof item.progressPercent === 'number' && item.progressPercent > 0 && (
          <div className="absolute left-0 right-0 bottom-0 h-1 bg-white/20">
            <div
              className="h-full bg-[#E50914]"
              style={{ width: `${Math.min(100, Math.max(4, item.progressPercent))}%` }}
            />
          </div>
        )}
      </div>

      {/* Clean unboxed metadata below thumbnail */}
      <div className="mt-2.5 px-0.5">
        <h3 className="text-sm font-semibold text-white truncate">{item.title}</h3>
        <div className="flex items-center gap-1.5 text-xs text-zinc-400 mt-0.5 truncate tabular-nums">
          <span>{item.year}</span>
          <span aria-hidden="true">·</span>
          <span>{item.resolution}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{item.nasName}</span>
        </div>
      </div>
    </div>
  );
};
