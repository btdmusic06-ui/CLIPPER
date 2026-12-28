'use client';

import { useState } from 'react';
import Link from 'next/link';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Check, ExternalLink, Info, Loader2, X } from 'lucide-react';
import { useAuth } from './AuthProvider';
import {
  ApiError,
  createCheckout,
  normalizePlan,
  type BillingInterval,
  type PlanId,
} from '../lib/authClient';
import { CLIPEX_FREE, FREE_OFFER } from '../lib/freeMode';

const FREE_FEATURES: Array<{ text: string; included: boolean }> = [
  { text: '120 min/day processing (resets daily)', included: true },
  { text: '720p HD exports', included: true },
  { text: '2 GB storage', included: true },
  { text: '1 seat', included: true },
  { text: 'Watermarked exports', included: true },
  { text: 'No 1080p / 4K UHD exports', included: false },
  { text: 'No watermark-free exports', included: false },
  { text: 'No AI Producer, API or team workspace', included: false },
];

const STARTER_FEATURES: Array<{ text: string; info?: string; bold?: boolean }> = [
  { text: '150 credits', info: '1 credit = 1 processing minute per month', bold: true },
  { text: 'AI clipping with Virality Score' },
  { text: 'AI animated captions in 20+ languages' },
  { text: 'Auto post to YouTube Shorts, TikTok, IG Reels, or download' },
  { text: '1080p Full HD exports' },
  { text: 'Powerful editor' },
  { text: '1 brand kit' },
  { text: 'Filler & silence removal' },
  { text: 'Remove Watermark' },
];

const PRO_EXTRA_FEATURES = [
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

const BUSINESS_FEATURES = [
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

export function PricingTiers() {
  const searchParams = useSearchParams();
  const checkoutCanceled = searchParams.get('checkout') === 'canceled';
  const { authenticated, account, billingStatus, backendOffline } = useAuth();
  const [interval, setInterval] = useState<BillingInterval>('year');
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentPlan = authenticated && account ? normalizePlan(account.plan) : null;
  const configured = Boolean(billingStatus.configured);

  async function handleCheckout(planId: Exclude<PlanId, 'free'>, targetInterval: BillingInterval) {
    setError(null);
    if (!configured) {
      setError(
        backendOffline
          ? 'Local CLIPEX backend is offline (python -m clipper.serve). Start the backend to launch Stripe Checkout.'
          : 'Stripe billing is not configured on this instance yet. Add your Stripe Price IDs and webhook secret to .env to activate Checkout.'
      );
      return;
    }
    setBusyPlan(planId);
    try {
      const res = await createCheckout(planId, targetInterval);
      window.location.assign(res.url);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not start Stripe Checkout. Verify that billing is configured on the backend.'
      );
      setBusyPlan(null);
    }
  }

  function renderPlanButton(planId: 'starter' | 'pro' | 'business', targetInterval: BillingInterval, primary: boolean) {
    const label = planId === 'pro' ? 'Get Pro' : planId === 'business' ? 'Get Business' : 'Get Starter';
    const cls = primary
      ? 'mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f5f3ec] py-2.5 text-sm font-semibold text-[#111115] transition-colors hover:bg-white cursor-pointer disabled:opacity-60'
      : 'mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2e2e34] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#3a3a42] cursor-pointer disabled:opacity-60';

    if (currentPlan === planId) {
      return (
        <Link
          href="/account/billing"
          className="mt-5 block w-full rounded-lg border border-violet-400/35 bg-violet-400/10 py-2.5 text-center text-sm font-semibold text-violet-300 transition-colors hover:bg-violet-400/15"
        >
          Current plan
        </Link>
      );
    }

    if (!authenticated) {
      return (
        <Link href={`/signup?plan=${planId}&interval=${targetInterval}`} className={cls}>
          {label}
        </Link>
      );
    }

    return (
      <button
        type="button"
        disabled={busyPlan !== null}
        onClick={() => void handleCheckout(planId, targetInterval)}
        className={cls}
      >
        {busyPlan === planId ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Opening Checkout…
          </>
        ) : (
          label
        )}
      </button>
    );
  }

  if (CLIPEX_FREE) {
    return (
      <div className="max-w-xl mx-auto rounded-[22px] border border-violet-400/30 bg-[#0B0B0F] p-7 sm:p-9 text-center">
        <h2 className="text-2xl sm:text-3xl font-bold text-white">Free Studio</h2>
        <p className="mt-2 text-[14px] text-zinc-400">
          Use available CLIPEX editing features at no cost. Processing depends on engine capacity and supported media.
        </p>
        <ul className="mt-6 space-y-2.5 text-left">
          {FREE_OFFER.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-[14px] text-zinc-200">
              <Check className="h-4 w-4 shrink-0 mt-0.5 text-cyan-300" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
        <Link
          href={WEB_STUDIO_ENABLED && !authenticated ? '/signup' : '/studio'}
          className="mt-7 inline-flex items-center justify-center rounded-full bg-white px-6 py-2.5 text-[14px] font-semibold text-black hover:bg-zinc-200 transition-colors"
        >
          {WEB_STUDIO_ENABLED ? (authenticated ? 'Open Studio' : 'Create a free account') : 'Get Desktop Studio'}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {checkoutCanceled ? (
        <div className="mb-5 rounded-xl border border-white/[0.1] bg-[#0B0B0F] p-3.5 text-[13px] text-zinc-300 text-center">
          Checkout was canceled — no charge was made. Choose a plan below whenever you&apos;re ready.
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 flex items-start justify-center gap-2 text-[13px] text-amber-100"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-violet-300" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Monthly / Yearly Toggle */}
      <div className="flex justify-center">
        <div className="inline-flex items-center rounded-xl border border-white/[0.13] bg-[#0B0B0F] p-1 text-[13px]">
          <button
            type="button"
            onClick={() => setInterval('month')}
            className={
              'rounded-full px-4 py-1.5 font-medium cursor-pointer transition-colors ' +
              (interval === 'month' ? 'bg-white/[0.12] text-white border border-white/[0.14]' : 'text-zinc-400 hover:text-zinc-200')
            }
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setInterval('year')}
            className={
              'rounded-full px-4 py-1.5 font-medium cursor-pointer transition-colors ' +
              (interval === 'year' ? 'bg-white/[0.12] text-white border border-white/[0.14]' : 'text-zinc-400 hover:text-zinc-200')
            }
          >
            Yearly <span className="font-semibold text-violet-400">(save 20%)</span>
          </button>
        </div>
      </div>

      {/* 4-Column Grid */}
      <div className="mt-7 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
        {/* FREE */}
        <article className="rounded-[26px] border border-white/[0.14] bg-[#0B0B0F]/95 backdrop-blur-xl p-6 sm:p-7 flex flex-col transition-all duration-300 hover:border-violet-400/40">
          <h2 className="text-[22px] font-bold text-white">Free</h2>

          <div className="mt-4 min-h-[82px]">
            <p className="text-[32px] font-extrabold leading-tight tracking-tight text-white">
              € 0 <span className="text-[17px] font-bold">EUR</span>
            </p>
            <p className="mt-1 text-[12px] text-zinc-400">Free forever · No credit card required</p>
          </div>

          {currentPlan === 'free' ? (
            <Link
              href="/studio"
              className="mt-5 block w-full rounded-lg border border-violet-400/35 bg-violet-400/10 py-2.5 text-center text-sm font-semibold text-violet-300 transition-colors hover:bg-violet-400/15"
            >
              Current plan
            </Link>
          ) : (
            <Link
              href={WEB_STUDIO_ENABLED && !authenticated ? '/signup' : '/studio'}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2e2e34] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#3a3a42]"
            >
              {WEB_STUDIO_ENABLED ? 'Get started free' : 'Get Desktop Studio'}
            </Link>
          )}

          <ul className="mt-6 space-y-3 text-[13px] text-zinc-200 flex-1">
            {FREE_FEATURES.map((item) => (
              <li key={item.text} className={'flex items-start gap-2.5 leading-snug ' + (item.included ? '' : 'text-zinc-500')}>
                {item.included ? (
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                ) : (
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                )}
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </article>

        {/* STARTER */}
        <article className="rounded-[26px] border border-white/[0.14] bg-[#0B0B0F]/95 backdrop-blur-xl p-6 sm:p-7 flex flex-col transition-all duration-300 hover:border-white/[0.28]">
          <h2 className="text-[22px] font-bold text-white">Starter</h2>

          <div className="mt-4 min-h-[82px]">
            {interval === 'year' ? (
              <>
                <p className="text-[15px] font-semibold text-zinc-400 line-through">€ 19 EUR</p>
                <p className="text-[32px] font-extrabold leading-tight tracking-tight text-violet-400">
                  € 15 <span className="text-[17px] font-bold">EUR</span>
                  <span className="text-[13px] font-normal text-zinc-400">/mo</span>
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] text-zinc-400">
                  <span>€180 billed annually</span>
                  <span title="Save 21% vs €19/mo billed monthly" className="inline-flex text-zinc-500">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </p>
              </>
            ) : (
              <>
                <p className="text-[32px] font-extrabold leading-tight tracking-tight text-white">
                  € 19 <span className="text-[17px] font-bold">EUR</span>
                  <span className="text-[13px] font-normal text-zinc-400">/mo</span>
                </p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-zinc-400">
                  <span>€19 billed monthly</span>
                  <span title="150 monthly credits · cancel anytime" className="inline-flex text-zinc-500">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </p>
              </>
            )}
          </div>

          {renderPlanButton('starter', interval, false)}

          <ul className="mt-6 space-y-3 text-[13px] text-zinc-200 flex-1">
            {STARTER_FEATURES.map((item) => (
              <li key={item.text} className="flex items-start gap-2.5 leading-snug">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <span className={item.bold ? 'font-bold text-white' : ''}>{item.text}</span>
                  {item.info ? (
                    <span title={item.info} className="inline-flex text-zinc-400">
                      <Info className="h-3.5 w-3.5" />
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </article>

        {/* PRO (Most popular) */}
        <article className="rounded-[26px] border border-cyan-300/50 bg-gradient-to-b from-[#111118] to-[#0B0B0F] p-6 sm:p-7 flex flex-col shadow-[0_0_60px_rgba(34,211,238,0.14),0_0_90px_rgba(124,58,237,0.12),inset_0_1px_0_rgba(255,255,255,0.14)] transition-all duration-300 hover:border-cyan-300/80">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[22px] font-bold text-white">Pro</h2>
            <span className="rounded-full bg-cyan-400/15 border border-cyan-300/40 px-3 py-1 text-[10.5px] font-mono uppercase tracking-[0.12em] text-cyan-200">
              Most popular
            </span>
          </div>

          <div className="mt-3 min-h-[82px]">
            {interval === 'year' ? (
              <>
                <p className="text-[15px] font-semibold text-zinc-400 line-through">€ 49 EUR</p>
                <p className="text-[32px] font-extrabold leading-tight tracking-tight text-violet-400">
                  € 39 <span className="text-[17px] font-bold">EUR</span>
                  <span className="text-[13px] font-normal text-zinc-400">/mo</span>
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] text-zinc-400">
                  <span>€468 billed annually</span>
                  <span title="Save 20% vs €49/mo billed monthly" className="inline-flex text-zinc-500">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </p>
              </>
            ) : (
              <>
                <p className="text-[32px] font-extrabold leading-tight tracking-tight text-white">
                  € 49 <span className="text-[17px] font-bold">EUR</span>
                  <span className="text-[13px] font-normal text-zinc-400">/mo</span>
                </p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-zinc-400">
                  <span>€49 billed monthly</span>
                  <span title="Switch to Yearly to save 20%" className="inline-flex text-zinc-500">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </p>
              </>
            )}
          </div>

          {renderPlanButton('pro', interval, true)}

          <ul className="mt-6 space-y-2.5 text-[13px] text-zinc-200">
            <li className="flex items-start gap-2.5 leading-snug">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
              <div>
                <span className="inline-flex items-center gap-1.5 font-bold text-white">
                  <span>{interval === 'year' ? '3,600 credits' : '300 credits / mo'}</span>
                  <span title="1 credit = 1 processing minute" className="inline-flex text-zinc-400">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </span>
                <p className="text-[11px] text-zinc-400">
                  {interval === 'year' ? 'per year, available instantly' : 'refreshed every month'}
                </p>
              </div>
            </li>
            <li className="flex items-start gap-2.5 leading-snug">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
              <span className="font-medium text-white">1440p QHD &amp; 4K Ultra HD exports</span>
            </li>
            <li className="flex items-start gap-2.5 leading-snug">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
              <span>Team workspace with 2 seats (up to 4)</span>
            </li>
            <li className="flex items-start gap-2.5 leading-snug">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
              <span>2 brand kits (up to 4)</span>
            </li>
            <li className="flex items-start gap-2.5 leading-snug">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
              <span>6 social media connections (up to 12)</span>
            </li>
          </ul>

          <p className="mt-4 mb-2.5 text-[12px] font-semibold text-zinc-400">
            Everything in Starter plan, plus:
          </p>

          <ul className="space-y-2.5 text-[13px] text-zinc-200 flex-1">
            {PRO_EXTRA_FEATURES.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5 leading-snug">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </article>

        {/* BUSINESS */}
        <article className="rounded-[26px] border border-white/[0.14] bg-[#0B0B0F]/95 backdrop-blur-xl p-6 sm:p-7 flex flex-col transition-all duration-300 hover:border-white/[0.28]">
          <h2 className="text-[22px] font-bold text-white">Business</h2>

          <div className="mt-4 min-h-[82px]">
            {interval === 'year' ? (
              <>
                <p className="text-[15px] font-semibold text-zinc-400 line-through">€ 149 EUR</p>
                <p className="text-[32px] font-extrabold leading-tight tracking-tight text-violet-400">
                  € 119 <span className="text-[17px] font-bold">EUR</span>
                  <span className="text-[13px] font-normal text-zinc-400">/mo</span>
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] text-zinc-400">
                  <span>€1,428 billed annually</span>
                  <span title="Save 20% vs €149/mo billed monthly" className="inline-flex text-zinc-500">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </p>
              </>
            ) : (
              <>
                <p className="text-[32px] font-extrabold leading-tight tracking-tight text-white">
                  € 149 <span className="text-[17px] font-bold">EUR</span>
                  <span className="text-[13px] font-normal text-zinc-400">/mo</span>
                </p>
                <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-zinc-400">
                  <span>€149 billed monthly</span>
                  <span title="Switch to Yearly to save 20%" className="inline-flex text-zinc-500">
                    <Info className="h-3.5 w-3.5" />
                  </span>
                </p>
              </>
            )}
          </div>

          {renderPlanButton('business', interval, false)}

          <p className="mt-6 mb-3 text-[12px] font-semibold text-zinc-300">
            Everything in Pro plan, plus:
          </p>

          <ul className="space-y-3 text-[13px] text-zinc-200 flex-1">
            {BUSINESS_FEATURES.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5 leading-snug">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </article>
      </div>

      {/* Bottom Compare Button */}
      <div className="mt-8 flex justify-center">
        <a
          href="#compare"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#25252b] px-4 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-[#303038]"
        >
          Compare all features and plans
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}
