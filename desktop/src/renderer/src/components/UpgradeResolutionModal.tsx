import { useState } from 'react';
import { Check, CheckCircle2, ExternalLink, Info, Loader2, X } from 'lucide-react';
import { ApiError, request } from '../lib/api';
import type { ExportResolution } from '../lib/types';

export function UpgradeResolutionModal({
  open,
  resolution = null,
  currentPlan,
  requiredPlan: _requiredPlan,
  upgradeUrl = '/pricing',
  onClose,
}: {
  open: boolean;
  resolution?: ExportResolution | null;
  currentPlan?: string;
  requiredPlan?: 'starter' | 'pro';
  upgradeUrl?: string;
  onClose: () => void;
}) {
  const [interval, setInterval] = useState<'month' | 'year'>('year');
  const [busyPlan, setBusyPlan] = useState<'starter' | 'pro' | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  if (!open) return null;

  const plan = (currentPlan || 'free').toLowerCase();
  const resHeadline =
    resolution === '4k'
      ? '4K Ultra HD'
      : resolution === '1440p'
        ? '1440p QHD (2K)'
        : resolution === '1080p'
          ? '1080p Full HD'
          : 'HD';

  async function startCheckout(targetPlan: 'starter' | 'pro', targetInterval: 'month' | 'year') {
    setCheckoutError(null);
    setBusyPlan(targetPlan);
    try {
      const res = await request<{ url: string; session_id?: string }>('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: targetPlan, interval: targetInterval }),
      });
      if (res?.url) {
        window.location.assign(res.url);
        return;
      }
      setCheckoutError('Stripe Checkout URL was not returned. Configure Stripe keys on the backend.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setCheckoutError('Stripe billing is not configured on this instance yet. View plans on /pricing to finish setup.');
      } else {
        setCheckoutError(err instanceof Error ? err.message : 'Could not start Stripe Checkout.');
      }
    } finally {
      setBusyPlan(null);
    }
  }

  const starterFeatures = [
    { text: '150 credits', info: '1 credit = 1 processing minute per month' },
    { text: 'AI clipping with Virality Score' },
    { text: 'AI animated captions in 20+ languages' },
    { text: 'Auto post to YouTube Shorts, TikTok, IG Reels, or download' },
    { text: '1080p Full HD exports' },
    { text: 'Powerful editor' },
    { text: '1 brand kit' },
    { text: 'Filler & silence removal' },
  ];

  const proTopFeatures = [
    {
      text: interval === 'year' ? '3,600 credits' : '300 credits / mo',
      sub: interval === 'year' ? 'per year, available instantly' : 'refreshed every month',
      info: '1 credit = 1 processing minute',
    },
    { text: '1440p QHD & 4K Ultra HD exports' },
    { text: 'Team workspace with 2 seats (up to 4)' },
    { text: '2 brand kits (up to 4)' },
    { text: '6 social media connections (up to 12)' },
  ];

  const proExtraFeatures = [
    'AI image & video B-roll',
    'Input from 10+ sources',
    'Export to Adobe Premiere Pro & DaVinci Resolve',
    'Multiple aspect ratios (9:16, 1:1, 16:9, 4:5)',
    'Social media scheduler',
    'MCP server and API access',
    'Priority chat support',
    'Custom fonts',
    'Speech enhancement',
    'AI Video Dubbing',
  ];

  const businessFeatures = [
    'Priority project processing',
    'Customized credits and team seats',
    'Tailored business assets: brand kits, fonts, vocabulary, social media connections & more',
    'Dedicated storage',
    'API & custom integrations',
    'Master Service Agreement (MSA)',
    'Priority support with a dedicated Slack channel',
    'Enterprise-level security',
    'Download subtitles, transcripts & text tracks',
  ];

  return (
    <div
      className="studio-overlay fixed inset-0 z-50 overflow-y-auto bg-[#070709]/96 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade your plan"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close upgrade dialog"
        className="fixed right-5 top-5 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-[#1e1e22] text-zinc-300 transition-colors hover:bg-[#2a2a30] hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>

      <div
        className="mx-auto min-h-screen w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Centered Header */}
        <div className="text-center space-y-3">
          {resolution ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-400/30 bg-orange-400/10 px-3 py-1 font-mono text-[11px] text-orange-300">
              <span>Unlock {resHeadline} downloads</span>
              <span className="text-white/30">·</span>
              <span className="capitalize text-zinc-200">Current plan: {plan}</span>
            </div>
          ) : null}

          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Upgrade your plan
          </h2>

          <div className="flex justify-center pt-1">
            <div className="inline-flex items-center rounded-xl border border-white/[0.08] bg-[#141418] p-1 text-xs sm:text-sm">
              <button
                type="button"
                onClick={() => setInterval('month')}
                className={`rounded-lg px-4 py-1.5 font-medium transition-colors ${
                  interval === 'month' ? 'bg-[#27272c] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setInterval('year')}
                className={`rounded-lg px-4 py-1.5 font-medium transition-colors ${
                  interval === 'year' ? 'bg-[#27272c] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Yearly <span className="font-semibold text-orange-400">(up to 50% off)</span>
              </button>
            </div>
          </div>
        </div>

        {checkoutError ? (
          <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-center text-xs text-amber-200">
            <span>{checkoutError} </span>
            <a href={upgradeUrl || '/pricing'} className="font-semibold underline underline-offset-2 text-white">
              Open /pricing
            </a>
          </div>
        ) : null}

        {/* 3-Column Pricing Grid */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* STARTER */}
          <div className="rounded-2xl border border-white/[0.12] bg-[#121215] p-6 flex flex-col">
            <h3 className="text-xl font-bold text-white">Starter</h3>

            <div className="mt-4 min-h-[76px]">
              <p className="text-3xl font-extrabold tracking-tight text-white">
                €15<span className="text-lg">.00</span> <span className="text-base font-bold">EUR</span>
                <span className="text-xs font-normal text-zinc-400">/mo</span>
              </p>
              <p className="mt-1 inline-flex items-center gap-2 text-xs text-zinc-400">
                <span>€15 billed monthly</span>
                <span title="150 monthly credits · cancel anytime" className="inline-flex text-zinc-500">
                  <Info className="h-3.5 w-3.5" />
                </span>
              </p>
            </div>

            {plan === 'starter' ? (
              <div className="studio-cta mt-4 w-full rounded-lg border border-orange-400/35 bg-orange-400/10 py-2.5 text-center text-sm font-semibold text-orange-300">
                Current plan
              </div>
            ) : (
              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={() => void startCheckout('starter', 'month')}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2e2e34] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#3a3a42] disabled:opacity-60"
              >
                {busyPlan === 'starter' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Get Starter
              </button>
            )}

            <div className="my-5 flex items-center gap-2 border-y border-white/[0.08] py-3.5 text-xs font-semibold text-white">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-400" />
              <span>Up to 1 brand kit</span>
            </div>

            <ul className="space-y-3 text-xs sm:text-[13px] text-zinc-200 flex-1">
              {starterFeatures.map((item) => (
                <li key={item.text} className="flex items-start gap-2 leading-snug">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className={item.text === '150 credits' ? 'font-bold text-white' : ''}>{item.text}</span>
                    {item.info ? (
                      <span title={item.info} className="inline-flex text-zinc-400">
                        <Info className="h-3.5 w-3.5" />
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* PRO (Most popular) */}
          <div className="rounded-2xl border-2 border-white/95 bg-[#15151a] p-6 flex flex-col shadow-[0_0_38px_rgba(255,255,255,0.1)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-bold text-white">Pro</h3>
              <span className="rounded-md bg-[#f5f3ec] px-2.5 py-0.5 text-[11px] font-semibold text-[#111115]">
                Most popular
              </span>
            </div>

            <div className="mt-3 min-h-[76px]">
              {interval === 'year' ? (
                <>
                  <p className="text-sm font-semibold text-zinc-400 line-through">€29.00 EUR</p>
                  <p className="text-3xl font-extrabold tracking-tight text-orange-400">
                    €14<span className="text-lg">.50</span> <span className="text-base font-bold">EUR</span>
                    <span className="text-xs font-normal text-zinc-400">/mo</span>
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-2 text-xs text-zinc-400">
                    <span>€174 billed annually</span>
                    <span title="Save 50% vs €29/mo billed monthly" className="inline-flex text-zinc-500">
                      <Info className="h-3.5 w-3.5" />
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="text-3xl font-extrabold tracking-tight text-white">
                    €29<span className="text-lg">.00</span> <span className="text-base font-bold">EUR</span>
                    <span className="text-xs font-normal text-zinc-400">/mo</span>
                  </p>
                  <p className="mt-1 inline-flex items-center gap-2 text-xs text-zinc-400">
                    <span>€29 billed monthly</span>
                    <span title="Switch to Yearly to save 50%" className="inline-flex text-zinc-500">
                      <Info className="h-3.5 w-3.5" />
                    </span>
                  </p>
                </>
              )}
            </div>

            {plan === 'pro' ? (
              <div className="studio-cta mt-4 w-full rounded-lg border border-orange-400/35 bg-orange-400/10 py-2.5 text-center text-sm font-semibold text-orange-300">
                Current plan
              </div>
            ) : (
              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={() => void startCheckout('pro', interval)}
                className="studio-cta mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f5f3ec] py-2.5 text-sm font-semibold text-[#111115] transition-colors hover:bg-white disabled:opacity-60"
              >
                {busyPlan === 'pro' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Get Pro
              </button>
            )}

            <div className="my-5 flex items-center gap-2 border-y border-white/[0.08] py-3.5 text-xs font-semibold text-white">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-400" />
              <span>Up to 4 brand kits</span>
            </div>

            <ul className="space-y-2 text-xs sm:text-[13px] text-zinc-200">
              {proTopFeatures.map((item) => (
                <li key={item.text} className="flex items-start gap-2 leading-snug">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                  <div>
                    <span className="inline-flex items-center gap-2 font-semibold text-white">
                      <span>{item.text}</span>
                      {item.info ? (
                        <span title={item.info} className="inline-flex text-zinc-400">
                          <Info className="h-3.5 w-3.5" />
                        </span>
                      ) : null}
                    </span>
                    {item.sub ? <p className="text-[11px] text-zinc-400">{item.sub}</p> : null}
                  </div>
                </li>
              ))}
            </ul>

            <p className="mt-4 mb-2 text-xs font-semibold text-zinc-400">
              Everything in Starter plan, plus:
            </p>

            <ul className="space-y-2 text-xs sm:text-[13px] text-zinc-200 flex-1">
              {proExtraFeatures.map((feat) => (
                <li key={feat} className="flex items-start gap-2 leading-snug">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* BUSINESS */}
          <div className="rounded-2xl border border-white/[0.12] bg-[#121215] p-6 flex flex-col">
            <h3 className="text-xl font-bold text-white">Business</h3>

            <div className="mt-4 min-h-[76px]">
              <p className="text-3xl font-bold tracking-tight text-white">Let&apos;s talk</p>
              <p className="mt-1 text-xs text-zinc-400">Fit for business, dressed in a tux</p>
            </div>

            {plan === 'business' ? (
              <div className="studio-cta mt-4 w-full rounded-lg border border-orange-400/35 bg-orange-400/10 py-2.5 text-center text-sm font-semibold text-orange-300">
                Current plan
              </div>
            ) : (
              <a
                href="/business"
                className="mt-4 block w-full rounded-lg bg-[#2e2e34] py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-[#3a3a42]"
              >
                Contact us
              </a>
            )}

            <div className="my-5 flex items-center gap-2 border-y border-white/[0.08] py-3.5 text-xs font-semibold text-white">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-400" />
              <span>Custom solutions for brand kits</span>
            </div>

            <p className="mb-3 text-xs font-semibold text-zinc-400">
              Everything in Pro plan, plus:
            </p>

            <ul className="space-y-3 text-xs sm:text-[13px] text-zinc-200 flex-1">
              {businessFeatures.map((feat) => (
                <li key={feat} className="flex items-start gap-2 leading-snug">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer compare CTA */}
        <div className="mt-8 flex justify-center">
          <a
            href={upgradeUrl ? `${upgradeUrl.split('#')[0]}#compare` : '/pricing#compare'}
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#25252b] px-4 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-[#303038]"
          >
            Compare all features and plans
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
