import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MediaItem } from '../types/media';
import { MediaCard } from './MediaCard';

interface MediaRowProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  rowIndex: number;
  focusedRow: number | null;
  focusedCol: number | null;
  onSelect: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
}

export const MediaRow: React.FC<MediaRowProps> = ({
  title,
  subtitle,
  items,
  rowIndex,
  focusedRow,
  focusedCol,
  onSelect,
  onPlay,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusedRow !== rowIndex || focusedCol === null || !scrollerRef.current) return;
    const child = scrollerRef.current.children[focusedCol] as HTMLElement | undefined;
    if (child) {
      child.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [focusedRow, focusedCol, rowIndex]);

  if (items.length === 0) return null;

  const scrollByAmount = (direction: 'left' | 'right') => {
    if (!scrollerRef.current) return;
    const offset = direction === 'left' ? -620 : 620;
    scrollerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
  };

  return (
    <section className="relative py-4 group/row">
      <div className="flex items-baseline justify-between px-6 md:px-12 mb-3">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg md:text-xl font-bold tracking-tight text-white">{title}</h2>
          {subtitle && (
            <span className="text-xs text-zinc-400 font-medium">{subtitle}</span>
          )}
        </div>
        <span className="text-xs font-mono tabular-nums text-zinc-500">
          {items.length} {items.length === 1 ? 'title' : 'titles'}
        </span>
      </div>

      <div className="relative">
        <button
          type="button"
          aria-label={`Scroll ${title} left`}
          onClick={() => scrollByAmount('left')}
          className="hidden md:flex items-center justify-center absolute left-2 top-[38%] -translate-y-1/2 z-30 w-10 h-20 rounded-md bg-black/75 text-white opacity-0 group-hover/row:opacity-100 hover:bg-black/90 transition-opacity cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        <div
          ref={scrollerRef}
          className="flex items-start gap-4 overflow-x-auto no-scrollbar px-6 md:px-12 py-3 scroll-smooth"
        >
          {items.map((item, colIndex) => (
            <MediaCard
              key={item.id}
              item={item}
              onSelect={onSelect}
              onPlay={onPlay}
              isFocused={focusedRow === rowIndex && focusedCol === colIndex}
            />
          ))}
        </div>

        <button
          type="button"
          aria-label={`Scroll ${title} right`}
          onClick={() => scrollByAmount('right')}
          className="hidden md:flex items-center justify-center absolute right-2 top-[38%] -translate-y-1/2 z-30 w-10 h-20 rounded-md bg-black/75 text-white opacity-0 group-hover/row:opacity-100 hover:bg-black/90 transition-opacity cursor-pointer"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>
    </section>
  );
};
