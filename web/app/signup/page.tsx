'use client';

import { CLIPEX_FREE } from '../lib/freeMode';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageShell } from '../components/PageShell';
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
import { SoftAuthCard } from '@studio/components/SoftAuthCard';
import { PhoneQrSignIn } from '../components/PhoneQrSignIn';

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
  const requestedPlan = CLIPEX_FREE || billingStatus.free_mode ? null : parseRequestedPlan(searchParams.get('plan'));
  const requestedInterval = parseRequestedInterval(searchParams.get('interval'));

  const [statusNote, setStatusNote] = useState<string | null>(null);

  async function handleJoin(displayName: string, email: string, password: string) {
    setStatusNote(null);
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

      window.setTimeout(() => {
        router.push(safeNext);
        router.refresh();
      }, 650);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) throw new Error('An account with this email already exists. Try signing in instead.');
        if (err.status === 429) throw new Error('Too many registration attempts — try again shortly.');
        if (err.offline) throw new Error('Local CLIPEX backend is unreachable. Start it with python -m clipper.serve.');
        throw new Error(err.message);
      }
      throw new Error('Could not create account. Check that the CLIPEX backend is running.');
    }
  }

  async function handleSignIn(email: string, password: string) {
    setStatusNote(null);
    try {
      await login(email, password);
      await refresh();
      window.setTimeout(() => {
        router.push(safeNext);
        router.refresh();
      }, 650);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) throw new Error('Invalid email or password.');
        if (err.status === 429) throw new Error('Too many attempts — try again shortly.');
        if (err.offline) throw new Error('Local CLIPEX backend is unreachable. Start it with python -m clipper.serve.');
        throw new Error(err.message);
      }
      throw new Error('Could not sign in. Check that the CLIPEX backend is running.');
    }
  }

  async function handlePhoneSignIn() {
    await refresh();
    router.replace(safeNext);
    router.refresh();
  }

  const planNotice =
    requestedPlan && billingStatus.configured
      ? `Start free, then continue to ${planLabel(requestedPlan)} (${requestedInterval === 'year' ? 'Annual' : 'Monthly'})`
      : (CLIPEX_FREE || billingStatus.free_mode) ? 'Free Studio · No payment required' : 'Free plan · 120 min/day · No card required';

  return (
    <SoftAuthCard
      initialMode="join"
      allowJoin
      showProviders
      phoneSignIn={<PhoneQrSignIn onSignedIn={handlePhoneSignIn} />}
      backendOffline={backendOffline}
      statusNote={statusNote}
      planNotice={planNotice}
      onSignIn={handleSignIn}
      onJoin={handleJoin}
    />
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
