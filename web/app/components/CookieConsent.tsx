'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const KEY = 'clipper_cookie_consent_v1';

export function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(KEY)) {
        setVisible(true);
      }
    } catch {
      setVisible(false);
    }
  }, []);

  function choose(value: 'essential' | 'all') {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ value, ts: Date.now() }));
    } catch {
      // ignore storage failures
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      className="site-ui cookie-bar fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-2xl rounded-2xl border border-white/15 bg-[#111113]/95 backdrop-blur-md p-4 shadow-[0_18px_50px_rgba(4,7,24,0.32)]"
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <p className="text-[12px] leading-relaxed text-zinc-300 flex-1">
          CLIPEX uses essential session cookies to keep you signed in and protect account security.
          Read our{' '}
          <Link href="/privacy" className="text-white underline underline-offset-4 hover:text-cyan-300">
            Privacy Policy
          </Link>
          .
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => choose('essential')}
            className="rounded-full border border-white/15 px-3.5 py-1.5 text-[12px] font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => choose('all')}
            className="rounded-full bg-white text-black px-3.5 py-1.5 text-[12px] font-semibold hover:bg-zinc-200 cursor-pointer"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
