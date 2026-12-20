import { Suspense } from 'react';
import Link from 'next/link';
import { Kicker, PageShell } from '../components/PageShell';
import { PricingTiers } from '../components/PricingTiers';
import { FeatureVideo } from '../components/features/FeatureVideo';
import { VIDEOS } from '../lib/catalog';

const ENGINE_PLANS = [
  { id: 'free', name: 'Free', mins: '30 min', note: 'Core clipping, Faster-Whisper captions, active-speaker reframe, and 720p export.' },
  { id: 'starter', name: 'Starter', mins: '150 min', note: 'Watermark-free 1080p, full Brand Kit, AI Speech Enhancement, Thumbnails, B-Roll, and Scheduler.' },
  { id: 'pro', name: 'Pro', mins: '500 min', note: '4K export, AI Producer, ClipAnything & FTS5 search, AI Dubbing, FCPXML 1.9, ZIP, API & MCP.' },
  { id: 'business', name: 'Business', mins: '1,500 min', note: 'Up to 10 team seats with RBAC & Audit Logs, shared Brand Kits, and 300 req/min API throughput.' },
];

export default function PricingPage() {
  return (
    <PageShell>
      <section className="pt-14 pb-16 px-4 max-w-6xl mx-auto">
        <div className="text-center">
          <Kicker>Pricing &amp; Plans</Kicker>
          <h1 className="mt-3 text-4xl sm:text-5xl font-semibold tracking-[-0.03em] text-white">
            Transparent plans for local-first clipping.
          </h1>
          <p className="mt-3 text-[15px] text-zinc-400 max-w-2xl mx-auto">
            Start on the Free plan with 30 processing minutes every month, or upgrade via Stripe Checkout for 4K exports, AI Producer, dubbing, API keys, and Team Workspaces.
          </p>
        </div>

        <div className="mt-8">
          <Suspense fallback={<div className="py-12 text-center text-[13px] text-zinc-400">Loading plans...</div>}>
            <PricingTiers />
          </Suspense>
        </div>

        {/* Real backend plan minute allocations from accounts.py + auth.py */}
        <div className="mt-14 max-w-5xl mx-auto rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6 sm:p-8">
          <div className="grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7">
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">
                Engine Entitlements · auth.py &amp; billing.py
              </p>
              <h2 className="mt-2 text-2xl font-semibold text-white">
                Enforced per-plan processing minutes &amp; capabilities
              </h2>
              <p className="mt-2 text-[13px] text-zinc-400 leading-relaxed">
                CLIPPER tracks per-project processing minutes in SQLite and syncs paid plans automatically from verified Stripe webhooks. All rendering (FFmpeg, libass, OpenCV reframe, FCPXML) executes directly on your workstation.
              </p>
              <div className="mt-4 grid sm:grid-cols-2 gap-3">
                {ENGINE_PLANS.map((p) => (
                  <div key={p.id} className="rounded-xl border border-white/[0.07] bg-black/70 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-white">{p.name}</span>
                      <span className="rounded-full bg-lime-400/15 border border-lime-400/30 px-2 py-0.5 text-[11px] font-mono text-lime-300">
                        {p.mins}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] text-zinc-400 leading-relaxed">{p.note}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="lg:col-span-5 space-y-3">
              <FeatureVideo
                media={VIDEOS.solMarketer}
                aspect="video"
                label="Local Workstation"
                specBadge="Stripe Checkout + Portal"
                className="rounded-2xl border border-white/[0.09]"
              />
              <div className="text-center">
                <Link href="/studio" className="text-[12px] text-zinc-300 hover:text-white underline underline-offset-4">
                  Open Studio and inspect /api/capabilities →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
