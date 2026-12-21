import Link from 'next/link';
import { ArrowUpRight, Check, Facebook, Instagram, Linkedin, Youtube } from 'lucide-react';
import { AmbientHalo, MotionReveal } from './MotionReveal';

const platforms = [
  { name: 'TikTok', ratio: '9:16', subtitle: 'For your For You feed', description: 'Give your best moments a vertical frame, ready for the scroll.', resolution: '1080 × 1920', icon: 'tiktok', color: 'from-cyan-400/30 via-violet-500/25 to-fuchsia-500/30' },
  { name: 'YouTube Shorts', ratio: '9:16', subtitle: 'Made for the Shorts feed', description: 'Turn longer videos into short, shareable highlights.', resolution: '1080 × 1920', icon: 'youtube', color: 'from-violet-500/30 via-fuchsia-500/20 to-orange-500/20' },
  { name: 'Instagram Reels', ratio: '9:16', subtitle: 'For Reels and Explore', description: 'Bring your story to life with captions and vertical framing.', resolution: '1080 × 1920', icon: 'instagram', color: 'from-fuchsia-500/30 via-violet-500/25 to-sky-400/20' },
  { name: 'Facebook Reels', ratio: '9:16', subtitle: 'For Reels and Watch', description: 'Make your moments easy to follow with clear captions.', resolution: '1080 × 1920', icon: 'facebook', color: 'from-blue-500/30 via-sky-400/20 to-violet-500/25' },
  { name: 'LinkedIn', ratio: '1:1 · 4:5', subtitle: 'For the professional feed', description: 'Share ideas and insights in a frame that fits your feed.', resolution: '1080 × 1080 · 1080 × 1350', icon: 'linkedin', color: 'from-sky-500/30 via-blue-500/20 to-violet-500/25' },
  { name: 'X', ratio: '16:9 · 1:1', subtitle: 'For the timeline', description: 'Choose a widescreen or square frame for your next post.', resolution: '1920 × 1080 · 1080 × 1080', icon: 'x', color: 'from-violet-500/25 via-sky-400/15 to-fuchsia-500/20' },
];

function PlatformIcon({ name }: { name: string }) {
  const iconClass = 'h-6 w-6';
  if (name === 'youtube') return <Youtube className={iconClass} />;
  if (name === 'instagram') return <Instagram className={iconClass} />;
  if (name === 'facebook') return <Facebook className={iconClass} />;
  if (name === 'linkedin') return <Linkedin className={iconClass} />;
  if (name === 'x') return <span className="text-xl font-medium">𝕏</span>;
  return <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" /></svg>;
}

export function PlatformFormatsSection() {
  return (
    <section id="platform-formats" className="relative overflow-hidden border-t border-white/[0.08] px-4 py-20 sm:px-6 sm:py-28">
      <AmbientHalo variant="violet" />
      <div className="relative mx-auto max-w-6xl">
        <MotionReveal>
          <div className="max-w-3xl">
            <p className="obsidian-pill-badge border-violet-400/30 bg-violet-500/10 text-violet-100">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" /> Built for every feed
            </p>
            <h2 className="mt-5 text-4xl font-bold leading-[1.05] tracking-[-0.045em] text-white sm:text-5xl lg:text-6xl">
              One edit. Every platform.<br /><span className="bg-gradient-to-r from-cyan-300 via-sky-300 to-violet-400 bg-clip-text text-transparent">Framed and ready.</span>
            </h2>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              Find the right frame for every feed. Choose your aspect ratio in CLIPPER, add your captions, and export an MP4 ready to share.
            </p>
          </div>
        </MotionReveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-3">
          {platforms.map((platform, index) => (
            <MotionReveal key={platform.name} delayMs={index * 45}>
              <article className="group relative flex h-full min-h-[310px] flex-col overflow-hidden rounded-[26px] border border-white/10 bg-[#111115] p-6 transition duration-300 hover:-translate-y-1 hover:border-violet-400/40 hover:shadow-[0_20px_65px_-25px_rgba(139,92,246,0.35)] sm:p-7">
                <div aria-hidden="true" className={'pointer-events-none absolute inset-0 bg-gradient-to-br opacity-45 transition-opacity duration-300 group-hover:opacity-70 ' + platform.color} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between">
                    <div className={'grid h-14 w-14 place-items-center rounded-2xl border border-white/15 bg-gradient-to-br text-white shadow-lg ' + platform.color}><PlatformIcon name={platform.icon} /></div>
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4 text-white/35" />
                  </div>
                  <div className="mt-6 flex flex-wrap items-center gap-2.5">
                    <h3 className="text-xl font-bold tracking-tight text-white">{platform.name}</h3>
                    <span className="rounded-full border border-white/15 bg-black/20 px-2.5 py-1 font-mono text-[10px] text-zinc-200">{platform.ratio}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">{platform.subtitle}</p>
                  <p className="mt-4 flex-1 text-sm leading-relaxed text-zinc-300">{platform.description}</p>
                  <div className="mt-6 rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">Example resolution</p>
                    <p className="mt-1 text-xs text-zinc-200">{platform.resolution}</p>
                  </div>
                  <div className="mt-4 flex items-center gap-2 text-xs text-zinc-400"><Check className="h-3.5 w-3.5 text-cyan-300" /> Choose your frame in the editor</div>
                </div>
              </article>
            </MotionReveal>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.025] px-6 py-5 text-sm text-zinc-400">
          <p>Export an MP4 to share wherever your audience watches.</p>
          <Link href="/studio" className="inline-flex items-center gap-2 font-semibold text-violet-200 transition-colors hover:text-white">Open CLIPPER Studio <ArrowUpRight className="h-4 w-4" /></Link>
        </div>
      </div>
    </section>
  );
}
