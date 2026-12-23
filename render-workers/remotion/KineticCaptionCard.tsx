import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

export interface KineticCaptionCardProps {
  title?: string;
  words?: TimedWord[];
  accent?: string;
  highlightColor?: string;
  bgColor?: string;
  durationInFrames?: number;
  fps?: number;
  width?: number;
  height?: number;
}

const DEFAULT_WORDS: TimedWord[] = [
  { text: 'Build', start: 0.0, end: 0.35 },
  { text: 'faster', start: 0.35, end: 0.7 },
  { text: 'with', start: 0.7, end: 1.0 },
  { text: 'CLIPEX', start: 1.0, end: 1.45 },
  { text: 'motion.', start: 1.45, end: 2.0 },
];

export const KineticCaptionCard: React.FC<KineticCaptionCardProps> = ({
  title = 'KINETIC CAPTIONS',
  words = DEFAULT_WORDS,
  accent = '#38BDF8',
  highlightColor = '#FF6B2B',
  bgColor = '#070B14',
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const currentSec = frame / fps;
  const baseScale = Math.min(width, height) / 1080;

  const list = words && words.length > 0 ? words : DEFAULT_WORDS;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bgColor,
        fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, sans-serif',
        justifyContent: 'center',
        alignItems: 'center',
        padding: Math.round(72 * baseScale),
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(circle at 50% 30%, ${accent}24 0%, transparent 60%), radial-gradient(circle at 50% 80%, #A855F724 0%, transparent 60%)`,
        }}
      />

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '100%',
          maxWidth: 1400,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: Math.round(36 * baseScale),
        }}
      >
        {title ? (
          <div
            style={{
              color: accent,
              fontSize: Math.round(26 * baseScale),
              fontWeight: 800,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
            }}
          >
            {title}
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: `${Math.round(18 * baseScale)}px ${Math.round(22 * baseScale)}px`,
          }}
        >
          {list.map((w, idx) => {
            const isActive = currentSec >= w.start && currentSec < w.end;
            const isPast = currentSec >= w.end;
            const pop = spring({
              frame: Math.max(0, frame - Math.round(w.start * fps)),
              fps,
              config: { damping: 14, stiffness: 220, mass: 0.6 },
            });
            const scale = isActive ? interpolate(pop, [0, 1], [0.92, 1.12]) : 1.0;

            return (
              <span
                key={`${idx}-${w.text}`}
                style={{
                  display: 'inline-block',
                  padding: `${Math.round(10 * baseScale)}px ${Math.round(20 * baseScale)}px`,
                  borderRadius: Math.round(16 * baseScale),
                  fontSize: Math.round(64 * baseScale),
                  fontWeight: 900,
                  lineHeight: 1.1,
                  color: isActive ? '#050816' : isPast ? '#F8FAFC' : 'rgba(248,250,252,0.42)',
                  backgroundColor: isActive ? highlightColor : 'transparent',
                  transform: `scale(${scale})`,
                  boxShadow: isActive ? `0 12px 32px ${highlightColor}55` : 'none',
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
