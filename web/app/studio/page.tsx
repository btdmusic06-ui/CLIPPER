'use client';

import dynamic from 'next/dynamic';
import { StartSplash } from '@studio/components/StartSplash';

const StudioApp = dynamic(() => import('@studio/App'), {
  ssr: false,
  loading: () => (
    <StartSplash hold />
  ),
});

export default function StudioPage() {
  return (
    <>
      <StudioApp />
      <StartSplash />
    </>
  );
}
