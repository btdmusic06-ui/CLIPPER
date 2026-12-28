'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useRef } from 'react';
import {
  ChevronDown,
  Wand2,
  Search,
  Film,
  Scissors,
  Languages,
  Captions,
  CalendarDays,
  FileCode2,
  ImageIcon,
  Crop,
  Palette,
  Users,
  AudioLines,
  Code2,
  Bot,
  LayoutGrid,
  Sparkles,
  Clapperboard,
  TrendingUp,
  Mic,
  Briefcase,
  Radio,
  Megaphone,
  HeartHandshake,
  ShoppingBag,
  Building2,
  BookOpen,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  ShieldCheck,
  Mail,
  Layers,
  GitBranch,
  Sliders,
  Workflow,
  CreditCard,
  LogOut,
  LayoutDashboard,
  type LucideIcon,
} from 'lucide-react';
import { ClipperLogo } from './ClipperLogo';
import { LanguageSwitcher } from '@studio/components/LanguageSwitcher';
import { WEB_STUDIO_ENABLED } from '../lib/studioAccess';
import { useAuth } from './AuthProvider';
import { normalizePlan, planLabel } from '../lib/authClient';
import { CLIPEX_FREE } from '../lib/freeMode';
import { AI_PRODUCER_NAV, BUSINESS_NAV, FEATURES, RESOURCES, SOLUTIONS, VIDEOS } from '../lib/catalog';

const FEATURE_META: Record<string, { icon: LucideIcon; desc: string }> = {
  'ai-producer': { icon: Wand2, desc: 'Auto-edit raw footage into a first finished clip.' },
  'clip-anything': { icon: Search, desc: 'Rank transcript moments against your prompt.' },
  'ai-b-roll': { icon: Film, desc: 'Overlay your own cutaway footage on the timeline.' },
  editor: { icon: Scissors, desc: 'Timeline segments, ratios and saved revisions.' },
  'ai-dubbing': { icon: Languages, desc: 'Offline TTS dubbing with translated burned captions.' },
  captions: { icon: Captions, desc: 'Word-timed karaoke, clean and bold captions.' },
  scheduler: { icon: CalendarDays, desc: 'Plan posts in a local publishing calendar.' },
  'export-xml': { icon: FileCode2, desc: 'Hand off FCPXML timelines to your NLE.' },
  thumbnails: { icon: ImageIcon, desc: 'Extract clean poster frames with FFmpeg.' },
  'ai-reframe': { icon: Crop, desc: 'Active-speaker tracking for 9:16 and 1:1.' },
  'brand-templates': { icon: Palette, desc: 'Logo, captions, music and intro in one kit.' },
  workspace: { icon: Users, desc: 'Teams, owner/admin/editor/viewer roles and audit logs.' },
  'enhance-speech': { icon: AudioLines, desc: 'Denoise and normalise voice to -14 LUFS.' },
  api: { icon: Code2, desc: 'Local FastAPI REST endpoints with OpenAPI docs.' },
  mcp: { icon: Bot, desc: '12-tool clipper-mcp server with Bearer API keys.' },
  gallery: { icon: LayoutGrid, desc: 'Demo formats you can recreate in Studio.' },
};

const SOLUTION_ORDER = [
  'creators',
  'media',
  'marketers',
  'podcasters',
  'agencies',
  'livestreamers',
  'advertisers',
  'church',
  'ecommerce',
  'real-estate',
] as const;

const SOLUTION_META: Record<string, { icon: LucideIcon; desc: string }> = {
  creators: { icon: Sparkles, desc: 'Turn long shoots into a week of captioned vertical shorts.' },
  media: { icon: Clapperboard, desc: 'Repurpose shows and archives with FCPXML NLE handoff.' },
  marketers: { icon: TrendingUp, desc: 'Feed every social channel from one webinar or launch.' },
  podcasters: { icon: Mic, desc: 'Active-speaker framing and -14 LUFS audio for episodes.' },
  agencies: { icon: Briefcase, desc: 'Deliver versioned client clips and batch ZIP exports.' },
  livestreamers: { icon: Radio, desc: 'Search multi-hour VOD transcripts for top highlights.' },
  advertisers: { icon: Megaphone, desc: 'Cut multi-hook ad variations across 9:16, 1:1 and 16:9.' },
  church: { icon: HeartHandshake, desc: 'Share Sunday sermon moments with readable captions.' },
  ecommerce: { icon: ShoppingBag, desc: 'Clip product demos with local close-up B-roll overlays.' },
  'real-estate': { icon: Building2, desc: 'Turn property walkthroughs into vertical listing shorts.' },
};

const RESOURCE_META: Record<string, { icon: LucideIcon; desc: string }> = {
  'customer-stories': { icon: BookOpen, desc: 'Real CLIPEX workflow blueprints across creator and team use cases.' },
  blog: { icon: FileText, desc: 'Technical guides on Whisper, libass captions, OpenCV and FCPXML.' },
  'learning-center': { icon: GraduationCap, desc: 'Step-by-step video walkthroughs and quickstart checklists.' },
  'help-center': { icon: HelpCircle, desc: 'Searchable docs for local setup, Studio Editor, API and troubleshooting.' },
  changelog: { icon: History, desc: 'Transparent timeline of live releases and upcoming roadmap work.' },
};

const BUSINESS_META: Record<string, { icon: LucideIcon; desc: string }> = {
  '': { icon: Layers, desc: 'Local-first architecture for studios, media teams and agencies.' },
  api: { icon: Code2, desc: 'FastAPI OpenAPI, Bearer API keys, webhooks & rate limits.' },
  'catalog-search': { icon: Search, desc: 'Live SQLite FTS5 cross-project archive & face search.' },
  teams: { icon: Users, desc: 'Teams, RBAC roles, audit logs, Brand Kit & FCPXML handoff.' },
  security: { icon: ShieldCheck, desc: '100% local execution, zero cloud uploads and SSRF protection.' },
  contact: { icon: Mail, desc: 'Plan your hardware, NLE handoff and local architecture brief.' },
};

const AI_PRODUCER_META: Record<string, { icon: LucideIcon; desc: string }> = {
  '': { icon: Wand2, desc: 'Raw footage in, reframed & captioned local clip out.' },
  'how-it-works': { icon: Workflow, desc: 'Inspect all 7 local FastAPI, Whisper, OpenCV & FFmpeg stages.' },
  presets: { icon: Sliders, desc: '7 niche style presets with live JSON edit spec & Studio launch.' },
  revisions: { icon: GitBranch, desc: 'Immutable SQLite revisions & pinned frame/timeline comments.' },
  'reference-style': { icon: Sparkles, desc: 'Extract cut cadence, aspect & loudness from a reference clip.' },
  api: { icon: Code2, desc: 'Live /produce batch API, Bearer keys & 12-tool clipper-mcp.' },
};

function Badge({ kind }: { kind?: 'New' | 'Updated' }) {
  if (!kind) return null;
  return (
    <span
      className={
        'ml-1.5 rounded px-1 py-px text-[9px] font-semibold ' +
        (kind === 'New' ? 'border border-violet-400/45 bg-gradient-to-r from-violet-500/25 to-sky-400/25 text-violet-100 rounded-full px-1.5 py-0.5' : 'bg-white/15 text-zinc-200 rounded-full px-1.5 py-0.5')
      }
    >
      {kind}
    </span>
  );
}

type Menu = 'features' | 'solutions' | 'resources' | 'business' | 'ai-producer' | null;

export function SiteHeader() {
  const router = useRouter();
  const { authenticated, account, loading, logout } = useAuth();
  const [open, setOpen] = useState<Menu>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const [menuX, setMenuX] = useState(0);

  // The panel is as wide as the bar, so it can grow out of the button that opened it.
  const openMenu = (id: Exclude<Menu, null>, from: HTMLElement) => {
    const bar = barRef.current?.getBoundingClientRect();
    const button = from.getBoundingClientRect();
    if (bar) setMenuX(button.left + button.width / 2 - bar.left);
    setOpen(id);
  };

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    await logout();
    router.refresh();
  };
  const trigger = (id: Exclude<Menu, null>, label: string) => (
    <button
      type="button"
      onMouseEnter={() => setOpen(id)}
      onClick={() => setOpen(open === id ? null : id)}
      className={
        'flex items-center gap-1 cursor-pointer transition-colors ' +
        (open === id ? 'text-white' : 'hover:text-white')
      }
    >
      {label}
      <ChevronDown className="w-3 h-3" />
    </button>
  );
  const item = (href: string, name: string, badge?: 'New' | 'Updated') => (
    <Link
      key={href}
      href={href}
      onClick={() => setOpen(null)}
      className="flex items-center rounded-lg px-2 py-1.5 text-[13px] text-zinc-300 hover:bg-white/[0.06] hover:text-white"
    >
      {name}
      <Badge kind={badge} />
    </Link>
  );
  const featureItem = (f: (typeof FEATURES)[number]) => {
    const meta = FEATURE_META[f.slug];
    const Icon = meta?.icon ?? Wand2;
    const href = f.slug === 'ai-producer' ? '/ai-producer' : '/features/' + f.slug;
    return (
      <Link
        key={f.slug}
        href={href}
        onClick={() => setOpen(null)}
        className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-white/[0.06] group"
      >
        <span className="w-8 h-8 shrink-0 rounded-lg bg-white/[0.06] border border-white/[0.13] flex items-center justify-center text-zinc-300 group-hover:text-white">
          <Icon className="w-4 h-4" />
        </span>
        <span className="min-w-0">
          <span className="flex items-center text-[13px] text-zinc-200 group-hover:text-white">
            {f.name}
            <Badge kind={f.badge} />
          </span>
          <span className="block text-[11px] leading-snug text-zinc-400 line-clamp-2">{meta?.desc}</span>
        </span>
      </Link>
    );
  };

  const orderedSolutions = SOLUTION_ORDER.map((slug) => SOLUTIONS.find((s) => s.slug === slug)).filter(
    (s): s is (typeof SOLUTIONS)[number] => Boolean(s)
  );

  return (
    <header className="site-header sticky top-0 z-50" onMouseLeave={() => setOpen(null)}>
      <div className="relative px-4 sm:px-6 pt-3 pb-1 pointer-events-none">
        <div ref={barRef} className="pointer-events-auto max-w-6xl mx-auto h-14 px-3.5 sm:px-5 rounded-full bg-black/75 backdrop-blur-2xl border border-white/[0.16] shadow-[0_18px_54px_rgba(4,7,24,0.32),inset_0_1px_0_rgba(255,255,255,0.12)] flex items-center justify-between gap-3 sm:gap-6 transition-all duration-300 hover:border-white/[0.24]">
          <Link href="/" className="tap shrink-0" onClick={() => setOpen(null)}>
            <ClipperLogo animated />
          </Link>
          <nav className="hidden lg:flex items-center gap-6 text-[13px] text-zinc-300">
            <button
              type="button"
              onPointerEnter={(e) => e.pointerType === 'mouse' && openMenu('features', e.currentTarget)}
              aria-expanded={open === 'features'}
              onClick={(e) => (open === 'features' ? setOpen(null) : openMenu('features', e.currentTarget))}
              className="inline-flex items-center gap-1 hover:text-white py-2"
            >
              Features
              <ChevronDown className={'w-3.5 h-3.5 transition-transform ' + (open === 'features' ? 'rotate-180' : '')} />
            </button>
            <button
              type="button"
              onPointerEnter={(e) => e.pointerType === 'mouse' && openMenu('solutions', e.currentTarget)}
              aria-expanded={open === 'solutions'}
              onClick={(e) => (open === 'solutions' ? setOpen(null) : openMenu('solutions', e.currentTarget))}
              className="inline-flex items-center gap-1 hover:text-white py-2"
            >
              Solutions
              <ChevronDown className={'w-3.5 h-3.5 transition-transform ' + (open === 'solutions' ? 'rotate-180' : '')} />
            </button>
            <button
              type="button"
              onPointerEnter={(e) => e.pointerType === 'mouse' && openMenu('resources', e.currentTarget)}
              aria-expanded={open === 'resources'}
              onClick={(e) => (open === 'resources' ? setOpen(null) : openMenu('resources', e.currentTarget))}
              className="inline-flex items-center gap-1 hover:text-white py-2"
            >
              Resources
              <ChevronDown className={'w-3.5 h-3.5 transition-transform ' + (open === 'resources' ? 'rotate-180' : '')} />
            </button>
            <Link href="/pricing" onMouseEnter={() => setOpen(null)} className="hover:text-white py-2">
              Pricing
            </Link>
            <Link href="/create" onMouseEnter={() => setOpen(null)} className="hover:text-white py-2">
              AI Creator
            </Link>
            <Link href="/download" onMouseEnter={() => setOpen(null)} className="hover:text-white py-2">
              Download
            </Link>
            <div className="inline-flex items-center gap-0.5" onPointerEnter={(e) => e.pointerType === 'mouse' && openMenu('business', e.currentTarget)}>
              <Link href="/business" onClick={() => setOpen(null)} className="hover:text-white py-2">
                For business
              </Link>
              <button
                type="button"
                aria-label="Toggle For business menu"
                aria-expanded={open === 'business'}
                onClick={(e) => (open === 'business' ? setOpen(null) : openMenu('business', e.currentTarget))}
                className="p-1 hover:text-white"
              >
                <ChevronDown className={'w-3.5 h-3.5 transition-transform ' + (open === 'business' ? 'rotate-180' : '')} />
              </button>
            </div>
            <Link href="/create" onMouseEnter={() => setOpen(null)} className="hover:text-white py-2">
              AI Creator
            </Link>
            <div className="inline-flex items-center gap-0.5" onPointerEnter={(e) => e.pointerType === 'mouse' && openMenu('ai-producer', e.currentTarget)}>
              <Link href="/ai-producer" onClick={() => setOpen(null)} className="inline-flex items-center gap-1.5 hover:text-white py-2">
                AI Producer
                <Badge kind="New" />
              </Link>
              <button
                type="button"
                aria-label="Toggle AI Producer menu"
                aria-expanded={open === 'ai-producer'}
                onClick={(e) => (open === 'ai-producer' ? setOpen(null) : openMenu('ai-producer', e.currentTarget))}
                className="p-1 hover:text-white"
              >
                <ChevronDown className={'w-3.5 h-3.5 transition-transform ' + (open === 'ai-producer' ? 'rotate-180' : '')} />
              </button>
            </div>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <LanguageSwitcher compact />
            {loading ? (
              <div
                aria-hidden="true"
                className="h-8 w-28 sm:w-36 rounded-full bg-white/[0.06] animate-pulse"
              />
            ) : authenticated && account ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(null);
                    setAccountMenuOpen((prev) => !prev);
                  }}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] pl-2 pr-2.5 py-1 text-[12px] text-white transition-colors cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500/25 to-violet-500/25 border border-blue-400/40 text-blue-100 text-[11px] font-semibold flex items-center justify-center uppercase shrink-0">
                    {(account.display_name || account.email || 'U').slice(0, 1)}
                  </span>
                  <span className="hidden sm:inline max-w-[130px] truncate text-zinc-200">
                    {account.display_name || account.email}
                  </span>
                  <span className="rounded-full bg-violet-500/15 border border-violet-400/35 px-2 py-0.5 text-[10px] font-mono uppercase text-violet-200">
                    {CLIPEX_FREE || account.free_mode ? 'Free' : planLabel(account.plan)}
                  </span>
                  <ChevronDown
                    className={'w-3.5 h-3.5 text-zinc-400 transition-transform ' + (accountMenuOpen ? 'rotate-180' : '')}
                  />
                </button>

                {accountMenuOpen ? (
                  <div
                    role="menu"
                    className="menu-pop origin-top-right absolute right-0 mt-2 w-56 rounded-[20px] border border-white/[0.15] bg-[#0B0B0F]/95 backdrop-blur-2xl p-1.5 shadow-[0_24px_60px_rgba(4,7,24,0.32)] z-50"
                  >
                    <div className="px-3 py-2 border-b border-white/[0.07]">
                      <p className="text-[12px] font-medium text-white truncate">
                        {account.display_name || account.email}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">{account.email}</p>
                    </div>
                    <div className="py-1 space-y-0.5">
                      <Link
                        href="/studio"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2 rounded-[14px] px-3 py-2 text-[13px] text-zinc-200 hover:bg-white/[0.06] hover:text-white"
                      >
                        <LayoutDashboard className="w-4 h-4 text-zinc-400" />
                        {WEB_STUDIO_ENABLED ? 'Open Studio' : 'Desktop Studio'}
                      </Link>
                      <Link
                        href="/account/billing"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2 rounded-[14px] px-3 py-2 text-[13px] text-zinc-200 hover:bg-white/[0.06] hover:text-white"
                      >
                        <CreditCard className="w-4 h-4 text-zinc-400" />
                        {CLIPEX_FREE || account.free_mode ? 'Account & security' : 'Billing & Plan'}
                      </Link>
                      {!CLIPEX_FREE && !account.free_mode && normalizePlan(account.plan) !== 'business' ? (
                        <Link
                          href="/pricing"
                          role="menuitem"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2 rounded-[14px] px-3 py-2 text-[13px] text-violet-300 hover:bg-violet-500/15"
                        >
                          <Sparkles className="w-4 h-4" />
                          Upgrade Plan
                        </Link>
                      ) : null}
                    </div>
                    <div className="pt-1 border-t border-white/[0.07]">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-2 rounded-[14px] px-3 py-2 text-[13px] text-zinc-300 hover:bg-white/[0.06] hover:text-white cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 text-zinc-400" />
                        Sign out
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                <Link
                  href="/login"
                  className="tap text-[13px] text-zinc-300 hover:text-white px-2 py-1 whitespace-nowrap"
                >
                  Sign in
                </Link>
                <Link
                  href={WEB_STUDIO_ENABLED ? '/signup' : '/studio'}
                  className="tap inline-flex min-h-10 items-center rounded-full bg-white text-black text-[13px] font-semibold px-4 hover:bg-zinc-200 whitespace-nowrap"
                >
                  {WEB_STUDIO_ENABLED ? 'Get started free' : 'Get Desktop Studio'}
                </Link>
              </>
            )}
          </div>
        </div>
        {open ? (
          <div className="pointer-events-auto absolute inset-x-0 top-full px-4 sm:px-6">
            <div style={{ transformOrigin: `${menuX}px top` }} className="menu-pop max-w-6xl mx-auto mt-2 rounded-[24px] border border-white/[0.15] bg-[#0B0B0F]/92 backdrop-blur-2xl shadow-[0_28px_80px_rgba(4,7,24,0.32),inset_0_1px_0_rgba(255,255,255,0.08)] p-4">
              {open === 'features' ? (
                <div className="grid grid-cols-4 gap-3">
                  <p className="col-span-3 px-2 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                    Features
                  </p>
                  <p className="px-2 pl-6 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                    Agentic workflows
                  </p>
                  {[1, 2, 3].map((col) => (
                    <div key={col}>{FEATURES.filter((f) => f.col === col).map(featureItem)}</div>
                  ))}
                  <div className="border-l border-white/[0.07] pl-4">
                    {FEATURES.filter((f) => f.col === 4).map(featureItem)}
                  </div>
                </div>
              ) : null}

              {open === 'solutions' ? (
                <div className="grid grid-cols-12 gap-4 items-stretch">
                  <div className="col-span-8">
                    <p className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                      Solutions by audience
                    </p>
                    <div className="grid grid-cols-3 gap-x-2 gap-y-1">
                      {orderedSolutions.map((s) => {
                        const meta = SOLUTION_META[s.slug];
                        const Icon = meta?.icon ?? Sparkles;
                        return (
                          <Link
                            key={s.slug}
                            href={'/solutions/' + s.slug}
                            onClick={() => setOpen(null)}
                            className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-white/[0.06] group"
                          >
                            <span className="w-8 h-8 shrink-0 rounded-lg bg-white/[0.06] border border-white/[0.13] flex items-center justify-center text-zinc-300 group-hover:text-white">
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] text-zinc-200 group-hover:text-white">
                                {s.name}
                              </span>
                              <span className="block text-[11px] leading-snug text-zinc-400 line-clamp-2">
                                {meta?.desc ?? s.tagline}
                              </span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                  <div className="col-span-4 border-l border-white/[0.07] pl-4 grid grid-cols-2 gap-3">
                    {[
                      {
                        media: VIDEOS.solBroadcast,
                        label: 'Media & entertainment',
                        sub: 'FCPXML & archive clipping',
                        href: '/solutions/media',
                      },
                      {
                        media: VIDEOS.featDubbing,
                        label: 'Creators',
                        sub: 'Auto-edit & 9:16 shorts',
                        href: '/solutions/creators',
                      },
                    ].map((card) => (
                      <Link
                        key={card.href}
                        href={card.href}
                        onClick={() => setOpen(null)}
                        className="group rounded-[18px] overflow-hidden border border-white/[0.13] bg-[#070709] hover:border-white/[0.28] transition-colors flex flex-col justify-between"
                      >
                        <div className="px-3 pt-3 pb-2">
                          <p className="text-[12px] font-semibold text-white group-hover:text-cyan-300 transition-colors">
                            {card.label}
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">{card.sub}</p>
                        </div>
                        <video
                          src={card.media.video}
                          poster={card.media.poster}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          className="w-full h-36 object-cover"
                        />
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              {open === 'resources' ? (
                <div className="grid grid-cols-12 gap-4 items-stretch">
                  <div className="col-span-7">
                    <p className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                      Resources &amp; documentation
                    </p>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                      {RESOURCES.map((r) => {
                        const meta = RESOURCE_META[r.slug];
                        const Icon = meta?.icon ?? BookOpen;
                        return (
                          <Link
                            key={r.slug}
                            href={'/resources/' + r.slug}
                            onClick={() => setOpen(null)}
                            className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-white/[0.06] group"
                          >
                            <span className="w-8 h-8 shrink-0 rounded-lg bg-white/[0.06] border border-white/[0.13] flex items-center justify-center text-zinc-300 group-hover:text-white">
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] text-zinc-200 group-hover:text-white">
                                {r.name}
                              </span>
                              <span className="block text-[11px] leading-snug text-zinc-400 line-clamp-2">
                                {meta?.desc}
                              </span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                  <div className="col-span-5 border-l border-white/[0.07] pl-4 grid grid-cols-2 gap-3">
                    {[
                      {
                        media: VIDEOS.solAgency,
                        label: 'Workflow blueprints',
                        sub: 'How agencies & teams structure local clipping',
                        href: '/resources/customer-stories',
                      },
                      {
                        media: VIDEOS.featCooking,
                        label: 'Quickstart walkthroughs',
                        sub: 'From raw file to 9:16 captioned MP4 locally',
                        href: '/resources/learning-center',
                      },
                    ].map((card) => (
                      <Link
                        key={card.href}
                        href={card.href}
                        onClick={() => setOpen(null)}
                        className="group rounded-[18px] overflow-hidden border border-white/[0.13] bg-[#070709] hover:border-white/[0.28] transition-colors flex flex-col justify-between"
                      >
                        <div className="px-3 pt-3 pb-2">
                          <p className="text-[12px] font-semibold text-white group-hover:text-cyan-300 transition-colors">
                            {card.label}
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">{card.sub}</p>
                        </div>
                        <video
                          src={card.media.video}
                          poster={card.media.poster}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          className="w-full h-36 object-cover"
                        />
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              {open === 'business' ? (
                <div className="grid grid-cols-12 gap-4 items-stretch">
                  <div className="col-span-7">
                    <p className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                      CLIPEX for business
                    </p>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                      {BUSINESS_NAV.map((b) => {
                        const meta = BUSINESS_META[b.slug];
                        const Icon = meta?.icon ?? Layers;
                        return (
                          <Link
                            key={b.href}
                            href={b.href}
                            onClick={() => setOpen(null)}
                            className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-white/[0.06] group"
                          >
                            <span className="w-8 h-8 shrink-0 rounded-lg bg-white/[0.06] border border-white/[0.13] flex items-center justify-center text-zinc-300 group-hover:text-white">
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5 text-[13px] text-zinc-200 group-hover:text-white">
                                <span className="truncate">{b.name}</span>
                                {b.badge ? (
                                  <span
                                    className={
                                      'shrink-0 text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ' +
                                      (b.badge === 'Live'
                                        ? 'border-violet-400/30 bg-violet-400/10 text-violet-300'
                                        : b.badge === 'Partial'
                                          ? 'border-sky-400/30 bg-sky-400/10 text-sky-300'
                                          : 'border-amber-400/30 bg-amber-400/10 text-violet-300')
                                    }
                                  >
                                    {b.badge}
                                  </span>
                                ) : null}
                              </span>
                              <span className="block text-[11px] leading-snug text-zinc-400 line-clamp-2">
                                {meta?.desc}
                              </span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                  <div className="col-span-5 border-l border-white/[0.07] pl-4 grid grid-cols-2 gap-3">
                    {[
                      {
                        media: VIDEOS.solBroadcast,
                        label: 'Developer REST API',
                        sub: 'Local FastAPI OpenAPI endpoints + FCPXML automation',
                        href: '/business/api',
                      },
                      {
                        media: VIDEOS.solAgency,
                        label: 'Teams & Agencies',
                        sub: 'Brand Kit, versioned revisions & Resolve handoff',
                        href: '/business/teams',
                      },
                    ].map((card) => (
                      <Link
                        key={card.href}
                        href={card.href}
                        onClick={() => setOpen(null)}
                        className="group rounded-[18px] overflow-hidden border border-white/[0.13] bg-[#070709] hover:border-white/[0.28] transition-colors flex flex-col justify-between"
                      >
                        <div className="px-3 pt-3 pb-2">
                          <p className="text-[12px] font-semibold text-white group-hover:text-cyan-300 transition-colors">
                            {card.label}
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">{card.sub}</p>
                        </div>
                        <video
                          src={card.media.video}
                          poster={card.media.poster}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          className="w-full h-36 object-cover"
                        />
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              {open === 'ai-producer' ? (
                <div className="grid grid-cols-12 gap-4 items-stretch">
                  <div className="col-span-7">
                    <p className="px-2 pb-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                      AI Producer · Local Auto-Edit
                    </p>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                      {AI_PRODUCER_NAV.map((item) => {
                        const meta = AI_PRODUCER_META[item.slug];
                        const Icon = meta?.icon ?? Wand2;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setOpen(null)}
                            className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-white/[0.06] group"
                          >
                            <span className="w-8 h-8 shrink-0 rounded-lg bg-white/[0.06] border border-white/[0.13] flex items-center justify-center text-zinc-300 group-hover:text-white">
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5 text-[13px] text-zinc-200 group-hover:text-white">
                                <span className="truncate">{item.name}</span>
                                {item.badge ? (
                                  <span
                                    className={
                                      'shrink-0 text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ' +
                                      (item.badge === 'Ready'
                                        ? 'border-violet-400/30 bg-violet-400/10 text-violet-300'
                                        : item.badge === 'Partial'
                                          ? 'border-sky-400/30 bg-sky-400/10 text-sky-300'
                                          : 'border-amber-400/30 bg-amber-400/10 text-violet-300')
                                    }
                                  >
                                    {item.badge}
                                  </span>
                                ) : null}
                              </span>
                              <span className="block text-[11px] leading-snug text-zinc-400 line-clamp-2">
                                {meta?.desc}
                              </span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                  <div className="col-span-5 border-l border-white/[0.07] pl-4 grid grid-cols-2 gap-3">
                    {[
                      {
                        media: VIDEOS.featBroll,
                        label: '7-stage local pipeline',
                        sub: 'Whisper, OpenCV active-speaker crop & libass captions',
                        href: '/ai-producer/how-it-works',
                      },
                      {
                        media: VIDEOS.featCooking,
                        label: '7 niche style presets',
                        sub: 'Configure caption theme, ratio & launch in Studio',
                        href: '/ai-producer/presets',
                      },
                    ].map((card) => (
                      <Link
                        key={card.href}
                        href={card.href}
                        onClick={() => setOpen(null)}
                        className="group rounded-[18px] overflow-hidden border border-white/[0.13] bg-[#070709] hover:border-white/[0.28] transition-colors flex flex-col justify-between"
                      >
                        <div className="px-3 pt-3 pb-2">
                          <p className="text-[12px] font-semibold text-white group-hover:text-cyan-300 transition-colors">
                            {card.label}
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">{card.sub}</p>
                        </div>
                        <video
                          src={card.media.video}
                          poster={card.media.poster}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          className="w-full h-36 object-cover object-top"
                        />
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </header>
  );
}
