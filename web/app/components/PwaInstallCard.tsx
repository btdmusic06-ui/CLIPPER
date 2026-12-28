'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type GuidePlatform = 'ios' | 'android' | null;

function AppleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.05.62-2.71 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.07-.52 2.71-1.3z" />
    </svg>
  );
}

function AndroidIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.463 11.463 0 00-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85L6.4 9.48C3.3 11.25 1.28 14.44 1 18h22c-.28-3.56-2.3-6.75-5.4-8.52zM7 15.25a1.25 1.25 0 110-2.5 1.25 1.25 0 010 2.5zm10 0a1.25 1.25 0 110-2.5 1.25 1.25 0 010 2.5z" />
    </svg>
  );
}

function WindowsIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M0 3.45 9.75 2.1v9.45H0zM10.95 1.95 24 0v11.4H10.95zM0 12.6h9.75v9.45L0 20.7zM10.95 12.6H24V24l-13.05-1.8z" />
    </svg>
  );
}

function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    if (isStandalone) {
      setInstalled(true);
      return;
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function triggerAndroidInstall(onFallback: () => void) {
    if (!deferredPrompt) {
      onFallback();
      return;
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      setDeferredPrompt(null);
    } catch {
      onFallback();
    }
  }

  return { deferredPrompt, installed, triggerAndroidInstall };
}

function InstallGuideModal({
  platform,
  installed,
  onClose,
}: {
  platform: GuidePlatform;
  installed: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!platform) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [platform, onClose]);

  if (!platform) return null;

  const isIos = platform === 'ios';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-install-guide-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-white/15 bg-[#111218] p-5 sm:p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={
                'grid h-11 w-11 shrink-0 place-items-center rounded-2xl border ' +
                (isIos
                  ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                  : 'border-violet-400/35 bg-violet-500/15 text-violet-300')
              }
            >
              {isIos ? <AppleIcon className="h-5 w-5" /> : <AndroidIcon className="h-5 w-5" />}
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-sky-300">
                {isIos ? 'iPhone & iPad · Safari Web App' : 'Android · Chrome / Edge Web App'}
              </p>
              <h3 id="mobile-install-guide-title" className="text-lg font-semibold text-white">
                {isIos ? 'Install CLIPEX on iPhone' : 'Install CLIPEX on Android'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {installed ? (
          <div className="flex items-center gap-2.5 rounded-2xl border border-sky-400/35 bg-sky-500/10 px-4 py-3 text-xs font-medium text-sky-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-300" />
            CLIPEX is already installed on this device.
          </div>
        ) : null}

        {isIos ? (
          <ol className="space-y-3 text-sm text-zinc-300">
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sky-500/20 font-mono text-xs font-semibold text-sky-200">
                1
              </span>
              <span>
                Open <span className="font-semibold text-white">clipper.chaseros.eu/studio</span> in{' '}
                <span className="font-semibold text-white">Safari</span> on your iPhone.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-violet-500/20 font-mono text-xs font-semibold text-violet-200">
                2
              </span>
              <span>
                Tap the <span className="inline-flex items-center gap-1 font-semibold text-white"><Share className="h-3.5 w-3.5 text-sky-300" /> Share</span> button at the bottom of Safari.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-orange-500/20 font-mono text-xs font-semibold text-orange-200">
                3
              </span>
              <span>
                Scroll down, tap <span className="font-semibold text-white">Add to Home Screen</span>, then tap{' '}
                <span className="font-semibold text-white">Add</span>.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sky-500/20 font-mono text-xs font-semibold text-sky-200">
                4
              </span>
              <span>
                Launch <span className="font-semibold text-white">CLIPEX</span> from your Home Screen — clips save straight to Photos via the Share Sheet.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-sm text-zinc-300">
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sky-500/20 font-mono text-xs font-semibold text-sky-200">
                1
              </span>
              <span>
                Open <span className="font-semibold text-white">clipper.chaseros.eu/studio</span> in{' '}
                <span className="font-semibold text-white">Chrome</span> or <span className="font-semibold text-white">Edge</span>.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-violet-500/20 font-mono text-xs font-semibold text-violet-200">
                2
              </span>
              <span>
                Tap the browser menu (<span className="font-semibold text-white">⋮</span>) in the top right corner.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-orange-500/20 font-mono text-xs font-semibold text-orange-200">
                3
              </span>
              <span>
                Tap <span className="font-semibold text-white">Install app</span> or{' '}
                <span className="font-semibold text-white">Add to Home screen</span>, then confirm.
              </span>
            </li>
          </ol>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Link
            href="/studio"
            onClick={onClose}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-violet-500 to-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition-opacity hover:opacity-95"
          >
            {isIos ? 'Open Studio in Safari' : 'Open Studio'}
            <ArrowUpRight className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/** Compact cross-platform download buttons for Homepage CTAs and banners. */
export function PlatformDownloadStrip() {
  const { deferredPrompt, installed, triggerAndroidInstall } = usePwaInstall();
  const [guide, setGuide] = useState<GuidePlatform>(null);

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <a
          href="/download/windows"
          aria-label="Download CLIPEX for Windows"
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0A0A0D] transition-colors hover:bg-zinc-200 shadow-[0_8px_32px_rgba(214,226,255,0.12)]"
        >
          <WindowsIcon className="h-4 w-4" />
          <span>Windows PC</span>
        </a>

        <button
          type="button"
          onClick={() => setGuide('ios')}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/12 px-4 py-2.5 text-sm font-semibold text-sky-100 transition-colors hover:bg-sky-500/20 cursor-pointer"
        >
          <AppleIcon className="h-4 w-4 text-sky-300" />
          <span>{installed ? 'Installed on iPhone' : 'Install on iPhone'}</span>
        </button>

        <button
          type="button"
          onClick={() => void triggerAndroidInstall(() => setGuide('android'))}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-violet-400/35 bg-gradient-to-r from-violet-500/15 to-orange-500/15 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-orange-400/50 cursor-pointer"
        >
          <AndroidIcon className="h-4 w-4 text-orange-300" />
          <span>
            {installed
              ? 'Installed on Android'
              : deferredPrompt
                ? 'Install on Android'
                : 'Install on Android'}
          </span>
        </button>
      </div>

      <InstallGuideModal platform={guide} installed={installed} onClose={() => setGuide(null)} />
    </>
  );
}

export function PwaInstallCard() {
  const { deferredPrompt, installed, triggerAndroidInstall } = usePwaInstall();
  const [guide, setGuide] = useState<GuidePlatform>(null);

  return (
    <>
      <section className="mt-8 rounded-3xl border border-sky-400/25 bg-[#101318] p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-sky-400/30 bg-gradient-to-br from-sky-500/20 via-violet-500/15 to-orange-500/15 text-sky-300">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-sky-300">
                iPhone &amp; Android · Mobile Web App
              </p>
              <h2 className="mt-1 text-xl font-semibold text-white">Install CLIPEX on your phone</h2>
              <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed max-w-xl">
                Run CLIPEX Studio full-screen from your iPhone or Android home screen — clip videos,
                edit captions, generate faceless videos, and save MP4s straight to Photos or Files while the browser processing server is reachable. Installing the home-screen app does not install a local video engine.
              </p>
            </div>
          </div>

          {installed ? (
            <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200">
              <CheckCircle2 className="h-4 w-4 text-sky-300" /> Installed on device
            </span>
          ) : null}
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {/* iPhone (iOS) Card */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.1] bg-black/45 p-4 sm:p-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <AppleIcon className="h-4 w-4 text-sky-300" />
                  <span>iPhone &amp; iPad (Safari)</span>
                </div>
                <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-200">
                  iOS PWA
                </span>
              </div>
              <ol className="list-decimal pl-5 space-y-1.5 text-xs text-zinc-400 leading-relaxed">
                <li>Open <span className="text-zinc-200">clipper.chaseros.eu/studio</span> in Safari.</li>
                <li>Tap the <span className="text-zinc-200">Share</span> button at the bottom of Safari.</li>
                <li>Select <span className="text-zinc-200">Add to Home Screen</span>, then tap <span className="text-zinc-200">Add</span>.</li>
              </ol>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setGuide('ios')}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 py-2.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/25 cursor-pointer"
              >
                <Share className="h-4 w-4 text-sky-300" />
                {installed ? 'Installed on iPhone' : 'Install on iPhone'}
              </button>
              <Link
                href="/studio"
                className="inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
              >
                Open Studio
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Android Card */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.1] bg-black/45 p-4 sm:p-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <AndroidIcon className="h-4 w-4 text-orange-300" />
                  <span>Android (Chrome / Edge)</span>
                </div>
                <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                  {deferredPrompt ? '1-Tap Ready' : 'Android PWA'}
                </span>
              </div>
              <ol className="list-decimal pl-5 space-y-1.5 text-xs text-zinc-400 leading-relaxed">
                <li>Tap <span className="text-zinc-200">Install on Android</span> below for instant install.</li>
                <li>Or open the Chrome menu (<span className="text-zinc-200">⋮</span>) in the top right.</li>
                <li>Tap <span className="text-zinc-200">Install app</span> or <span className="text-zinc-200">Add to Home screen</span>.</li>
              </ol>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void triggerAndroidInstall(() => setGuide('android'))}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-orange-500 px-4 py-2.5 text-xs font-semibold text-white shadow-md transition-opacity hover:opacity-95 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {installed
                  ? 'Installed on Android'
                  : deferredPrompt
                    ? 'Install on Android'
                    : 'Install on Android'}
              </button>
              <Link
                href="/studio"
                className="inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
              >
                Open Studio
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <InstallGuideModal platform={guide} installed={installed} onClose={() => setGuide(null)} />
    </>
  );
}
