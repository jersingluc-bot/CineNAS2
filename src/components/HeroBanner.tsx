import React, { useState } from 'react';
import { Info, Play } from 'lucide-react';
import { MediaItem } from '../types/media';

interface HeroBannerProps {
  item: MediaItem;
  onPlay: (item: MediaItem) => void;
  onMoreInfo: (item: MediaItem) => void;
  focusedKey?: string;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  item,
  onPlay,
  onMoreInfo,
  focusedKey,
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <section className="relative w-full h-[64vh] min-h-[460px] max-h-[760px] overflow-hidden select-none">
      {/* Backdrop Image or Styled Cinema Fallback */}
      {item.backdropUrl && !imgError ? (
        <img
          src={item.backdropUrl}
          alt={item.title}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-[#141418] to-[#0A0A0C]" />
      )}

      {/* Measured contrast scrims */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0C] via-[#0A0A0C]/45 to-black/30" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0C] via-[#0A0A0C]/70 to-transparent" />

      {/* Content Overlay */}
      <div className="relative z-10 h-full flex flex-col justify-end px-6 md:px-12 pb-14 max-w-3xl">
        <p className="text-xs font-medium text-zinc-300 tracking-wide mb-2">
          {item.nasName}
          <span aria-hidden="true" className="mx-2 text-zinc-500">·</span>
          {item.genre}
        </p>

        <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-white leading-[1.05] text-balance mb-3">
          {item.title}
        </h1>

        <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-300 font-medium mb-4 tabular-nums">
          <span>{item.year}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{item.resolution}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{item.container}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{item.duration}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{item.audioTrack}</span>
        </div>

        <p className="text-sm md:text-base text-zinc-200/90 leading-relaxed line-clamp-3 max-w-2xl mb-6">
          {item.synopsis}
        </p>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onPlay(item)}
            className={`inline-flex items-center gap-2.5 px-6 py-3 rounded-md bg-white text-[#0A0A0C] font-bold text-sm md:text-base hover:bg-zinc-200 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              focusedKey === 'hero-play' ? 'tv-focus-ring scale-105' : ''
            }`}
          >
            <Play className="w-5 h-5 fill-current" />
            <span>{item.progressPercent ? 'Resume' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={() => onMoreInfo(item)}
            className={`inline-flex items-center gap-2.5 px-6 py-3 rounded-md bg-zinc-800/85 hover:bg-zinc-700/90 text-white font-semibold text-sm md:text-base backdrop-blur-md transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              focusedKey === 'hero-info' ? 'tv-focus-ring scale-105' : ''
            }`}
          >
            <Info className="w-5 h-5" />
            <span>More Info</span>
          </button>
        </div>
      </div>
    </section>
  );
};
