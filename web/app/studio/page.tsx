'use client';

import dynamic from 'next/dynamic';

const StudioApp = dynamic(() => import('@studio/App'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen grid place-items-center bg-[#0a0a0b] text-zinc-400">
      <p className="font-mono text-xs tracking-[0.2em] uppercase">Loading CLIPPER Studio</p>
    </div>
  ),
});

export default function StudioPage() {
  return <StudioApp />;
}
