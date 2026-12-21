'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function PwaInstallCard() {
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

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setDeferredPrompt(null);
  }

  return (
    <section className="mt-8 rounded-3xl border border-sky-400/25 bg-[#101318] p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-sky-400/30 bg-sky-500/10 text-sky-300">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-sky-300">
              iPhone &amp; Android · Installable Web App
            </p>
            <h2 className="mt-1 text-xl font-semibold text-white">Install CLIPPER on your phone</h2>
            <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed max-w-xl">
              Use CLIPPER directly from your phone home screen. Native iOS App Store and Google Play
              store binaries are not published yet, so install the mobile web app below — rendered
              MP4 clips download straight to your phone&apos;s Photos or Files app.
            </p>
          </div>
        </div>

        {installed ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="h-4 w-4" /> Installed on device
          </span>
        ) : deferredPrompt ? (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-[#0A0A0D] transition-colors hover:bg-zinc-200 cursor-pointer"
          >
            <Download className="h-4 w-4" /> Install CLIPPER App
          </button>
        ) : null}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.1] bg-black/40 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Share className="h-4 w-4 text-sky-300" /> iPhone &amp; iPad (Safari)
          </div>
          <ol className="list-decimal pl-5 space-y-1.5 text-xs text-zinc-400 leading-relaxed">
            <li>Open <span className="text-zinc-200">clipper.chaseros.eu</span> in Safari.</li>
            <li>Tap the <span className="text-zinc-200">Share</span> button at the bottom of the screen.</li>
            <li>Select <span className="text-zinc-200">Add to Home Screen</span>, then tap <span className="text-zinc-200">Add</span>.</li>
          </ol>
        </div>

        <div className="rounded-2xl border border-white/[0.1] bg-black/40 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Download className="h-4 w-4 text-sky-300" /> Android (Chrome / Edge)
          </div>
          <ol className="list-decimal pl-5 space-y-1.5 text-xs text-zinc-400 leading-relaxed">
            <li>Tap <span className="text-zinc-200">Install CLIPPER App</span> above if shown.</li>
            <li>Or open the browser menu (<span className="text-zinc-200">⋮</span>) in the top right.</li>
            <li>Tap <span className="text-zinc-200">Install app</span> or <span className="text-zinc-200">Add to Home screen</span>.</li>
          </ol>
        </div>
      </div>
    </section>
  );
}
