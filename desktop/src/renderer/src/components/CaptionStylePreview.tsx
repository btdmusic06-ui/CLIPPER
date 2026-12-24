import type { CSSProperties } from 'react';
import type { CaptionStyleId } from '../lib/format';

export interface CaptionStylePreviewProps {
  style: CaptionStyleId;
  accent?: string;
  highlight?: string;
  weight?: 'regular' | 'bold';
  fontSize?: number;
  words?: string[];
  activeIndex?: number;
  compact?: boolean;
  className?: string;
}

const DEFAULT_WORDS = ['STOP', 'SCROLLING', 'RIGHT', 'NOW'];

export function CaptionStylePreview({
  style,
  accent = '#ff5e1a',
  highlight,
  weight = 'bold',
  fontSize,
  words = DEFAULT_WORDS,
  activeIndex = 1,
  compact = false,
  className = '',
}: CaptionStylePreviewProps) {
  const hi = highlight || accent || '#ff5e1a';
  const safeWords = words.length ? words : DEFAULT_WORDS;
  const clampedActive = Math.max(0, Math.min(safeWords.length - 1, activeIndex));
  const isSentenceCase =
    style === 'clean' || style === 'cinema' || style === 'glass-pill' || style === 'editorial-serif';
  const isBold =
    weight === 'bold' ||
    style === 'bold' ||
    style === 'pop' ||
    style === 'bounce' ||
    style === 'viral-punch' ||
    style === 'brutalist';
  const computedSize = fontSize ?? (compact ? 13 : 18);

  const containerStyle: CSSProperties = {
    fontSize: computedSize,
    fontWeight: style === 'cinema' || style === 'editorial-serif' ? 600 : isBold ? 900 : 600,
    lineHeight: 1.18,
    letterSpacing:
      style === 'retro-vhs'
        ? '0.06em'
        : style === 'cinema' || style === 'editorial-serif'
          ? '0.01em'
          : isSentenceCase
            ? '-0.01em'
            : '-0.025em',
    textTransform: isSentenceCase ? 'none' : 'uppercase',
    fontFamily:
      style === 'editorial-serif'
        ? 'Georgia, "Times New Roman", serif'
        : style === 'retro-vhs'
          ? '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
          : undefined,
    ...(style === 'brutalist'
      ? { borderColor: hi, boxShadow: compact ? `2px 2px 0 ${hi}` : `3px 3px 0 ${hi}` }
      : {}),
  };

  const containerClass =
    style === 'clean'
      ? 'rounded-lg bg-black/65 px-2.5 py-1 backdrop-blur-sm'
      : style === 'glass-pill'
        ? 'rounded-full border border-white/15 bg-zinc-950/65 px-3 py-1 backdrop-blur-md shadow-lg'
        : style === 'retro-vhs'
          ? 'rounded-sm border border-white/10 bg-black/85 px-2 py-0.5'
          : style === 'brutalist'
            ? 'border-2 bg-black px-2 py-0.5'
            : '';

  return (
    <div
      data-true-color
      className={`inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-center select-none ${containerClass} ${className}`}
      style={containerStyle}
    >
      {safeWords.map((word, index) => {
        const isActive = index === clampedActive;
        const wordStyle: CSSProperties = {};
        let wordClass = 'transition-all duration-150';

        if (style === 'karaoke') {
          wordStyle.color = isActive ? hi : '#FFFFFF';
          wordStyle.textShadow = '0 2px 10px rgba(0,0,0,0.9)';
        } else if (style === 'pop') {
          wordStyle.color = isActive ? hi : '#FFFFFF';
          wordStyle.textShadow = '0 3px 12px rgba(0,0,0,0.95)';
          if (isActive) wordClass += ' animate-cap-pop';
        } else if (style === 'bounce') {
          wordStyle.color = isActive ? hi : '#F4F4F5';
          wordStyle.textShadow = '0 3px 10px rgba(0,0,0,0.92)';
          if (isActive) wordClass += ' animate-cap-bounce';
        } else if (style === 'box-highlight') {
          if (isActive) {
            wordStyle.backgroundColor = hi;
            wordStyle.color = '#09090B';
            wordClass += ' rounded-md px-1.5 py-0.5 shadow-md';
          } else {
            wordStyle.color = '#FFFFFF';
            wordStyle.textShadow = '0 2px 8px rgba(0,0,0,0.9)';
          }
        } else if (style === 'bold') {
          wordStyle.color = isActive ? hi : '#FFFFFF';
          wordStyle.textShadow =
            '-1.5px -1.5px 0 #000, 1.5px -1.5px 0 #000, -1.5px 1.5px 0 #000, 1.5px 1.5px 0 #000, 0 4px 12px rgba(0,0,0,0.85)';
        } else if (style === 'neon-glow') {
          wordStyle.color = isActive ? '#FFFFFF' : '#E4E4E7';
          wordStyle.textShadow = isActive
            ? `0 0 6px ${hi}, 0 0 14px ${hi}, 0 0 24px ${hi}, 0 2px 4px rgba(0,0,0,0.95)`
            : '0 2px 8px rgba(0,0,0,0.9)';
        } else if (style === 'cinema') {
          wordStyle.color = isActive ? hi : '#FAFAFA';
          wordStyle.textShadow = '0 2px 10px rgba(0,0,0,0.95), 0 4px 18px rgba(0,0,0,0.85)';
        } else if (style === 'viral-punch') {
          wordStyle.color = isActive ? hi : '#FFFFFF';
          wordStyle.textShadow =
            '-1.5px -1.5px 0 #000, 1.5px -1.5px 0 #000, -1.5px 1.5px 0 #000, 1.5px 1.5px 0 #000, 0 4px 0 #000';
          if (isActive) wordClass += ' animate-cap-punch';
        } else if (style === 'glass-pill') {
          wordStyle.color = isActive ? hi : '#F4F4F5';
          wordStyle.textShadow = isActive ? `0 0 10px ${hi}66` : '0 1px 3px rgba(0,0,0,0.6)';
        } else if (style === 'editorial-serif') {
          wordStyle.color = isActive ? hi : '#FAFAFA';
          wordStyle.fontStyle = isActive ? 'italic' : 'normal';
          wordStyle.textShadow = '0 2px 10px rgba(0,0,0,0.9)';
        } else if (style === 'retro-vhs') {
          wordStyle.color = isActive ? hi : '#E4E4E7';
          wordStyle.textShadow = isActive
            ? '-1px 0 rgba(255,0,80,0.6), 1px 0 rgba(0,240,255,0.6), 0 1px 4px rgba(0,0,0,0.95)'
            : '0 1px 3px rgba(0,0,0,0.9)';
        } else if (style === 'brutalist') {
          if (isActive) {
            wordStyle.backgroundColor = hi;
            wordStyle.color = '#09090B';
            wordClass += ' px-1';
          } else {
            wordStyle.color = '#FFFFFF';
          }
        } else if (style === 'underline-accent') {
          wordStyle.color = isActive ? hi : '#FFFFFF';
          wordStyle.textShadow = '0 2px 8px rgba(0,0,0,0.9)';
          if (isActive) {
            wordStyle.borderBottom = `${compact ? 2 : 3}px solid ${hi}`;
            wordStyle.paddingBottom = '1px';
          }
        } else {
          wordStyle.color = isActive ? hi : '#F4F4F5';
          wordStyle.textShadow = '0 1px 4px rgba(0,0,0,0.75)';
        }

        return (
          <span key={`${word}-${index}`} className={wordClass} style={wordStyle}>
            {word}
          </span>
        );
      })}
    </div>
  );
}
