'use client';

import Link from 'next/link';
import { AlertTriangle, Lock, Sparkles, X } from 'lucide-react';
import { useAuth, type UpgradePrompt } from './AuthProvider';
import { planLabel } from '../lib/authClient';
import { CLIPEX_FREE } from '../lib/freeMode';

export function UpgradeGate({
  feature,
  requiredPlan = 'pro',
  title,
  description,
  fallback,
  children,
}: {
  feature: string;
  requiredPlan?: string;
  title?: string;
  description?: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { account, openUpgradePrompt } = useAuth();
  const hasFeature = Boolean(account?.entitlements?.features?.includes(feature));

  if (hasFeature) {
    return <>{children}</>;
  }

  if (CLIPEX_FREE || account?.free_mode) {
    return fallback !== undefined ? <>{fallback}</> : <p className="text-sm text-zinc-400">This feature is unavailable on the current engine.</p>;
  }

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }

  const currentPlan = account?.plan || 'free';
  return (
    <div className="rounded-2xl border border-white/[0.13] bg-[#0B0B0F] p-5 text-left">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 shrink-0 rounded-xl bg-cyan-400/10 border border-cyan-400/25 flex items-center justify-center text-cyan-300">
          <Lock className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-white">
            {title || `Requires ${planLabel(requiredPlan)} plan`}
          </p>
          <p className="mt-1 text-[13px] text-zinc-400 leading-relaxed">
            {description ||
              `Your current ${planLabel(currentPlan)} plan does not include this capability. Upgrade to ${planLabel(requiredPlan)} or higher to unlock it.`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1.5 rounded-full bg-cyan-300 text-black text-[12px] font-semibold px-3.5 py-1.5 hover:bg-violet-200 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              View plans
            </Link>
            <button
              type="button"
              onClick={() =>
                openUpgradePrompt({
                  kind: 'feature',
                  message:
                    description ||
                    `This capability requires the ${planLabel(requiredPlan)} plan or higher.`,
                  feature,
                  currentPlan,
                  requiredPlan,
                  upgradeUrl: '/pricing',
                })
              }
              className="text-[12px] text-zinc-400 hover:text-white underline underline-offset-4 cursor-pointer"
            >
              Why is this locked?
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function UpgradeModal({
  prompt,
  onClose,
}: {
  prompt: UpgradePrompt;
  onClose: () => void;
}) {
  const { account } = useAuth();
  const isPastDue = account?.subscription?.status === 'past_due';
  const targetHref = isPastDue ? '/account/billing' : prompt.upgradeUrl || '/pricing';
  const ctaLabel = isPastDue ? 'Update payment method' : 'View upgrade plans';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clipper-upgrade-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#0B0B0F] p-6 shadow-[0_24px_80px_rgba(4,7,24,0.32)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close upgrade dialog"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-cyan-400/10 border border-cyan-400/25 flex items-center justify-center text-cyan-300">
            {prompt.kind === 'quota' || isPastDue ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
          </span>
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
              {isPastDue
                ? 'Payment past due'
                : prompt.kind === 'quota'
                  ? 'Monthly quota reached'
                  : 'Plan upgrade required'}
            </p>
            <h2 id="clipper-upgrade-modal-title" className="text-[17px] font-semibold text-white">
              {prompt.kind === 'quota'
                ? 'Not enough processing minutes'
                : `Unlock with ${planLabel(prompt.requiredPlan || 'pro')}`}
            </h2>
          </div>
        </div>

        <p className="mt-3 text-[13px] text-zinc-300 leading-relaxed">{prompt.message}</p>

        <div className="mt-4 rounded-xl border border-white/[0.13] bg-black/60 p-3.5 text-[12px] space-y-1.5">
          <div className="flex items-center justify-between text-zinc-400">
            <span>Current plan</span>
            <span className="font-mono text-white">{planLabel(prompt.currentPlan || account?.plan)}</span>
          </div>
          {prompt.requiredPlan ? (
            <div className="flex items-center justify-between text-zinc-400">
              <span>Required plan</span>
              <span className="font-mono text-cyan-300">{planLabel(prompt.requiredPlan)}</span>
            </div>
          ) : null}
          {prompt.kind === 'quota' && typeof prompt.remaining === 'number' ? (
            <div className="flex items-center justify-between text-zinc-400">
              <span>Minutes remaining</span>
              <span className="font-mono text-violet-300">
                {prompt.remaining} min{typeof prompt.requiredMinutes === 'number' ? ` (need ${prompt.requiredMinutes} min)` : ''}
              </span>
            </div>
          ) : null}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/15 px-4 py-2 text-[13px] text-zinc-300 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            Not now
          </button>
          <Link
            href={targetHref}
            onClick={onClose}
            className="rounded-full bg-cyan-300 text-black text-[13px] font-semibold px-4 py-2 hover:bg-violet-200 transition-colors"
          >
            {ctaLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
