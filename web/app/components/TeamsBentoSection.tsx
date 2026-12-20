'use client';

import { LazyVideo } from './LazyVideo';

import {
  Code2,
  Folder,
  Heart,
  Image as ImageIcon,
  MousePointer2,
  Music,
  Type,
  Users,
  Webhook,
} from 'lucide-react';
import { EngineStatus } from './EngineStatus';
import { Reveal } from './Reveal';
import { useReducedMotion } from './useReducedMotion';

const INTEGRATION_NODES = ['REST', 'MCP', 'XML', 'ZIP', 'Hooks', 'CLI'];

export function TeamsBentoSection() {
  const reduced = useReducedMotion();

  return (
    <section
      id="features"
      className="scroll-mt-24 py-20 sm:py-28 px-4 sm:px-6 border-t border-white/[0.06]"
    >
      <div className="max-w-5xl mx-auto">
        <Reveal>
          <div className="text-center max-w-2xl mx-auto">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-400">
              <Users className="h-3.5 w-3.5 text-zinc-400" />
              CLIPPER for Teams
            </p>
            <h2 className="mt-3 text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-[-0.03em] leading-[1.08] text-white">
              Scale your creative output and workflow without scaling overhead
            </h2>
            <p className="mt-3.5 text-sm sm:text-[15px] text-zinc-400 leading-relaxed">
              Every brand is becoming video-first. CLIPPER runs the full clipping, branding, and export pipeline locally on your machine.
            </p>
            <div className="mt-5 flex justify-center">
              <EngineStatus />
            </div>
          </div>
        </Reveal>

        <div className="mt-12 grid md:grid-cols-3 gap-5">
          {/* Card 1: Brand Kits */}
          <Reveal delay={0.04}>
            <article className="h-full rounded-[24px] border border-white/[0.08] bg-[#121214] p-6 flex flex-col justify-between">
              <div className="relative h-56 rounded-2xl border border-white/[0.07] bg-black/60 overflow-hidden p-3 flex items-center gap-3">
                <div className="relative h-full w-28 shrink-0 rounded-xl overflow-hidden border border-white/15 bg-black">
                  <LazyVideo
                    src="/media/sol-ecommerce.mp4"
                    poster="/media/sol-ecommerce-poster.jpg"
                    autoPlay={!reduced}
                    muted
                    loop
                    playsInline
                    preload="none"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[8px] font-mono text-white">
                    LOGO
                  </span>
                </div>
                <div className="flex-1 min-w-0 space-y-1.5 text-[11px] text-zinc-300">
                  <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">Graphic overlay</p>
                  <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#18181d] px-2.5 py-1.5">
                    <ImageIcon className="h-3 w-3 text-lime-300" /> Logo.png
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#18181d] px-2.5 py-1.5">
                    <Type className="h-3 w-3 text-lime-300" /> Text overlay
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#18181d] px-2.5 py-1.5">
                    <Music className="h-3 w-3 text-lime-300" /> Music bed
                  </div>
                </div>
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-semibold text-white">Brand kits</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
                  Set up a reusable brand kit for every client. Your logo, intro, outro, fonts, and music go on every video in every size.
                </p>
              </div>
            </article>
          </Reveal>

          {/* Card 2: Team Workspace */}
          <Reveal delay={0.09}>
            <article className="h-full rounded-[24px] border border-white/[0.08] bg-[#121214] p-6 flex flex-col justify-between">
              <div className="relative h-56 rounded-2xl border border-white/[0.07] bg-black/60 p-4 flex flex-col justify-center overflow-hidden">
                <div className="rounded-xl border border-white/[0.09] bg-[#17171c] p-3 space-y-2">
                  <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">Folders</p>
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.08] px-3 py-2 text-xs text-white">
                    <Heart className="h-3.5 w-3.5 text-lime-300" /> Favorites
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-xs text-zinc-300">
                    <Folder className="h-3.5 w-3.5 text-zinc-400" /> My projects
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-xs text-zinc-300">
                    <Folder className="h-3.5 w-3.5 text-zinc-400" /> Scheduled
                  </div>
                </div>

                <div
                  className={`pointer-events-none absolute right-5 top-8 inline-flex items-center gap-1 ${
                    reduced ? '' : 'clipper-cursor-a'
                  }`}
                >
                  <MousePointer2 className="h-4 w-4 text-rose-400 fill-rose-400" />
                  <span className="rounded-full bg-rose-500/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
                    Alex
                  </span>
                </div>
                <div
                  className={`pointer-events-none absolute left-4 bottom-5 inline-flex items-center gap-1 ${
                    reduced ? '' : 'clipper-cursor-b'
                  }`}
                >
                  <MousePointer2 className="h-4 w-4 text-amber-400 fill-amber-400" />
                  <span className="rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-black shadow">
                    Maya
                  </span>
                </div>
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-semibold text-white">Team workspace</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
                  Organize shared workspaces with owner, admin, editor, and viewer permissions plus full SQLite activity audit logs.
                </p>
              </div>
            </article>
          </Reveal>

          {/* Card 3: Workflow Integration */}
          <Reveal delay={0.14}>
            <article className="h-full rounded-[24px] border border-white/[0.08] bg-[#121214] p-6 flex flex-col justify-between">
              <div className="relative h-56 rounded-2xl border border-white/[0.07] bg-black/60 p-4 grid place-items-center overflow-hidden">
                <div className="relative h-44 w-44 grid place-items-center">
                  <div className="absolute inset-2 rounded-full border border-dashed border-white/[0.12]" />
                  <div className="relative z-10 grid h-16 w-16 place-items-center rounded-2xl border border-white/20 bg-[#1a1a22] shadow-[0_0_32px_rgba(163,230,53,0.18)]">
                    <span className="flex flex-col items-center gap-0.5">
                      <Code2 className="h-4 w-4 text-lime-300" />
                      <span className="font-mono text-[10px] font-bold text-white">API</span>
                    </span>
                  </div>
                  {INTEGRATION_NODES.map((node, i) => {
                    const angle = (i * 60 - 90) * (Math.PI / 180);
                    const r = 74;
                    const x = Math.round(Math.cos(angle) * r);
                    const y = Math.round(Math.sin(angle) * r);
                    return (
                      <div
                        key={node}
                        style={{ transform: `translate(${x}px, ${y}px)` }}
                        className="absolute grid h-10 w-10 place-items-center rounded-xl border border-white/[0.12] bg-[#16161b] font-mono text-[9px] font-semibold text-zinc-200 shadow"
                      >
                        {node === 'Hooks' ? <Webhook className="h-3.5 w-3.5 text-lime-300" /> : node}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-semibold text-white">Workflow integration</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
                  Automate clipping with Bearer API keys, HMAC webhooks, FCPXML timelines, and the 8-tool local MCP server.
                </p>
              </div>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
