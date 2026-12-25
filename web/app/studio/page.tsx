'use client';

import dynamic from 'next/dynamic';
import { StudioLaunch } from '@studio/components/StartSplash';

const StudioApp = dynamic(() => import('@studio/App'), { ssr: false });

export default function StudioPage() {
  // Set by next.config.ts at build time: '1' when the engine routes go through the /gpu gateway.
  return <StudioLaunch Studio={StudioApp} gateway={process.env.CLIPPER_GATEWAY === '1'} />;
}
