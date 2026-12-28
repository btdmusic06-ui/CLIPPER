'use client';

import { Laptop, RefreshCw, WifiOff } from 'lucide-react';
import { DownloadButton } from '../components/DownloadButton';

/** Website entry guidance only. The native desktop app does not load it. */
export function BrowserEngineNotice({
  checking,
  onRetry,
  onContinue,
}: {
  checking: boolean;
  onRetry: () => void;
  onContinue: () => void;
}) {
  return (
    <main className="min-h-screen grid place-items-center bg-[#191816] text-[#f3eee6] px-5 py-10" aria-labelledby="web-engine-title">
      <section className="w-full max-w-[36rem] rounded-3xl border border-white/15 bg-[#22211e] p-6 sm:p-9">
        <p className="text-sm font-semibold tracking-widest text-[#d9cbb6]">CLIPEX STUDIO</p>
        <div className="mt-6 flex items-center gap-3">
          {checking ? <RefreshCw className="h-6 w-6 text-[#b9b1a5] motion-safe:animate-spin shrink-0" aria-hidden="true" />
            : <WifiOff className="h-6 w-6 text-amber-300 shrink-0" aria-hidden="true" />}
          <div role="status" aria-live="polite">
            <h1 id="web-engine-title" className="text-xl font-semibold sm:text-2xl">
              {checking ? 'Checking Web Studio...' : 'Web Studio is temporarily unavailable'}
            </h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[#d5cec2]">
          {checking
            ? 'Checking the processing server. You can also use your own Windows computer to edit.'
            : 'We could not reach the browser processing server. Browser clipping and exports require that connection.'}
        </p>
        <div className="mt-6 rounded-2xl border border-[#514a40] bg-[#2b2925] p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold text-[#f3eee6]">
            <Laptop className="h-5 w-5 shrink-0" aria-hidden="true" />
            Keep editing on Windows
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#d5cec2]">
            CLIPEX Desktop processes videos on your own Windows computer. After first-time internet setup, local editing and exports work independently of Web Studio. Some AI models and online features need internet.
          </p>
          <div className="mt-4 [&_a]:bg-[#f3eee6] [&_a]:text-[#211e1a] [&_a]:shadow-none [&_a:hover]:bg-[#e1d4c2]"><DownloadButton label="Download for Windows" /></div>
          <p className="mt-3 text-xs text-[#b9b1a5]">Already installed? Open CLIPEX from the Windows Start menu.</p>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-[#d5cec2]">On iPhone, Android, macOS or Linux? The browser version needs a reachable processing server.</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {!checking && (
            <button type="button" onClick={onRetry} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 text-sm font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9cbb6]">
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry connection
            </button>
          )}
          <button type="button" onClick={onContinue} className="min-h-11 px-2 text-sm font-medium text-[#d9cbb6] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9cbb6]">
            Continue to Web Studio
          </button>
          <a href="/download" className="min-h-11 inline-flex items-center text-sm text-[#d5cec2] underline underline-offset-4">Device options</a>
        </div>
      </section>
    </main>
  );
}
