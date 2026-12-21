'use client';

import type { Media } from '../../lib/catalog';
import { useReducedMotion } from '../useReducedMotion';

export function FeatureVideo({
  media,
  className = '',
  aspect = 'video',
  caption,
  captionStyle = 'default',
  captionPosition = 'bottom',
  captionAccent = '#a3e635',
  objectClass = 'object-cover',
  label,
  specBadge,
}: {
  media: Media;
  className?: string;
  aspect?: 'video' | 'vertical' | 'square' | 'none';
  caption?: string;
  captionStyle?: 'default' | 'karaoke' | 'clean' | 'bold';
  captionPosition?: 'bottom' | 'center';
  captionAccent?: string;
  objectClass?: string;
  label?: string;
  specBadge?: string;
}) {
  const reduced = useReducedMotion();
  const aspectClass =
    aspect === 'vertical'
      ? 'aspect-[9/16]'
      : aspect === 'square'
        ? 'aspect-square'
        : aspect === 'video'
          ? 'aspect-video'
          : '';

  const words = caption ? caption.split(' ') : [];

  return (
    <div className={['relative overflow-hidden bg-black', aspectClass, className].filter(Boolean).join(' ')}>
      <video
        src={media.video}
        poster={media.poster}
        autoPlay={!reduced}
        muted
        loop
        playsInline
        preload="metadata"
        className={['w-full h-full', objectClass].join(' ')}
      />
      {label || specBadge ? (
        <div className="absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-start gap-1.5 pointer-events-none">
          {label ? (
            <span className="inline-flex max-w-full rounded-full border border-white/15 bg-black/75 backdrop-blur-md px-2 py-0.5 text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-200 whitespace-normal break-words leading-snug">
              {label}
            </span>
          ) : null}
          {specBadge ? (
            <span className="inline-flex max-w-full rounded-full border border-cyan-400/30 bg-black/80 backdrop-blur-md px-2 py-0.5 text-[10px] font-mono text-cyan-300 whitespace-normal break-words leading-snug">
              {specBadge}
            </span>
          ) : null}
        </div>
      ) : null}
      {caption ? (
        <div
          className={[
            'absolute inset-x-3 text-center pointer-events-none',
            captionPosition === 'center' ? 'top-1/2 -translate-y-1/2' : 'bottom-4',
          ].join(' ')}
        >
          {captionStyle === 'karaoke' ? (
            <span className="inline-flex flex-wrap justify-center gap-1.5 rounded-lg bg-black/70 backdrop-blur-sm px-3 py-1.5 text-[13px] sm:text-[15px] font-extrabold uppercase tracking-tight text-white shadow-lg">
              {words.map((w, i) => (
                <span
                  key={w + i}
                  style={i === Math.min(1, words.length - 1) ? { color: captionAccent } : undefined}
                >
                  {w}
                </span>
              ))}
            </span>
          ) : captionStyle === 'clean' ? (
            <span className="inline-block rounded-md bg-black/65 px-3 py-1 text-[12px] sm:text-[13px] font-medium tracking-normal text-zinc-100">
              {caption}
            </span>
          ) : captionStyle === 'bold' ? (
            <span
              className="inline-block rounded-md px-3 py-1 text-[14px] sm:text-[17px] font-black uppercase tracking-tight text-black shadow-lg"
              style={{ backgroundColor: captionAccent }}
            >
              {caption}
            </span>
          ) : (
            <span className="inline-block rounded-md bg-black/60 backdrop-blur-sm px-2.5 py-1 text-[11px] sm:text-[12px] font-extrabold uppercase tracking-tight text-white">
              {caption}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
