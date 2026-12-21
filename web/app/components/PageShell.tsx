import { AmbientHalo } from './MotionReveal';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen bg-[#050505] text-white overflow-x-clip">
      <AmbientHalo variant="page" />
      <SiteHeader />
      <main className="relative z-0">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="obsidian-pill-badge">{children}</p>;
}
