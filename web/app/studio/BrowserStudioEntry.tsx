'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StudioLaunch } from '@studio/components/StartSplash';
import { PhoneQrSignIn } from '../components/PhoneQrSignIn';
import { takePairReturn } from '../lib/qrSignIn';
import { checkBrowserEngine, type BrowserEngineAvailability } from '../lib/browserEngineAvailability';
import { BrowserEngineNotice } from './BrowserEngineNotice';

const StudioApp = dynamic(() => import('@studio/App'), { ssr: false });
// Set by next.config.ts at build time: '1' when engine routes use the approved-account /gpu gateway.
const gateway = process.env.CLIPPER_GATEWAY === '1';

export function BrowserStudioEntry() {
  const [checked, setChecked] = useState(false);
  const redirecting = useRef(false);
  const [availability, setAvailability] = useState<BrowserEngineAvailability | 'checking'>('checking');
  const [attempt, setAttempt] = useState(0);
  const [continueToStudio, setContinueToStudio] = useState(false);
  useEffect(() => {
    // The existing provider callback goes to Studio; return only to a short-lived,
    // validated public pairing path from the initiating phone tab. This never approves it.
    if (redirecting.current) return;
    const pair = takePairReturn();
    if (pair) { redirecting.current = true; window.location.replace(pair); return; }
    setChecked(true);
  }, []);

  useEffect(() => {
    // The existing gateway has its own approved-account availability/sign-in
    // handling. Avoid adding an extra unauthenticated queue request there.
    if (!checked || gateway || continueToStudio) return;
    const controller = new AbortController();
    void checkBrowserEngine(fetch, 5000, controller.signal).then((status) => {
      if (!controller.signal.aborted) setAvailability(status);
    });
    return () => controller.abort();
  }, [checked, attempt, continueToStudio]);

  const renderPhoneSignIn = useCallback((onSignedIn: () => Promise<void>) => <PhoneQrSignIn onSignedIn={onSignedIn} />, []);
  if (!checked) return null;
  if (!gateway && !continueToStudio && (availability === 'checking' || availability === 'unavailable')) {
    return (
      <BrowserEngineNotice
        checking={availability === 'checking'}
        onRetry={() => { setAvailability('checking'); setAttempt((previous) => previous + 1); }}
        onContinue={() => setContinueToStudio(true)}
      />
    );
  }
  // Existing auth, QR, and query-string routing remain responsible for every
  // account and project. Continuing through the notice grants no access.
  return <StudioLaunch Studio={StudioApp} gateway={gateway} renderPhoneSignIn={gateway ? undefined : renderPhoneSignIn} />;
}
