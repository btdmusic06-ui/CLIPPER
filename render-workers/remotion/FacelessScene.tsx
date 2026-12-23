import React from 'react';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export interface FacelessSceneProps {
  headline?: string;
  body?: string;
  accent?: string;
  secondaryAccent?: string;
  sceneIndex?: number;
  totalScenes?: number;
  backgroundImage?: string;
  backgroundVideo?: string;
  durationInFrames?: number;
  fps?: number;
  width?: number;
  height?: number;
}

export const FacelessScene: React.FC<FacelessSceneProps> = ({
  headline = 'Why Great Hooks Win Attention',
  body = 'Kinetic pacing, bold typography, and razor-sharp visual rhythm keep viewers watching to the last frame.',
  accent = '#FF6B2B',
  secondaryAccent = '#38BDF8',
  sceneIndex = 1,
  totalScenes = 1,
  backgroundImage,
  backgroundVideo,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const baseScale = Math.min(width, height) / 1080;
  const isPortrait = height > width;

  const enter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 150, mass: 0.75 },
  });
  const bodyEnter = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 18, stiffness: 130, mass: 0.8 },
  });

  const progressPct = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const bgScale = interpolate(frame, [0, durationInFrames], [1.0, 1.09], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const gradAngle = interpolate(frame, [0, durationInFrames], [125, 165]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#060913',
        fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, sans-serif',
        overflow: 'hidden',
      }}
    >
      {/* Background media or animated gradient */}
      {backgroundVideo ? (
        <OffthreadVideo
          src={backgroundVideo}
          muted
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${bgScale})`,
          }}
        />
      ) : backgroundImage ? (
        <Img
          src={backgroundImage}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${bgScale})`,
          }}
        />
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(${gradAngle}deg, #070B19 0%, #111936 48%, #090D1C 100%)`,
          }}
        />
      )}

      {/* Readability scrim & color glow */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(circle at 20% 20%, ${accent}33 0%, transparent 55%), radial-gradient(circle at 80% 80%, ${secondaryAccent}33 0%, transparent 55%), linear-gradient(180deg, rgba(5,8,20,0.45) 0%, rgba(5,8,20,0.78) 100%)`,
        }}
      />

      {/* Scene pill */}
      <div
        style={{
          position: 'absolute',
          top: Math.round(64 * baseScale),
          left: Math.round(64 * baseScale),
          right: Math.round(64 * baseScale),
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            padding: `${Math.round(10 * baseScale)}px ${Math.round(22 * baseScale)}px`,
            borderRadius: 999,
            backgroundColor: 'rgba(15, 23, 42, 0.78)',
            border: `1.5px solid ${accent}88`,
            color: '#F8FAFC',
            fontSize: Math.round(22 * baseScale),
            fontWeight: 700,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
          }}
        >
          SCENE {sceneIndex} / {Math.max(1, totalScenes)}
        </div>
        <div
          style={{
            width: Math.round(14 * baseScale),
            height: Math.round(14 * baseScale),
            borderRadius: '50%',
            backgroundColor: accent,
            boxShadow: `0 0 24px ${accent}`,
          }}
        />
      </div>

      {/* Main kinetic card */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: `0 ${Math.round(80 * baseScale)}px`,
          gap: Math.round(28 * baseScale),
        }}
      >
        <div
          style={{
            width: Math.round(96 * baseScale),
            height: Math.max(5, Math.round(8 * baseScale)),
            borderRadius: 999,
            background: `linear-gradient(90deg, ${accent}, ${secondaryAccent})`,
            transform: `scaleX(${enter})`,
            transformOrigin: 'left center',
          }}
        />
        <h2
          style={{
            margin: 0,
            color: '#FFFFFF',
            fontSize: Math.round((isPortrait ? 74 : 84) * baseScale),
            fontWeight: 900,
            lineHeight: 1.08,
            letterSpacing: '-0.025em',
            transform: `translateY(${interpolate(enter, [0, 1], [40, 0])}px)`,
            opacity: enter,
            textShadow: '0 12px 36px rgba(0,0,0,0.55)',
          }}
        >
          {headline}
        </h2>
        {body ? (
          <p
            style={{
              margin: 0,
              color: '#E2E8F0',
              fontSize: Math.round((isPortrait ? 38 : 36) * baseScale),
              fontWeight: 500,
              lineHeight: 1.4,
              maxWidth: isPortrait ? '100%' : '78%',
              transform: `translateY(${interpolate(bodyEnter, [0, 1], [26, 0])}px)`,
              opacity: bodyEnter,
            }}
          >
            {body}
          </p>
        ) : null}
      </div>

      {/* Bottom progress bar */}
      <div
        style={{
          position: 'absolute',
          left: Math.round(64 * baseScale),
          right: Math.round(64 * baseScale),
          bottom: Math.round(56 * baseScale),
          height: Math.max(6, Math.round(10 * baseScale)),
          borderRadius: 999,
          backgroundColor: 'rgba(255,255,255,0.14)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            borderRadius: 999,
            background: `linear-gradient(90deg, ${secondaryAccent}, ${accent})`,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
