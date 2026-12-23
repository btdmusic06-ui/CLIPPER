'use client';

import dynamic from 'next/dynamic';
import { StudioLaunch } from '@studio/components/StartSplash';

const StudioApp = dynamic(() => import('@studio/App'), { ssr: false });

export default function StudioPage() {
  return <StudioLaunch Studio={StudioApp} />;
}
