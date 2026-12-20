'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, WifiOff } from 'lucide-react';
import { PageShell } from '../components/PageShell';
import { ClipperLogo } from '../components/ClipperLogo';
import { useAuth } from '../components/AuthProvider';
import {
  ApiError,
  createCheckout,
  isSafeNextPath,
  login,
  planLabel,
  register,
  type BillingInterval,
  type PlanId,
} from '../lib/authClient';

function parseRequestedPlan(raw: string | null): Exclude<PlanId, 'free'> | null {
  if (raw === 'starter' || raw === 'pro' || raw === 'business') return raw;
  return null;
}

function parseRequestedInterval(raw: string | null): BillingInterval {
  return raw === 'year' ? 'year' : 'month';
}

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh, billingStatus, backendOffline } = useAuth();

  const rawNext = searchParams.get('next');
  const safeNext = isSafeNextPath(rawNext) ? rawNext : '/studio';
  const requestedPlan = parseRequestedPlan(searchParams.get('plan'));
  const requestedInterval = parseRequestedInterval(searchParams.get('interval'));

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pwLen = password.length;
  const pwValid = pwLen >= 12 && pwLen <= 128;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusNote(null);

    if (!email.trim()) {
      setError('Enter a valid email address.');
      return;
    }
    if (!pwValid) {
      setError('Password must be between 12 and 128 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await register(email, password, displayName);
      await login(email, password);
      await refresh();

      if (requestedPlan && billingStatus.configured) {
        setStatusNote(`Account created. Opening Stripe Checkout for ${planLabel(requestedPlan)}...`);
        try {
          const checkout = await createCheckout(requestedPlan, requestedInterval);
          window.location.assign(checkout.url);
          return;
        } catch {
          router.push('/pricing');
          router.refresh();
          return;
        }
      }

      router.push(safeNext);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setError('An account with this email already exists. Try signing in instead.');
        } else if (err.status === 429) {
          setError('Too many registration attempts — try again shortly.');
        } else if (err.offline) {
          setError('Local CLIPPER backend is unreachable. Start it with python -m clipper.serve.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Could not create account. Check that the CLIPPER backend is running.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="py-14 sm:py-20 px-4">
      <div className="max-w-md mx-auto">
        <div className="rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.6)]">
          <div className="flex flex-col items-center text-center">
            <ClipperLogo />
            <h1 className="mt-5 text-2xl font-semibold tracking-[-0.02em] text-white">
              Create your CLIPPER account
            </h1>
            <p className="mt-1.5 text-[13px] text-zinc-400">
              {requestedPlan && billingStatus.configured
                ? `Start with a free account, then continue to ${planLabel(requestedPlan)} (${requestedInterval === 'year' ? 'Annual' : 'Monthly'}) checkout.`
                : 'Starts on the Free plan (30 min/month). No card required.'}
            </p>
          </div>

          {backendOffline ? (
            <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-[12px] text-amber-200 flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <div>
                <p className="font-medium text-amber-100">Local backend offline</p>
                <p className="mt-0.5 text-amber-200/80 leading-relaxed">
                  Account creation requires the local FastAPI engine. Start it with{' '}
                  <code className="font-mono text-amber-100">python -m clipper.serve</code> and try again.
                </p>
              </div>
            </div>
          ) : null}

          {statusNote ? (
            <div className="mt-5 rounded-xl border border-lime-400/30 bg-lime-400/10 p-3.5 text-[13px] text-lime-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-lime-300" />
              <span>{statusNote}</span>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-[13px] text-rose-200 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="signup-name" className="block text-[12px] font-medium text-zinc-300 mb-1.5">
                Display name <span className="text-zinc-500 font-normal">(optional)</span>
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-lime-400/60"
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-[12px] font-medium text-zinc-300 mb-1.5">
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com"
                className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-lime-400/60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="signup-password" className="text-[12px] font-medium text-zinc-300">
                  Password
                </label>
                <span
                  className={
                    'text-[11px] font-mono ' +
                    (pwLen === 0 ? 'text-zinc-500' : pwValid ? 'text-lime-300' : 'text-amber-300')
                  }
                >
                  {pwLen}/128 · min 12 chars
                </span>
              </div>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 12 characters"
                className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-lime-400/60"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-lime-300 text-black text-[14px] font-semibold py-2.5 hover:bg-lime-200 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Creating account...
                </>
              ) : (
                <>
                  {requestedPlan && billingStatus.configured
                    ? `Create account & continue to ${planLabel(requestedPlan)}`
                    : 'Create free account'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-[13px] text-zinc-400">
            Already have an account?{' '}
            <Link
              href={rawNext && isSafeNextPath(rawNext) ? `/login?next=${encodeURIComponent(rawNext)}` : '/login'}
              className="text-white hover:text-lime-300 font-medium underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

export default function SignupPage() {
  return (
    <PageShell>
      <Suspense
        fallback={
          <section className="py-20 px-4 text-center text-[13px] text-zinc-400">
            Loading sign-up...
          </section>
        }
      >
        <SignupForm />
      </Suspense>
    </PageShell>
  );
}
