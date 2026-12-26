import { Kicker, PageShell } from '../components/PageShell';

export const metadata = {
  title: 'Privacy Policy — CLIPEX',
  description: 'How CLIPEX collects, protects, retains, exports, and deletes your account and video data.',
};

function PolicyLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-white underline underline-offset-4 hover:text-zinc-300">
      {children}
    </a>
  );
}

export default function PrivacyPage() {
  return (
    <PageShell tone="editorial">
      <article className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-8 text-zinc-300">
        <header>
          <Kicker>Legal &amp; GDPR</Kicker>
          <h1 className="mt-2 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white">Privacy Policy</h1>
          <p className="mt-2 text-sm text-zinc-400">Last updated: December 24, 2026</p>
        </header>

        <section className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-lg font-semibold text-white">1. Data We Process</h2>
          <p>
            CLIPEX processes your account email, optional display name, hashed password (or linked OAuth subject ID),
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
            Subscription and credit pack payments are processed by Stripe; CLIPEX never stores full card numbers.
            Essential HttpOnly session cookies are used strictly for authentication and CSRF protection.
          </p>
        </section>

        <section id="youtube" className="space-y-3 text-sm leading-relaxed scroll-mt-24">
          <h2 className="text-lg font-semibold text-white">5. YouTube &amp; Google Data</h2>
          <p>
            Connecting a YouTube channel is optional. CLIPEX uses YouTube API Services to publish your clips to it. YouTube watch-page video retrieval is not supported. Use an original file you own or are authorized to edit.
            YouTube&apos;s <PolicyLink href="https://www.youtube.com/t/terms">Terms of Service</PolicyLink> and
            the <PolicyLink href="https://policies.google.com/privacy">Google Privacy Policy</PolicyLink> also apply.
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong>What we access:</strong> Your channel&apos;s ID, name, handle, and picture, and the view, like, and comment counts of videos you published with CLIPEX. We never see your Google password.</li>
            <li><strong>How we use it:</strong> To show which channel is connected, to upload the clips you choose with the title, description, thumbnail, and privacy setting you choose, and to show how those videos perform.</li>
            <li><strong>What we store:</strong> While you remain authorized, we retain channel details, encrypted authorization tokens, a record of your posts, and the latest raw per-video counts you request. We do not combine YouTube counts into cross-platform scores or calculated performance metrics. YouTube API metadata and counts are refreshed or removed within 30 days; old links/counts may disappear while your original projects and own writing remain. Authorization and channel identity are checked periodically while the service is online. The installed app may retain a private local copy and reconciles or clears it when it reconnects.</li>
            <li><strong>Who we share it with:</strong> We send clips and their details to YouTube to publish them. We don&apos;t sell your Google data, use it for advertising, or use it to train AI models.</li>
            <li><strong>How to disconnect:</strong> Choose Disconnect in Social accounts. We remove the stored grant, channel details and links/counts of your YouTube posts, cancel pending transfers, and request revocation at Google immediately. A transfer already underway may finish. If Google is unreachable, an encrypted token is kept only for revocation retries for up to seven days; you may also revoke access directly at Google. Different authorizations for the same channel are checked independently; revoking a shared Google grant may affect other connections using it. Your own titles, dates and editing projects remain; this does not delete videos from YouTube.</li>
            <li><strong>How to delete everything:</strong> Delete your CLIPEX account from Account &amp; Billing to remove your hosted social data and request revocation. When the installed app can reach the hosted service, it removes copies of missing or unauthorized YouTube connections; if the PC is offline, open it and use Disconnect once online to reconcile. The application cannot access an offline computer to remove its local records remotely. To request deletion or help, use the support link below.</li>
            <li><strong>How to remove access at Google:</strong> If authorization is withdrawn or expires, CLIPEX removes affected YouTube API data when detected. You can also withdraw CLIPEX&apos;s access at any time in your <PolicyLink href="https://security.google.com/settings/security/permissions">Google security settings</PolicyLink>.</li>
          </ul>
          <p>
            CLIPEX&apos;s use and transfer of information received from Google APIs adheres to
            the <PolicyLink href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</PolicyLink>,
            including the Limited Use requirements.
          </p>
          <p>
            Questions or complaints about your data? Send a support ticket from{' '}
            <a href="/account/billing" className="text-white underline underline-offset-4 hover:text-zinc-300">Account &amp; Billing</a>.
          </p>
        </section>
      </article>
    </PageShell>
  );
}
