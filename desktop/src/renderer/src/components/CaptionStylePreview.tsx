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
  accent = '#A3E635',
  highlight,
  weight = 'bold',
  fontSize,
  words = DEFAULT_WORDS,
  activeIndex = 1,
  compact = false,
  className = '',
}: CaptionStylePreviewProps) {
  const hi = highlight || accent || '#A3E635';
  const safeWords = words.length ? words : DEFAULT_WORDS;
  const clampedActive = Math.max(0, Math.min(safeWords.length - 1, activeIndex));
  const isBold = weight === 'bold' || style === 'bold' || style === 'pop' || style === 'bounce';
  const computedSize = fontSize ?? (compact ? 13 : 18);

  const containerStyle: CSSProperties = {
    fontSize: computedSize,
    fontWeight: isBold ? 900 : 600,
    lineHeight: 1.18,
    letterSpacing: style === 'clean' ? '-0.01em' : '-0.025em',
    textTransform: style === 'clean' ? 'none' : 'uppercase',
  };

  return (
    <div
      className={`inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-center select-none ${style === 'clean' ? 'rounded-lg bg-black/65 px-2.5 py-1 backdrop-blur-sm' : ''} ${className}`}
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
