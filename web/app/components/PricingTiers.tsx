'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Check, CreditCard, Loader2, Sparkles, WifiOff } from 'lucide-react';
import { useAuth } from './AuthProvider';
import {
  ApiError,
  createCheckout,
  normalizePlan,
  type BillingInterval,
  type PlanId,
} from '../lib/authClient';

type TierCardDef = {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyUsd: number;
  annualUsd: number;
  minutes: string;
  maxRes: string;
  highlight?: boolean;
  features: string[];
};

const TIERS: TierCardDef[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Try CLIPPER locally with core clipping and captions.',
    monthlyUsd: 0,
    annualUsd: 0,
    minutes: '30 min / mo',
    maxRes: '720p export',
    features: [
      '30 monthly processing minutes',
      'Up to 720p MP4 export (with CLIPPER badge)',
      'Core clipping, Faster-Whisper captions & active-speaker reframe',
      '1 basic Brand Kit',
      'Browse Inspiration Gallery templates',
    ],
  },
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For solo creators publishing polished clips every week.',
    monthlyUsd: 19,
    annualUsd: 180,
    minutes: '150 min / mo',
    maxRes: '1080p export',
    features: [
      '150 monthly processing minutes',
      'Watermark-free 1080p exports',
      'Full Brand Kit & custom assets',
      'AI Speech Enhancement (LUFS/RMS)',
      'AI Thumbnail Generator (16:9, 9:16, 1:1)',
      'B-Roll library & suggestions',
      'Social copy & publishing scheduler',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'Full Wave A + B studio, AI Producer, and developer automation.',
    monthlyUsd: 49,
    annualUsd: 468,
    minutes: '500 min / mo',
    maxRes: '4K export',
    highlight: true,
    features: [
      '500 monthly processing minutes',
      'Watermark-free 4K (2160p) exports',
      'AI Producer, Reference Style & revision comments',
      'ClipAnything visual search & FTS5 Catalog Search',
      'AI Video Dubbing (offline TTS + burned captions)',
      'FCPXML 1.9 export & batch ZIP',
      'Publish & apply Gallery templates',
      'REST API keys, webhooks & MCP (60 req/min)',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    tagline: 'For agencies and media teams running shared workspaces.',
    monthlyUsd: 149,
    annualUsd: 1428,
    minutes: '1,500 min / mo',
    maxRes: '4K export',
    features: [
      '1,500 monthly processing minutes',
      'Everything in Pro, watermark-free 4K exports',
      'Team Workspaces, RBAC & Audit Logs (up to 10 seats)',
      'Shared Brand Kits across workspace projects',
      'Higher REST API & MCP throughput (300 req/min)',
    ],
  },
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

  // Exact annual discount computed from Pro monthly vs annual ($49*12 = 588 vs 468 -> 20%)
  const proDiscountPct = Math.round(((49 * 12 - 468) / (49 * 12)) * 100);

  async function handleCheckout(planId: Exclude<PlanId, 'free'>) {
    setError(null);
    setBusyPlan(planId);
    try {
      const res = await createCheckout(planId, interval);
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

  return (
    <div>
      {checkoutCanceled ? (
        <div className="mb-6 max-w-3xl mx-auto rounded-2xl border border-white/[0.1] bg-[#0e0e10] p-4 text-[13px] text-zinc-300 text-center">
          Checkout was canceled — no charge was made. You can choose a plan below whenever you&apos;re ready.
        </div>
      ) : null}

      {!configured ? (
        <div className="mb-6 max-w-4xl mx-auto rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 flex items-start gap-3 text-[13px] text-amber-100">
          {backendOffline ? (
            <WifiOff className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
          ) : (
            <CreditCard className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
          )}
          <p className="leading-relaxed">
            {backendOffline
              ? 'Local CLIPPER backend is offline (python -m clipper.serve). Showing proposed plan tiers — connect a configured backend instance to start Stripe Checkout.'
              : 'Stripe billing is not configured on this instance. Free local accounts are active; configure Stripe environment variables to enable paid Checkout.'}
          </p>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-6 max-w-3xl mx-auto rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-start gap-2.5 text-[13px] text-rose-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex justify-center">
        <div className="inline-flex items-center rounded-full border border-white/10 bg-[#0e0e10] p-1 text-[13px]">
          <button
            type="button"
            onClick={() => setInterval('month')}
            className={
              'rounded-full px-4 py-1.5 cursor-pointer transition-colors ' +
              (interval === 'month' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white')
            }
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setInterval('year')}
            className={
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 cursor-pointer transition-colors ' +
              (interval === 'year' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white')
            }
          >
            Annual
            <span
              className={
                'rounded-full px-1.5 py-0.5 text-[10px] font-mono ' +
                (interval === 'year'
                  ? 'bg-lime-300 text-black font-bold'
                  : 'bg-lime-400/15 text-lime-300')
              }
            >
              Save {proDiscountPct}%
            </span>
          </button>
        </div>
      </div>

      <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 max-w-6xl mx-auto">
        {TIERS.map((tier) => {
          const isCurrent = currentPlan === tier.id;
          const isFree = tier.id === 'free';
          const planFromStatus = billingStatus.plans.find((p) => p.id === tier.id);
          const intervalEnabled =
            !isFree &&
            configured &&
            (planFromStatus?.intervals ? Boolean(planFromStatus.intervals[interval]) : Boolean(planFromStatus?.checkout_enabled));

          const displayMonthly =
            isFree ? 0 : interval === 'year' ? Math.round(tier.annualUsd / 12) : tier.monthlyUsd;

          return (
            <div
              key={tier.id}
              className={
                'rounded-[22px] border p-5 flex flex-col ' +
                (tier.highlight
                  ? 'border-lime-300/40 bg-[#141517] shadow-[0_0_50px_rgba(190,242,100,0.06)]'
                  : 'border-white/[0.08] bg-[#0e0e10]')
              }
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-semibold text-white">{tier.name}</h2>
                {isCurrent ? (
                  <span className="rounded-full bg-lime-400/15 border border-lime-400/35 text-lime-300 text-[10px] font-mono uppercase px-2 py-0.5">
                    Current plan
                  </span>
                ) : tier.highlight ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-lime-300 text-black text-[10px] font-bold uppercase px-2 py-0.5">
                    <Sparkles className="w-3 h-3" />
                    Popular
                  </span>
                ) : null}
              </div>

              <p className="mt-1.5 text-[13px] text-zinc-400 min-h-[38px]">{tier.tagline}</p>

              <div className="mt-4">
                <p className="text-3xl font-semibold text-white">
                  ${displayMonthly}
                  <span className="text-[13px] font-normal text-zinc-500"> / mo</span>
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {isFree
                    ? 'Free local tier · no card required'
                    : interval === 'year'
                      ? `Billed annually ($${tier.annualUsd.toLocaleString()}/yr)`
                      : 'Billed monthly · cancel anytime'}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-mono">
                <span className="rounded-md bg-white/[0.06] border border-white/[0.08] px-2 py-0.5 text-zinc-200">
                  {tier.minutes}
                </span>
                <span className="rounded-md bg-white/[0.06] border border-white/[0.08] px-2 py-0.5 text-zinc-300">
                  {tier.maxRes}
                </span>
              </div>

              <ul className="mt-4 space-y-2 flex-1">
                {tier.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2 text-[12.5px] text-zinc-300 leading-snug">
                    <Check className="w-4 h-4 text-lime-300 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6">
                {isCurrent ? (
                  <Link
                    href="/account/billing"
                    className="block w-full rounded-full border border-lime-400/35 bg-lime-400/10 text-center text-[13px] font-semibold text-lime-300 py-2.5 hover:bg-lime-400/15 transition-colors"
                  >
                    Manage in Billing →
                  </Link>
                ) : isFree ? (
                  <Link
                    href={authenticated ? '/studio' : '/signup'}
                    className="block w-full rounded-full border border-white/15 text-center text-[13px] font-semibold text-white py-2.5 hover:bg-white/[0.08] transition-colors"
                  >
                    {authenticated ? 'Open Studio' : 'Get started free'}
                  </Link>
                ) : !configured || !intervalEnabled ? (
                  <button
                    type="button"
                    disabled
                    className="w-full rounded-full border border-white/10 bg-white/[0.04] text-zinc-500 text-[13px] font-semibold py-2.5 cursor-not-allowed"
                  >
                    Billing not configured
                  </button>
                ) : !authenticated ? (
                  <Link
                    href={`/signup?plan=${tier.id}&interval=${interval}`}
                    className={
                      'block w-full rounded-full text-center text-[13px] font-semibold py-2.5 transition-colors ' +
                      (tier.highlight
                        ? 'bg-lime-300 text-black hover:bg-lime-200'
                        : 'bg-white text-black hover:bg-zinc-200')
                    }
                  >
                    Start {tier.name}
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={busyPlan !== null}
                    onClick={() => handleCheckout(tier.id as Exclude<PlanId, 'free'>)}
                    className={
                      'w-full inline-flex items-center justify-center gap-2 rounded-full text-[13px] font-semibold py-2.5 transition-colors cursor-pointer disabled:opacity-60 ' +
                      (tier.highlight
                        ? 'bg-lime-300 text-black hover:bg-lime-200'
                        : 'bg-white text-black hover:bg-zinc-200')
                    }
                  >
                    {busyPlan === tier.id ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Opening Checkout...
                      </>
                    ) : (
                      `Upgrade to ${tier.name}`
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
