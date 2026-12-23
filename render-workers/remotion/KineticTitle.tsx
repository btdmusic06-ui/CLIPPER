import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export interface KineticTitleProps {
  title?: string;
  subtitle?: string;
  badge?: string;
  accent?: string;
  secondaryAccent?: string;
  bgColor?: string;
  durationInFrames?: number;
  fps?: number;
  width?: number;
  height?: number;
}

export const KineticTitle: React.FC<KineticTitleProps> = ({
  title = 'CLIPEX STUDIO',
  subtitle = 'Autonomous Motion Graphics',
  badge = 'CLIPEX',
  accent = '#38BDF8',
  secondaryAccent = '#A855F7',
  bgColor = '#050816',
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();

  const isPortrait = height > width;
  const baseScale = Math.min(width, height) / 1080;

  const badgeSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 180, mass: 0.7 },
  });
  const titleSpring = spring({
    frame: Math.max(0, frame - 5),
    fps,
    config: { damping: 14, stiffness: 140, mass: 0.8 },
  });
  const subSpring = spring({
    frame: Math.max(0, frame - 12),
    fps,
    config: { damping: 18, stiffness: 130, mass: 0.8 },
  });

  const exitStart = Math.max(10, durationInFrames - Math.round(fps * 0.35));
  const exitOpacity = interpolate(frame, [exitStart, durationInFrames - 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const orbDriftX = interpolate(frame, [0, durationInFrames], [-60, 60]);
  const orbDriftY = interpolate(frame, [0, durationInFrames], [40, -40]);
  const barWidth = interpolate(frame, [6, Math.min(durationInFrames - 4, Math.round(fps * 1.1))], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bgColor,
        fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, sans-serif',
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center',
        opacity: exitOpacity,
      }}
    >
      {/* Ambient kinetic orbs */}
      <div
        style={{
          position: 'absolute',
          width: width * 0.75,
          height: width * 0.75,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${accent}44 0%, transparent 70%)`,
          transform: `translate(${-width * 0.25 + orbDriftX}px, ${-height * 0.2 + orbDriftY}px)`,
          filter: 'blur(40px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: width * 0.7,
          height: width * 0.7,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${secondaryAccent}40 0%, transparent 70%)`,
          transform: `translate(${width * 0.28 - orbDriftX}px, ${height * 0.22 - orbDriftY}px)`,
          filter: 'blur(48px)',
        }}
      />
      {/* Subtle geometric grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: `${Math.round(64 * baseScale)}px ${Math.round(64 * baseScale)}px`,
        }}
      />

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '84%',
          maxWidth: isPortrait ? 920 : 1480,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: Math.round(24 * baseScale),
        }}
      >
        {badge ? (
          <div
            style={{
              padding: `${Math.round(10 * baseScale)}px ${Math.round(26 * baseScale)}px`,
              borderRadius: 999,
              border: `2px solid ${accent}88`,
              backgroundColor: `${accent}1a`,
              color: accent,
              fontSize: Math.round(24 * baseScale),
              fontWeight: 700,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              transform: `translateY(${interpolate(badgeSpring, [0, 1], [24, 0])}px) scale(${interpolate(badgeSpring, [0, 1], [0.9, 1])})`,
              opacity: badgeSpring,
            }}
          >
            {badge}
          </div>
        ) : null}

        <h1
          style={{
            margin: 0,
            color: '#F8FAFC',
            fontSize: Math.round((isPortrait ? 86 : 96) * baseScale),
            fontWeight: 900,
            lineHeight: 1.04,
            letterSpacing: '-0.03em',
            transform: `translateY(${interpolate(titleSpring, [0, 1], [48, 0])}px)`,
            opacity: titleSpring,
            textShadow: '0 18px 48px rgba(0,0,0,0.45)',
          }}
        >
          {title}
        </h1>

        <div
          style={{
            width: `${Math.round(240 * baseScale)}px`,
            height: Math.max(4, Math.round(6 * baseScale)),
            borderRadius: 999,
            background: 'rgba(255,255,255,0.12)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${barWidth}%`,
              height: '100%',
              background: `linear-gradient(90deg, ${accent}, #FF6B2B, ${secondaryAccent})`,
            }}
          />
        </div>

        {subtitle ? (
          <p
            style={{
              margin: 0,
              color: '#CBD5E1',
              fontSize: Math.round((isPortrait ? 36 : 38) * baseScale),
              fontWeight: 500,
              lineHeight: 1.35,
              maxWidth: '88%',
              transform: `translateY(${interpolate(subSpring, [0, 1], [28, 0])}px)`,
              opacity: subSpring,
            }}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
