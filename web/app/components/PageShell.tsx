import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-black text-[#f7f7f8]">
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}

export function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-400">{children}</p>;
}
