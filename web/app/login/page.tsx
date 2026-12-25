'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageShell } from '../components/PageShell';
import { useAuth } from '../components/AuthProvider';
import { ApiError, isSafeNextPath, login, register } from '../lib/authClient';
import { providerLabel } from '@studio/components/ProviderSignIn';
import { SoftAuthCard } from '@studio/components/SoftAuthCard';
import { PhoneQrSignIn } from '../components/PhoneQrSignIn';
import { isPairPath, rememberPairReturn } from '../lib/qrSignIn';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh, backendOffline, authenticated, account } = useAuth();

  const rawNext = searchParams.get('next');
  const provider = searchParams.get('link');
  const providerName = providerLabel(provider);
  const safeNext = isSafeNextPath(rawNext) ? rawNext : '/studio';

  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    if (isPairPath(safeNext)) rememberPairReturn(safeNext);
  }, [safeNext]);

  async function handlePhoneSignIn() {
    await refresh();
    router.replace(safeNext);
    router.refresh();
  }

  async function handleSignIn(email: string, password: string) {
    setStatusNote(null);
    try {
      await login(email, password, providerName && provider ? provider : undefined);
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

  async function handleJoin(displayName: string, email: string, password: string) {
    setStatusNote(null);
    try {
      await register(email, password, displayName);
      await login(email, password);
      await refresh();
      setStatusNote('Account created — entering Studio...');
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

  return (
    <SoftAuthCard
      initialMode="signin"
      allowJoin={!providerName}
      linkProviderLabel={providerName}
      showProviders={!providerName}
      phoneSignIn={!providerName && !isPairPath(safeNext) ? <PhoneQrSignIn onSignedIn={handlePhoneSignIn} /> : undefined}
      backendOffline={backendOffline}
      oauthError={searchParams.has('oauth')}
      alreadySignedIn={authenticated && account ? { email: account.email, continueHref: safeNext } : null}
      statusNote={statusNote}
      onSignIn={handleSignIn}
      onJoin={handleJoin}
    />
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
