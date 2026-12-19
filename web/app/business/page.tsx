import Link from 'next/link';
import { Clip } from '../components/Clip';
import { Kicker, PageShell } from '../components/PageShell';
import { HORIZONTAL, VERTICAL } from '../lib/catalog';

export default function BusinessPage() {
  const reel = [VERTICAL[1], VERTICAL[0], VERTICAL[2], VERTICAL[3], VERTICAL[1]];
  return (
    <PageShell>
      <section className="pt-16 pb-10 px-4 text-center max-w-4xl mx-auto">
        <Kicker>For business</Kicker>
        <h1 className="mt-3 text-4xl sm:text-6xl font-semibold tracking-[-0.035em] leading-[1.05] text-white">Scale video output and dominate feeds.</h1>
        <p className="mt-4 text-[15px] text-zinc-400 max-w-xl mx-auto">Give your team one local studio to turn every webinar, podcast, and interview into on-brand clips.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="#contact" className="rounded-full bg-white text-black text-[14px] font-semibold px-5 py-2.5">Talk to us</Link>
          <Link href="/studio?auth=signup&tool=workspace" className="rounded-full border border-white/15 text-white text-[14px] font-semibold px-5 py-2.5">Open team workspace</Link>
        </div>
      </section>
      <section className="pb-12 overflow-hidden"><div className="flex gap-3 justify-center min-w-max mx-auto px-4">{reel.map((m, i) => <Clip key={i} media={m} vertical className="w-[190px] rounded-2xl border border-white/[0.09] shrink-0" />)}</div></section>
      <section className="px-4 pb-12 max-w-5xl mx-auto grid md:grid-cols-3 gap-4">
        {[['Brand control', 'Shared brand kits keep captions and watermarks consistent.'], ['Automation', 'Drive the local API or MCP from your own pipelines.'], ['Privacy', 'Footage stays on your hardware.']].map(([t, b], i) => (
          <div key={t} className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] overflow-hidden"><Clip media={HORIZONTAL[(i + 2) % HORIZONTAL.length]} /><div className="p-4"><h3 className="text-[15px] font-semibold text-white">{t}</h3><p className="text-[13px] text-zinc-400 mt-1">{b}</p></div></div>
        ))}
      </section>
      <section id="contact" className="px-4 pb-16 max-w-3xl mx-auto scroll-mt-28">
        <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-6 text-center">
          <h2 className="text-2xl font-semibold text-white">Set CLIPPER up for your team</h2>
          <p className="mt-2 text-[13px] text-zinc-400">Create a team account in the Studio, then invite teammates on the same local engine.</p>
          <Link href="/studio?auth=signup&tool=workspace" className="mt-4 inline-block rounded-full bg-white text-black text-[13px] font-semibold px-5 py-2">Create team account</Link>
        </div>
      </section>
    </PageShell>
  );
}
