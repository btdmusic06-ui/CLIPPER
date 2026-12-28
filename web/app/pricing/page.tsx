import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { AmbientHalo, MotionReveal } from '../components/MotionReveal';
import { PageShell } from '../components/PageShell';
import { PricingTiers } from '../components/PricingTiers';
import { CLIPEX_FREE } from '../lib/freeMode';
import { buildPublicMetadata } from '../../lib/seo';

export const metadata: Metadata = buildPublicMetadata({
  title: 'Pricing — Free AI Video Clipping & 4K Export',
  description:
    'CLIPEX is free for now: available AI video clipping tools, word-timed captions, active-speaker reframing, and up to 4K exports with no card or processing credits required.',
  path: '/pricing',
});

const COMPARE_ROWS: Array<{
  feature: string;
  free: string;
  starter: string;
  pro: string;
  business: string;
}> = [
  { feature: 'Max export resolution', free: '720p HD', starter: '1080p Full HD', pro: '1440p & 4K UHD', business: '1440p & 4K UHD' },
  { feature: 'Processing credits / minutes', free: '120 min/day', starter: '150 / mo', pro: '500 / mo', business: '1,500 / mo (custom)' },
  { feature: 'Watermark-free exports', free: '—', starter: '✓', pro: '✓', business: '✓' },
  { feature: 'Brand kits', free: 'Basic', starter: '1', pro: '2 (up to 4)', business: 'Tailored' },
  { feature: 'Team seats & RBAC', free: '1', starter: '1', pro: '2 (up to 4)', business: 'Up to 10+ & Audit Logs' },
  { feature: 'Premiere / DaVinci XML (FCPXML 1.9)', free: '—', starter: '—', pro: '✓', business: '✓' },
  { feature: 'AI Producer & Video Dubbing', free: '—', starter: '—', pro: '✓', business: '✓' },
  { feature: 'REST API, Webhooks & MCP Server', free: '—', starter: '—', pro: '60 req/min', business: '300 req/min' },
];

export default function PricingPage() {
  return (
    <PageShell tone="plans">
      <section className="relative pt-8 pb-20 px-4 max-w-6xl mx-auto">
        <AmbientHalo variant="violet" />

        {/* Iridescent Violet Rounded Stage Hero + Swirling Orb */}
        <MotionReveal>
          <div className="stage-frame-violet mb-12">
            <div className="stage-inner-violet px-6 sm:px-12 py-12 sm:py-16 text-center">
              <div className="mx-auto mb-6 h-24 w-24 sm:h-28 sm:w-28 iridescent-orb" aria-hidden="true" />
              <p className="obsidian-pill-badge border-violet-400/35 bg-violet-500/12 text-violet-100">
                <Sparkles className="h-3.5 w-3.5 text-violet-300" />
                Plans and pricing
              </p>
              <h1 className="mt-4 text-4xl sm:text-5xl lg:text-[56px] font-extrabold tracking-[-0.035em] leading-[1.04] text-white">
                {CLIPEX_FREE ? 'CLIPEX is free for now.' : 'Choose the right plan for your edits.'}
              </h1>
              <p className="mt-3.5 text-sm sm:text-base text-zinc-300/85 max-w-xl mx-auto leading-relaxed">
                {CLIPEX_FREE
                  ? 'Available editing features and up to 4K exports. No payment, processing credits or trial clock. Engine limits apply.'
                  : 'Start with the free plan. Compare export quality, editing features, and team tools as your workload grows.'}
              </p>
            </div>
          </div>
        </MotionReveal>

        <Suspense fallback={<div className="py-12 text-center text-[13px] text-zinc-400">Loading plans…</div>}>
          <PricingTiers />
        </Suspense>

        {/* Full Plan Comparison Table (hidden while CLIPEX is free) */}
        {CLIPEX_FREE ? null : (
        <div id="compare" className="mt-20 scroll-mt-24 max-w-5xl mx-auto stage-frame-violet">
          <div className="stage-inner-violet p-6 sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-violet-300">
                  Full Comparison
                </p>
                <h2 className="mt-1.5 text-2xl font-bold text-white">
                  Compare all features and plans
                </h2>
              </div>
              <Link
                href="/studio"
                className="text-xs font-medium text-zinc-300 underline underline-offset-4 hover:text-white"
              >
                Open CLIPEX Studio →
              </Link>
            </div>

            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-white/[0.12] text-zinc-400">
                    <th className="py-3 pr-4 font-medium">Capability</th>
                    <th className="py-3 px-3 font-semibold text-zinc-200">Free</th>
                    <th className="py-3 px-3 font-semibold text-zinc-200">Starter</th>
                    <th className="py-3 px-3 font-semibold text-violet-300">Pro</th>
                    <th className="py-3 pl-3 font-semibold text-zinc-200">Business</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-zinc-300">
                  {COMPARE_ROWS.map((row) => (
                    <tr key={row.feature} className="hover:bg-white/[0.03]">
                      <td className="py-3 pr-4 text-zinc-200">{row.feature}</td>
                      <td className="py-3 px-3 font-mono text-[12px] text-zinc-400">{row.free}</td>
                      <td className="py-3 px-3 font-mono text-[12px]">{row.starter}</td>
                      <td className="py-3 px-3 font-mono text-[12px] text-white font-semibold">{row.pro}</td>
                      <td className="py-3 pl-3 font-mono text-[12px]">{row.business}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )}
      </section>
    </PageShell>
  );
}
