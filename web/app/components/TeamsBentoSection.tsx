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
import { PlatformFormatsSection } from './PlatformFormatsSection';
import { AmbientHalo, MotionReveal } from './MotionReveal';
import { useReducedMotion } from './useReducedMotion';

const INTEGRATION_NODES = ['REST', 'MCP', 'XML', 'ZIP', 'Hooks', 'CLI'];

export function TeamsBentoSection() {
  const reduced = useReducedMotion();

  return (
    <>
    <PlatformFormatsSection />
    <section
      id="features"
      className="relative scroll-mt-24 py-20 sm:py-28 px-4 sm:px-6 border-t border-white/[0.08] overflow-x-clip"
    >
      <AmbientHalo variant="section" />
      <div className="max-w-6xl mx-auto">
        <MotionReveal>
          <div className="text-center max-w-2xl mx-auto">
            <p className="obsidian-pill-badge border-sky-400/30 bg-sky-500/10 text-sky-100">
              <Users className="h-3.5 w-3.5 text-sky-300" />
              CLIPPER for Teams
            </p>
            <h2 className="mt-4 text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-[-0.035em] leading-[1.08] text-white">
              Scale your creative output and workflow without scaling overhead
            </h2>
            <p className="mt-3.5 text-sm sm:text-[15px] text-zinc-400 leading-relaxed">
              Every brand is becoming video-first. CLIPPER runs the full clipping, branding, and export pipeline locally on your machine.
            </p>
            <div className="mt-5 flex justify-center">
              <EngineStatus />
            </div>
          </div>
        </MotionReveal>

        <div className="mt-12 grid md:grid-cols-3 gap-5">
          <MotionReveal delayMs={40}>
            <article className="group relative h-full overflow-hidden rounded-[26px] border border-white/[0.13] bg-white/[0.035] backdrop-blur-xl p-6 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5 hover:border-sky-400/40 hover:shadow-[0_20px_60px_-20px_rgba(56,189,248,0.4)]">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-5 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-400/80 to-transparent" />
              <div className="relative h-56 rounded-2xl border border-white/[0.09] bg-black/70 overflow-hidden p-3 flex items-center gap-3">
                <div className="relative h-full w-28 shrink-0 rounded-xl overflow-hidden border border-sky-400/25 bg-black shadow-[0_0_24px_rgba(56,189,248,0.18)]">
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
                  <span className="absolute top-1.5 left-1.5 rounded bg-black/75 border border-sky-400/30 px-1.5 py-0.5 text-[8px] font-mono text-sky-200">
                    LOGO
                  </span>
                </div>
                <div className="flex-1 min-w-0 space-y-1.5 text-[11px] text-zinc-200">
                  <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-sky-300/80">Graphic overlay</p>
                  <div className="flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5">
                    <ImageIcon className="h-3 w-3 text-sky-300" /> Logo.png
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5">
                    <Type className="h-3 w-3 text-sky-300" /> Text overlay
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5">
                    <Music className="h-3 w-3 text-sky-300" /> Music bed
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
          </MotionReveal>

          <MotionReveal delayMs={100}>
            <article className="group relative h-full overflow-hidden rounded-[26px] border border-white/[0.13] bg-white/[0.035] backdrop-blur-xl p-6 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5 hover:border-orange-400/40 hover:shadow-[0_20px_60px_-20px_rgba(255,94,26,0.4)]">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-5 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FF7A2F]/85 to-transparent" />
              <div className="relative h-56 rounded-2xl border border-white/[0.09] bg-black/70 p-4 flex flex-col justify-center overflow-hidden">
                <div className="rounded-xl border border-white/[0.14] bg-[#14141a]/90 p-3 space-y-2">
                  <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-orange-300/80">Folders</p>
                  <div className="flex items-center gap-2 rounded-lg bg-orange-500/15 border border-orange-400/25 px-3 py-2 text-xs text-white">
                    <Heart className="h-3.5 w-3.5 text-orange-300" /> Favorites
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-zinc-300">
                    <Folder className="h-3.5 w-3.5 text-zinc-400" /> My projects
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-zinc-300">
                    <Folder className="h-3.5 w-3.5 text-zinc-400" /> Scheduled
                  </div>
                </div>
                <div className={'pointer-events-none absolute right-5 top-8 inline-flex items-center gap-1 ' + (reduced ? '' : 'clipper-cursor-a')}>
                  <MousePointer2 className="h-4 w-4 text-sky-400 fill-sky-400" />
                  <span className="rounded-full bg-sky-500/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow-[0_0_16px_rgba(56,189,248,0.55)]">Alex</span>
                </div>
                <div className={'pointer-events-none absolute left-4 bottom-5 inline-flex items-center gap-1 ' + (reduced ? '' : 'clipper-cursor-b')}>
                  <MousePointer2 className="h-4 w-4 text-[#FF7A2F] fill-[#FF7A2F]" />
                  <span className="rounded-full bg-[#FF5E1A] px-2 py-0.5 text-[10px] font-semibold text-white shadow-[0_0_16px_rgba(255,94,26,0.55)]">Maya</span>
                </div>
              </div>
              <div className="mt-6">
                <h3 className="text-lg font-semibold text-white">Team workspace</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
                  Organize shared workspaces with owner, admin, editor, and viewer permissions plus full SQLite activity audit logs.
                </p>
              </div>
            </article>
          </MotionReveal>

          <MotionReveal delayMs={160}>
            <article className="group relative h-full overflow-hidden rounded-[26px] border border-white/[0.13] bg-white/[0.035] backdrop-blur-xl p-6 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5 hover:border-violet-400/40 hover:shadow-[0_20px_60px_-20px_rgba(168,85,247,0.45)]">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-5 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-violet-400/85 to-transparent" />
              <div className="relative h-56 rounded-2xl border border-white/[0.09] bg-black/70 p-4 grid place-items-center overflow-hidden">
                <div className="relative h-44 w-44 grid place-items-center">
                  <div className="absolute inset-2 rounded-full border border-dashed border-violet-400/25" />
                  <div className="relative z-10 grid h-16 w-16 place-items-center rounded-2xl border border-violet-400/35 bg-[#171326] shadow-[0_0_32px_rgba(168,85,247,0.45)]">
                    <span className="flex flex-col items-center gap-0.5">
                      <Code2 className="h-4 w-4 text-violet-300" />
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
                        style={{ transform: 'translate(' + x + 'px, ' + y + 'px)' }}
                        className="absolute grid h-10 w-10 place-items-center rounded-xl border border-white/[0.14] bg-[#161522] font-mono text-[9px] font-semibold text-zinc-200 shadow transition-colors group-hover:border-violet-400/35"
                      >
                        {node === 'Hooks' ? <Webhook className="h-3.5 w-3.5 text-violet-300" /> : node}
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
          </MotionReveal>
        </div>
      </div>
    </section>
    </>
  );
}