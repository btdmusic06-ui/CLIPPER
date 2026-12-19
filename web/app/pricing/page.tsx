import { Kicker, PageShell } from '../components/PageShell';
import { PricingTiers } from '../components/PricingTiers';

export default function PricingPage() {
  return (
    <PageShell>
      <section className="pt-14 pb-16 px-4 max-w-6xl mx-auto">
        <div className="text-center">
          <Kicker>Pricing</Kicker>
          <h1 className="mt-3 text-4xl sm:text-5xl font-semibold tracking-[-0.03em] text-white">Simple plans for every workflow.</h1>
          <p className="mt-3 text-[15px] text-zinc-400">CLIPPER runs on your own machine. Every plan is free while the local beta runs.</p>
        </div>
        <div className="mt-8"><PricingTiers /></div>
      </section>
    </PageShell>
  );
}
