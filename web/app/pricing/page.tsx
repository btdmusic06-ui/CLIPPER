import { Suspense } from 'react';
import Link from 'next/link';
import { PageShell } from '../components/PageShell';
import { PricingTiers } from '../components/PricingTiers';

const COMPARE_ROWS: Array<{
  feature: string;
  free: string;
  starter: string;
  pro: string;
  business: string;
}> = [
  { feature: 'Max export resolution', free: '720p HD', starter: '1080p Full HD', pro: '1440p & 4K UHD', business: '1440p & 4K UHD' },
  { feature: 'Processing credits / minutes', free: '30 / mo', starter: '150 / mo', pro: '500 / mo', business: '1,500 / mo (custom)' },
  { feature: 'Watermark-free exports', free: '—', starter: '✓', pro: '✓', business: '✓' },
  { feature: 'Brand kits', free: 'Basic', starter: '1', pro: '2 (up to 4)', business: 'Tailored' },
  { feature: 'Team seats & RBAC', free: '1', starter: '1', pro: '2 (up to 4)', business: 'Up to 10+ & Audit Logs' },
  { feature: 'Premiere / DaVinci XML (FCPXML 1.9)', free: '—', starter: '—', pro: '✓', business: '✓' },
  { feature: 'AI Producer & Video Dubbing', free: '—', starter: '—', pro: '✓', business: '✓' },
  { feature: 'REST API, Webhooks & MCP Server', free: '—', starter: '—', pro: '60 req/min', business: '300 req/min' },
];

export default function PricingPage() {
  return (
    <PageShell>
      <section className="relative pt-12 pb-16 px-4 max-w-6xl mx-auto">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_65%)]"
        />
        <div className="text-center mb-5">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] text-white">
            Upgrade your plan
          </h1>
        </div>

        <Suspense fallback={<div className="py-12 text-center text-[13px] text-zinc-400">Loading plans…</div>}>
          <PricingTiers />
        </Suspense>

        {/* Full Plan Comparison Table */}
        <div id="compare" className="mt-20 scroll-mt-24 max-w-5xl mx-auto rounded-2xl border border-white/[0.13] bg-[#101014] p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-emerald-400">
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
              Open CLIPPER Studio →
            </Link>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-white/[0.1] text-zinc-400">
                  <th className="py-3 pr-4 font-medium">Capability</th>
                  <th className="py-3 px-3 font-semibold text-zinc-200">Free</th>
                  <th className="py-3 px-3 font-semibold text-zinc-200">Starter</th>
                  <th className="py-3 px-3 font-semibold text-emerald-400">Pro</th>
                  <th className="py-3 pl-3 font-semibold text-zinc-200">Business</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-zinc-300">
                {COMPARE_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-white/[0.02]">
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
      </section>
    </PageShell>
  );
}
