'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, Loader2, WifiOff } from 'lucide-react';
import { PageShell } from '../components/PageShell';
import { ClipperLogo } from '../components/ClipperLogo';
import { useAuth } from '../components/AuthProvider';
import { ApiError, isSafeNextPath, login } from '../lib/authClient';
import { ProviderSignIn, providerLabel } from '@studio/components/ProviderSignIn';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh, backendOffline, authenticated, account } = useAuth();

  const rawNext = searchParams.get('next');
  const provider = searchParams.get('link');
  const providerName = providerLabel(provider);
  const safeNext = isSafeNextPath(rawNext) ? rawNext : '/studio';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await login(email, password, providerName && provider ? provider : undefined);
      await refresh();
      router.push(safeNext);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Invalid email or password.');
        } else if (err.status === 429) {
          setError('Too many attempts — try again shortly.');
        } else if (err.offline) {
          setError('Local CLIPPER backend is unreachable. Start it with python -m clipper.serve.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Could not sign in. Check that the CLIPPER backend is running.');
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
              {providerName ? 'Connect ' + providerName : 'Sign in to CLIPPER'}
            </h1>
            <p className="mt-1.5 text-[13px] text-zinc-400">
              {providerName ? 'Enter your approved CLIPPER email and password once to link this sign-in method. Only continue if you just signed in with ' + providerName + '.' : 'Access your projects, Brand Kit, and billing settings.'}
            </p>
          </div>

          {searchParams.has('oauth') && <p role="alert" className="mt-4 text-sm text-amber-200">Provider sign-in did not finish. Try again or sign in with your approved CLIPPER account.</p>}
          {!providerName && <ProviderSignIn />}
          {backendOffline ? (
            <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-[12px] text-amber-200 flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <div>
                <p className="font-medium text-amber-100">Local backend offline</p>
                <p className="mt-0.5 text-amber-200/80 leading-relaxed">
                  Authentication requires the local FastAPI engine. Start it with{' '}
                  <code className="font-mono text-amber-100">python -m clipper.serve</code> and try again.
                </p>
              </div>
            </div>
          ) : null}

          {authenticated && account && !providerName ? (
            <div className="mt-5 rounded-xl border border-lime-400/25 bg-lime-400/10 p-3.5 text-[12px] text-lime-200 flex items-center justify-between gap-3">
              <span className="truncate">Signed in as {account.email}</span>
              <Link
                href={safeNext}
                className="shrink-0 font-semibold text-lime-300 hover:text-lime-200 underline underline-offset-4"
              >
                Continue →
              </Link>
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
              <label htmlFor="login-email" className="block text-[12px] font-medium text-zinc-300 mb-1.5">
                Email
              </label>
              <input
                id="login-email"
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
                <label htmlFor="login-password" className="block text-[12px] font-medium text-zinc-300">
                  Password
                </label>
                <Link href="/forgot-password" className="text-[11px] text-zinc-400 hover:text-lime-300 transition-colors">
                  Forgot password?
                </Link>
              </div>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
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
                  Signing in...
                </>
              ) : (
                <>
                  {providerName ? 'Connect ' + providerName + ' and sign in' : 'Sign in'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-[13px] text-zinc-400">
            New to CLIPPER?{' '}
            <Link
              href={rawNext && isSafeNextPath(rawNext) ? `/signup?next=${encodeURIComponent(rawNext)}` : '/signup'}
              className="text-white hover:text-lime-300 font-medium underline underline-offset-4"
            >
              Create a free account
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

export default function LoginPage() {
  return (
    <PageShell>
      <Suspense
        fallback={
          <section className="py-20 px-4 text-center text-[13px] text-zinc-400">
            Loading sign-in...
          </section>
        }
      >
        <LoginForm />
      </Suspense>
    </PageShell>
  );
}
