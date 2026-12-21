import { Kicker, PageShell } from '../components/PageShell';

export const metadata = {
  title: 'Privacy Policy — CLIPPER',
  description: 'How CLIPPER collects, protects, retains, exports, and deletes your account and video data.',
};

export default function PrivacyPage() {
  return (
    <PageShell tone="editorial">
      <article className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-8 text-zinc-300">
        <header>
          <Kicker>Legal &amp; GDPR</Kicker>
          <h1 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white">Privacy Policy</h1>
          <p className="mt-2 text-sm text-zinc-400">Last updated: December 20, 2026</p>
        </header>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold text-white">1. Data We Process</h2>
          <p>
            CLIPPER processes your account email, optional display name, hashed password (or linked OAuth subject ID),
            uploaded videos, generated clips, transcripts, editing preferences, usage ledger, and billing status needed
            to deliver video clipping and editing services.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold text-white">2. Storage &amp; Isolation</h2>
          <p>
            Uploaded media and exported clips are stored privately under tenant-scoped prefixes and accessed only
            through authenticated sessions or short-lived signed URLs. Other users cannot access your projects,
            storage objects, invoices, or exports.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold text-white">3. Your GDPR Rights</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong>Access &amp; Portability:</strong> Download a complete JSON archive of your account data anytime from Account &amp; Billing.</li>
            <li><strong>Deletion &amp; Erasure:</strong> Delete individual projects or permanently erase your entire account and associated media with password confirmation.</li>
            <li><strong>Retention Control:</strong> Configure your project data retention period (1 to 3650 days) in Account Settings.</li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold text-white">4. Payments &amp; Cookies</h2>
          <p>
            Subscription and credit pack payments are processed by Stripe; CLIPPER never stores full card numbers.
            Essential HttpOnly session cookies are used strictly for authentication and CSRF protection.
          </p>
        </section>
      </article>
    </PageShell>
  );
}
