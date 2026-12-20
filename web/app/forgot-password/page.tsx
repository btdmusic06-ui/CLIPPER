'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { PageShell } from '../components/PageShell';
import { ClipperLogo } from '../components/ClipperLogo';
import { ApiError, forgotPassword } from '../lib/authClient';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await forgotPassword(email);
      setDone(res.message || 'If an account matches that email, a reset token has been generated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to request password reset.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageShell>
      <section className="py-16 px-4">
        <div className="max-w-md mx-auto rounded-[24px] border border-white/[0.08] bg-[#0e0e10] p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <ClipperLogo />
            <h1 className="mt-5 text-2xl font-semibold text-white">Reset your password</h1>
            <p className="mt-1.5 text-[13px] text-zinc-400">
              Enter your account email to request a password reset link.
            </p>
          </div>

          {done ? (
            <div className="mt-6 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-[13px] text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
              <div>
                <p>{done}</p>
                <Link href="/reset-password" className="mt-2 inline-block text-white underline underline-offset-4">
                  Already have a reset token? Set a new password →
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
                <label htmlFor="fp-email" className="block text-[12px] font-medium text-zinc-300 mb-1.5">
                  Email
                </label>
                <input
                  id="fp-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="w-full rounded-xl border border-white/[0.1] bg-black/70 px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-lime-400/60"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-white text-black text-[14px] font-semibold py-2.5 hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Send reset instructions
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-[13px] text-zinc-400">
            <Link href="/login" className="inline-flex items-center gap-1.5 hover:text-white">
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to sign in
            </Link>
          </p>
        </div>
      </section>
    </PageShell>
  );
}
