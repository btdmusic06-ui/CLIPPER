'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { claimStaleBuildReload, isStaleBuildError } from './lib/staleBuild';

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const staleBuild = isStaleBuildError(error);
  const [reloading, setReloading] = useState(false);

  // A tab opened before a website update asks for code files the website no longer has. "Try
  // again" would ask for the same missing file, so load the new version instead, once.
  useEffect(() => {
    if (!staleBuild || !claimStaleBuildReload(sessionStore())) return;
    setReloading(true);
    window.location.reload();
  }, [staleBuild]);

  if (staleBuild) {
    return (
      <main className="min-h-screen bg-[#050505] text-white flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-[24px] border border-white/10 bg-[#111113] p-8 text-center">
          <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-500">CLIPEX</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">CLIPEX was updated</h1>
          <p className="mt-2 text-[13px] text-zinc-400">
            {reloading
              ? 'Loading the new version…'
              : 'This page was opened before the update. Reload it to use the new version.'}
          </p>
          {!reloading && (
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full bg-white text-black text-[13px] font-semibold px-5 py-2 hover:bg-zinc-200 cursor-pointer"
              >
                Reload page
              </button>
              <button
                type="button"
                onClick={() => window.location.assign('/')}
                className="rounded-full border border-white/15 text-white text-[13px] font-medium px-5 py-2 hover:bg-white/[0.06] cursor-pointer"
              >
                Go home
              </button>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#050505] text-white flex items-center justify-center px-4">
      <div className="max-w-md w-full rounded-[24px] border border-white/10 bg-[#111113] p-8 text-center">
        <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-500">CLIPEX</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-[13px] text-zinc-400">
          {error.message || 'An unexpected error occurred while rendering this page.'}
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-full bg-white text-black text-[13px] font-semibold px-5 py-2 hover:bg-zinc-200 cursor-pointer"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-full border border-white/15 text-white text-[13px] font-medium px-5 py-2 hover:bg-white/[0.06]"
          >
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
