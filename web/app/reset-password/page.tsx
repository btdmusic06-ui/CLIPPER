'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { PageShell } from '../components/PageShell';
import { ClipperLogo } from '../components/ClipperLogo';
import { ApiError, resetPassword } from '../lib/authClient';

function ResetForm() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="py-16 px-4">
      <div className="max-w-md mx-auto rounded-[24px] border border-white/[0.13] bg-[#0B0B0F] p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <ClipperLogo />
          <h1 className="mt-5 text-2xl font-semibold text-white">Choose a new password</h1>
          <p className="mt-1.5 text-[13px] text-zinc-400">
            Paste your reset token and set a strong password (12+ characters).
          </p>
        </div>

        {done ? (
          <div className="mt-6 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-[13px] text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
            <div>
              <p>Your password has been updated and old sessions were signed out.</p>
              <Link href="/login" className="mt-2 inline-block text-white underline underline-offset-4">
                Sign in with your new password →
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            {error ? (
              <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-[13px] text-rose-200">
                {error}
              </p>
            ) : null}
            <div>
              <label htmlFor="rp-token" className="block text-[12px] font-medium text-zinc-300 mb-1.5">
                Reset token
              </label>
              <input
                id="rp-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste token"
                className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>
            <div>
              <label htmlFor="rp-pass" className="block text-[12px] font-medium text-zinc-300 mb-1.5">
                New password
              </label>
              <input
                id="rp-pass"
                type="password"
                required
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 12 characters"
                className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-white text-black text-[14px] font-semibold py-2.5 hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Update password
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

export default function ResetPasswordPage() {
  return (
    <PageShell>
      <Suspense fallback={<section className="py-20 text-center text-zinc-400 text-sm">Loading...</section>}>
        <ResetForm />
      </Suspense>
    </PageShell>
  );
}
