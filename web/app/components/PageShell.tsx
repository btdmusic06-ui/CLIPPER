import { AmbientHalo } from './MotionReveal';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

type MarketingTone = 'product' | 'creator' | 'business' | 'editorial' | 'plans';

export function PageShell({ children, tone }: { children: React.ReactNode; tone?: MarketingTone }) {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#050505] text-white">
      <AmbientHalo variant="page" />
      <SiteHeader />
      <main className={tone ? 'marketing-main relative z-0' : 'relative z-0'} data-tone={tone}>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

export function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="obsidian-pill-badge">{children}</p>;
}
