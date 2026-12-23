import React from 'react';
import { Composition } from 'remotion';
import { KineticTitle, type KineticTitleProps } from './KineticTitle';
import { FacelessScene, type FacelessSceneProps } from './FacelessScene';
import { KineticCaptionCard, type KineticCaptionCardProps } from './KineticCaptionCard';

type SizedProps = {
  durationInFrames?: number;
  fps?: number;
  width?: number;
  height?: number;
};

const dynamicMetadata = ({ props }: { props: SizedProps }) => {
  const fps = Math.max(12, Math.min(60, Number(props.fps) || 30));
  const durationInFrames = Math.max(15, Number(props.durationInFrames) || fps * 3);
  const width = Math.max(320, Number(props.width) || 1080);
  const height = Math.max(320, Number(props.height) || 1920);
  return { durationInFrames, fps, width, height };
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition<KineticTitleProps>
        id="KineticTitle"
        component={KineticTitle}
        durationInFrames={90}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          title: 'CLIPEX STUDIO',
          subtitle: 'Autonomous Motion Graphics',
          badge: 'CLIPEX',
          accent: '#38BDF8',
          secondaryAccent: '#A855F7',
        }}
        calculateMetadata={dynamicMetadata}
      />
      <Composition<FacelessSceneProps>
        id="FacelessScene"
        component={FacelessScene}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          headline: 'Why Great Hooks Win Attention',
          body: 'Kinetic pacing, bold typography, and razor-sharp visual rhythm.',
          accent: '#FF6B2B',
          secondaryAccent: '#38BDF8',
          sceneIndex: 1,
          totalScenes: 3,
        }}
        calculateMetadata={dynamicMetadata}
      />
      <Composition<KineticCaptionCardProps>
        id="KineticCaptionCard"
        component={KineticCaptionCard}
        durationInFrames={90}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          title: 'KINETIC CAPTIONS',
          accent: '#38BDF8',
          highlightColor: '#FF6B2B',
        }}
        calculateMetadata={dynamicMetadata}
      />
    </>
  );
};
