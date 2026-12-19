'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check } from 'lucide-react';

export function PricingTiers() {
  const [annual, setAnnual] = useState(true);
  const [hours, setHours] = useState(10);
  const tiers = [
    { name: 'Starter', note: 'For trying CLIPPER on one machine.', cta: 'Get started', href: '/studio?auth=signup', points: ['Local import up to 4 GiB', 'Clip scoring + captions', 'MP4 export'] },
    { name: 'Pro', note: 'For creators publishing every week.', cta: 'Start with Pro', href: '/studio?auth=signup&plan=pro', hl: true, points: [hours + ' processing hours / month planned', 'AI Reframe + brand kits', 'Batch ZIP + FCPXML export', 'Publishing calendar'] },
    { name: 'Business', note: 'For teams and agencies.', cta: 'Contact us', href: '/business#contact', points: ['Team workspace', 'Local API + MCP automation', 'Priority setup help'] },
  ];
  return (
    <div>
      <div className="flex justify-center">
        <div className="inline-flex rounded-full border border-white/10 bg-[#0e0e10] p-1 text-[13px]">
          {['Monthly', 'Annual'].map((l) => (
            <button key={l} type="button" onClick={() => setAnnual(l === 'Annual')} className={'rounded-full px-4 py-1.5 cursor-pointer ' + ((l === 'Annual') === annual ? 'bg-white text-black font-semibold' : 'text-zinc-400')}>{l}</button>
          ))}
        </div>
      </div>
      <div className="mt-8 grid md:grid-cols-3 gap-4 max-w-5xl mx-auto">
        {tiers.map((t) => (
          <div key={t.name} className={'rounded-[20px] border p-5 flex flex-col ' + (t.hl ? 'border-white/30 bg-[#16161a]' : 'border-white/[0.08] bg-[#0e0e10]')}>
            <div className="flex items-center justify-between"><h2 className="text-[17px] font-semibold text-white">{t.name}</h2>{t.hl ? <span className="rounded-full bg-yellow-300 text-black text-[10px] font-bold px-2 py-0.5">Popular</span> : null}</div>
            <p className="mt-1 text-[13px] text-zinc-400">{t.note}</p>
            <p className="mt-4 text-3xl font-semibold text-white">Free <span className="text-[13px] font-normal text-zinc-500">during local beta</span></p>
            <p className="text-[11px] text-zinc-500 mt-1">{annual ? 'Annual' : 'Monthly'} billing is not active yet — no card needed.</p>
            {t.hl ? (
              <label className="mt-4 block text-[12px] text-zinc-400">Processing pack: <span className="text-white">{hours} h / month</span>
                <input type="range" min={5} max={100} step={5} value={hours} onChange={(e) => setHours(Number(e.target.value))} className="mt-2 w-full accent-white" />
              </label>
            ) : null}
            <ul className="mt-4 space-y-2 flex-1">{t.points.map((p) => <li key={p} className="flex gap-2 text-[13px] text-zinc-300"><Check className="w-4 h-4 text-lime-300 shrink-0" />{p}</li>)}</ul>
            <Link href={t.href} className={'mt-5 rounded-full text-center text-[13px] font-semibold py-2 ' + (t.hl ? 'bg-white text-black hover:bg-zinc-200' : 'border border-white/15 text-white hover:bg-white/10')}>{t.cta}</Link>
          </div>
        ))}
      </div>
    </div>
  );
}
