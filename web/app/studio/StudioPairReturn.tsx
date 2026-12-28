'use client';
import { useEffect } from 'react';
import { takePairReturn } from '../lib/qrSignIn';

/** Preserve the validated short-lived phone account-pairing callback.
 * No processing, session fetch, automatic approval or arbitrary return URL.
 */
export function StudioPairReturn() {
  useEffect(() => {
    const pair = takePairReturn();
    if (pair) window.location.replace(pair);
  }, []);
  return null;
}
