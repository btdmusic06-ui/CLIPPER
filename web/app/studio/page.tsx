'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StudioLaunch } from '@studio/components/StartSplash';
import { PhoneQrSignIn } from '../components/PhoneQrSignIn';
import { takePairReturn } from '../lib/qrSignIn';

const Workspace = dynamic(() => import('./workspace/Workspace'), {
  ssr: false,
  loading: () => <div role="status" className="p-6">Opening editor…</div>,
});

const StudioApp = dynamic(async () => {
  const { default: Studio } = await import('@studio/App');
  return function WebStudio(props: React.ComponentProps<typeof Studio>) {
    return <Studio {...props} Editor={Workspace} />;
  };
}, { ssr: false });

export default function StudioPage() {
  const [checked, setChecked] = useState(false);
  const redirecting = useRef(false);
  useEffect(() => {
    // The existing provider callback goes to Studio; return only to a short-lived,
    // validated public pairing path from the initiating phone tab. This never approves it.
    if (redirecting.current) return;
    const pair = takePairReturn();
    if (pair) { redirecting.current = true; window.location.replace(pair); return; }
    setChecked(true);
  }, []);
  const renderPhoneSignIn = useCallback((onSignedIn: () => Promise<void>) => <PhoneQrSignIn onSignedIn={onSignedIn} />, []);
  if (!checked) return null;
  // Set by next.config.ts at build time: '1' when the engine routes go through the /gpu gateway.
  const gateway = process.env.CLIPPER_GATEWAY === '1';
  return <StudioLaunch Studio={StudioApp} gateway={gateway} renderPhoneSignIn={gateway ? undefined : renderPhoneSignIn} />;
}
