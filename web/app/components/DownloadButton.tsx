import { ArrowUpRight } from 'lucide-react';

/** Downloads the Windows installer. A plain link: the file must not be prefetched. */
export function DownloadButton({ label = 'Download' }: { label?: string }) {
  return (
    <a
      href="/download/windows"
      aria-label="Download CLIPPER for Windows"
      className="inline-flex items-center gap-2.5 rounded-xl bg-[#ECECEC] px-6 py-2.5 text-[14px] font-semibold text-[#0A0A0A] transition-colors hover:bg-white shadow-[0_10px_30px_rgba(255,255,255,0.16)]"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
        <path d="M0 3.45 9.75 2.1v9.45H0zM10.95 1.95 24 0v11.4H10.95zM0 12.6h9.75v9.45L0 20.7zM10.95 12.6H24V24l-13.05-1.8z" />
      </svg>
      {label}
      <ArrowUpRight className="h-4 w-4 opacity-70" aria-hidden="true" />
    </a>
  );
}
