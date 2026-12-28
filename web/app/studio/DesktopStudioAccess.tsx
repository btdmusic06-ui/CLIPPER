import { ArrowLeft, Laptop, Monitor, ShieldCheck } from 'lucide-react';
import { DownloadButton } from '../components/DownloadButton';
import { StudioPairReturn } from './StudioPairReturn';

/** The public Studio entrance is a deliberate supported-device page, not an outage. */
export function DesktopStudioAccess() {
  return (
    <main className="min-h-screen grid place-items-center bg-[#191816] text-[#f3eee6] px-4 py-9 sm:px-6 sm:py-12" aria-labelledby="desktop-access-title">
      <StudioPairReturn />
      <section className="w-full max-w-[37rem] overflow-hidden rounded-[26px] border border-[#514a40] bg-[#22211e] shadow-[0_24px_70px_rgba(0,0,0,.24)]">
        <header className="flex items-center justify-between gap-3 border-b border-[#413c34] px-5 py-4 sm:px-8">
          <a href="/" className="inline-flex min-h-11 items-center gap-2 font-semibold text-[#f3eee6] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d9cbb6]" aria-label="CLIPEX home">
            <img src="/brand/icon-192.png" alt="" className="h-8 w-8 rounded-lg" width={32} height={32} />
            <span className="text-sm tracking-widest">CLIPEX</span>
          </a>
          <span className="rounded-full border border-[#514a40] bg-[#2b2925] px-3 py-1 text-[11px] font-semibold tracking-wide text-[#d9cbb6]">DESKTOP STUDIO</span>
        </header>
        <div className="p-5 sm:p-8">
          <div className="grid h-14 w-14 place-items-center rounded-2xl border border-[#514a40] bg-[#302c26] text-[#d9cbb6]">
            <Monitor className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 id="desktop-access-title" className="mt-5 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Your editing studio, on your PC.</h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#d5cec2]">
            CLIPEX editing is currently available on Windows Desktop only. Get the free app on your Windows computer to import footage, find clips, edit and export videos. Public browser and phone editing are not available for now.
          </p>
          <div className="mt-6 grid gap-3 rounded-2xl border border-[#514a40] bg-[#2b2925] p-4 sm:p-5">
            <p className="flex items-center gap-2 font-medium text-[#f3eee6]"><Laptop className="h-5 w-5 shrink-0 text-[#d9cbb6]" aria-hidden="true" /> Windows 10 / 11 (64-bit)</p>
            <p className="flex items-start gap-2 text-sm leading-relaxed text-[#d5cec2]"><ShieldCheck className="h-5 w-5 shrink-0 text-[#d9cbb6]" aria-hidden="true" /> Local editing and exports after first-time setup. Some online features and optional models require internet.</p>
            <div className="w-full [&_a]:justify-center [&_a]:w-full [&_a]:bg-[#f3eee6] [&_a]:text-[#211e1a] [&_a]:shadow-none [&_a:hover]:bg-[#e1d4c2]">
              <DownloadButton label="Download for Windows" />
            </div>
            <p className="text-xs leading-relaxed text-[#b9b1a5]">Already installed? Open CLIPEX from the Windows Start menu.</p>
          </div>
          <p className="mt-5 text-sm leading-relaxed text-[#d5cec2]">Visiting from your phone or another computer? You can explore CLIPEX here and return to this page on a Windows PC to install it.</p>
          <div className="mt-5 flex flex-wrap items-center gap-5">
            <a href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#d9cbb6] hover:text-[#f3eee6] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d9cbb6]"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to website</a>
            <a href="/download" className="inline-flex min-h-11 items-center text-sm font-medium text-[#d5cec2] underline underline-offset-4 hover:text-[#f3eee6]">Installation details</a>
          </div>
        </div>
      </section>
    </main>
  );
}
