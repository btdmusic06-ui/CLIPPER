'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  Search,
  Terminal,
  Wrench,
} from 'lucide-react';
import { FeatureVideo } from '../features/FeatureVideo';
import {
  BLOG_ARTICLES,
  CHANGELOG_ENTRIES,
  HELP_ARTICLES,
  LEARNING_LESSONS,
  WORKFLOW_BLUEPRINTS,
  type BlogArticle,
} from '../../lib/resourceData';

const pillClass = (active: boolean) =>
  'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ' +
  (active
    ? 'bg-white text-black border-white'
    : 'bg-white/[0.03] text-zinc-300 border-white/[0.1] hover:border-white/25 hover:text-white');

/* 1. CUSTOMER STORIES — REAL WORKFLOW BLUEPRINTS */
export function CustomerStoriesView() {
  const audiences = ['All', 'Creators', 'Agencies', 'Podcasters', 'E-commerce', 'Real estate', 'Church'] as const;
  const [filter, setFilter] = useState<(typeof audiences)[number]>('All');

  const items = filter === 'All' ? WORKFLOW_BLUEPRINTS : WORKFLOW_BLUEPRINTS.filter((b) => b.audience === filter);

  return (
    <div className="space-y-12">
      <section className="max-w-3xl">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
          <BookOpen className="w-3.5 h-3.5 text-cyan-300" />
          Workflow blueprints
        </span>
        <h1 className="mt-4 text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Real CLIPPER workflows across creator &amp; team pipelines
        </h1>
        <p className="mt-4 text-base text-zinc-400 leading-relaxed">
          Honest, reproducible production blueprints showing what goes in, which local CLIPPER engine stages run on your machine, and what files you export — no invented metrics or fabricated testimonials.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        {audiences.map((aud) => (
          <button key={aud} type="button" onClick={() => setFilter(aud)} className={pillClass(filter === aud)}>
            {aud}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {items.map((bp) => (
          <article
            key={bp.id}
            className="rounded-3xl border border-white/[0.14] bg-[#09090b] overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="p-4 pb-0">
                <FeatureVideo
                  media={bp.media}
                  aspect="video"
                  label={bp.audience}
                  specBadge={bp.specBadge}
                  objectClass={bp.objectClass}
                />
              </div>
              <div className="p-6">
                <h2 className="text-xl font-semibold text-white tracking-tight">{bp.title}</h2>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{bp.summary}</p>

                <div className="mt-5 grid grid-cols-1 gap-2.5 text-xs">
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <p className="font-mono uppercase tracking-[0.14em] text-zinc-500 text-[10px]">01 · What goes in</p>
                    <p className="mt-1 text-zinc-200">{bp.inputSpec}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <p className="font-mono uppercase tracking-[0.14em] text-cyan-300 text-[10px]">02 · Local engine</p>
                    <p className="mt-1 text-zinc-200">{bp.engineSteps}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <p className="font-mono uppercase tracking-[0.14em] text-zinc-500 text-[10px]">03 · What you export</p>
                    <p className="mt-1 text-zinc-200">{bp.exportSpec}</p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {bp.toolsUsed.map((t) => (
                    <span
                      key={t}
                      className="rounded-full border border-white/[0.13] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-mono text-zinc-300"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 pb-6 pt-2 flex flex-wrap items-center gap-3">
              <Link
                href={bp.studioHref}
                className="inline-flex items-center gap-1.5 rounded-full bg-white text-black px-4 py-2 text-xs font-semibold hover:bg-zinc-200 transition-colors"
              >
                Open in Studio <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href={bp.solutionHref}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] transition-colors"
              >
                {bp.audience} solution
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

/* 2. BLOG — EDITORIAL HERO + CATEGORY FILTERS + IN-PAGE ARTICLE READER */
export function BlogView() {
  const categories = ['All', 'Local Engine', 'Audio & Captions', 'Reframe & Vision', 'Editing & Export'] as const;
  const [cat, setCat] = useState<(typeof categories)[number]>('All');
  const [activeArticle, setActiveArticle] = useState<BlogArticle>(BLOG_ARTICLES[0]);

  const filtered = cat === 'All' ? BLOG_ARTICLES : BLOG_ARTICLES.filter((a) => a.category === cat);
  const gridArticles = filtered.filter((a) => a.id !== activeArticle.id);

  return (
    <div className="space-y-12">
      <section className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
            <FileText className="w-3.5 h-3.5 text-cyan-300" />
            CLIPPER Engineering &amp; Creator Blog
          </span>
          <h1 className="mt-4 text-3xl sm:text-4xl font-bold tracking-tight text-white">
            {activeArticle.title}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-zinc-400 leading-relaxed">{activeArticle.excerpt}</p>
          <div className="mt-4 flex items-center gap-3 text-xs font-mono text-zinc-500">
            <span className="text-cyan-300">{activeArticle.category}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> {activeArticle.readTime}
            </span>
            <span>·</span>
            <span>{activeArticle.updated}</span>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="#article-reader"
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-black px-4 py-2 text-xs font-semibold hover:bg-zinc-200 transition-colors"
            >
              Read full guide <ChevronRight className="w-3.5 h-3.5" />
            </a>
            <Link
              href={activeArticle.studioHref}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] transition-colors"
            >
              Try in Studio
            </Link>
          </div>
        </div>
        <div className="lg:col-span-6">
          <FeatureVideo
            media={activeArticle.media}
            aspect="video"
            label={activeArticle.category}
            specBadge={activeArticle.specBadge}
          />
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <button key={c} type="button" onClick={() => setCat(c)} className={pillClass(cat === c)}>
            {c}
          </button>
        ))}
      </div>

      {gridArticles.length > 0 ? (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {gridArticles.map((art) => {
          const isSelected = activeArticle.id === art.id;
          return (
            <button
              key={art.id}
              type="button"
              onClick={() => {
                setActiveArticle(art);
                const el = document.getElementById('article-reader');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className={
                'text-left rounded-2xl border p-4 transition-colors flex flex-col justify-between ' +
                (isSelected
                  ? 'border-cyan-400/50 bg-cyan-400/[0.04]'
                  : 'border-white/[0.14] bg-[#09090b] hover:border-white/25')
              }
            >
              <div>
                <FeatureVideo media={art.media} aspect="video" label={art.category} specBadge={art.specBadge} />
                <div className="mt-4 flex items-center gap-2 text-[11px] font-mono text-zinc-500">
                  <span>{art.readTime}</span>
                  <span>·</span>
                  <span>{art.updated}</span>
                </div>
                <h2 className="mt-1.5 text-base font-semibold text-white">{art.title}</h2>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{art.excerpt}</p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-cyan-300">
                {isSelected ? 'Reading below' : 'Open guide'} <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          );
        })}
      </div>
      ) : null}

      <section id="article-reader" className="rounded-3xl border border-white/[0.1] bg-[#08080a] p-6 sm:p-10 space-y-6">
        <div className="border-b border-white/[0.13] pb-5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">
            In-page reader · {activeArticle.category}
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">{activeArticle.title}</h2>
          <p className="mt-2 text-sm text-zinc-400">{activeArticle.excerpt}</p>
        </div>

        <div className="space-y-6 max-w-3xl">
          {activeArticle.sections.map((sec) => (
            <div key={sec.heading} className="space-y-2.5">
              <h3 className="text-lg font-semibold text-white">{sec.heading}</h3>
              <p className="text-sm text-zinc-300 leading-relaxed">{sec.body}</p>
              {sec.code ? (
                <pre className="rounded-xl border border-white/[0.13] bg-black p-4 text-xs font-mono text-cyan-300 overflow-x-auto">
                  {sec.code}
                </pre>
              ) : null}
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-white/[0.13] flex flex-wrap items-center gap-3">
          <Link
            href={activeArticle.studioHref}
            className="inline-flex items-center gap-1.5 rounded-full bg-white text-black px-5 py-2.5 text-xs font-semibold hover:bg-zinc-200 transition-colors"
          >
            Open this workflow in Studio <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/resources/help-center"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] transition-colors"
          >
            View Help center docs
          </Link>
        </div>
      </section>
    </div>
  );
}

/* 3. LEARNING CENTER — FILTERABLE VIDEO WALKTHROUGHS + INTERACTIVE CHECKLIST */
export function LearningCenterView() {
  const tracks = ['All', 'Quickstart', 'Framing & Captions', 'Finishing & Export'] as const;
  const [track, setTrack] = useState<(typeof tracks)[number]>('All');
  const [doneIds, setDoneIds] = useState<string[]>([]);

  const lessons = track === 'All' ? LEARNING_LESSONS : LEARNING_LESSONS.filter((l) => l.track === track);
  const toggleDone = (id: string) =>
    setDoneIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="space-y-12">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
            <GraduationCap className="w-3.5 h-3.5 text-cyan-300" />
            Learning center
          </span>
          <h1 className="mt-4 text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Step-by-step video walkthroughs for CLIPPER Studio
          </h1>
          <p className="mt-3 text-base text-zinc-400">
            Nine practical guides covering local ingest, ClipAnything prompts, active-speaker reframing, Brand Kit assets, audio polish, and FCPXML export.
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.14] bg-[#09090b] px-5 py-4 shrink-0">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500">Quickstart progress</p>
          <p className="mt-1 text-2xl font-bold text-white">
            {doneIds.length}{' '}
            <span className="text-sm font-normal text-zinc-500">/ {LEARNING_LESSONS.length} completed</span>
          </p>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {tracks.map((t) => (
          <button key={t} type="button" onClick={() => setTrack(t)} className={pillClass(track === t)}>
            {t}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {lessons.map((lesson) => {
          const isDone = doneIds.includes(lesson.id);
          return (
            <article
              key={lesson.id}
              className="rounded-2xl border border-white/[0.14] bg-[#09090b] overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="p-3.5 pb-0">
                  <FeatureVideo
                    media={lesson.media}
                    aspect="video"
                    label={lesson.duration}
                    specBadge={lesson.specBadge}
                  />
                </div>
                <div className="p-5">
                  <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">{lesson.track}</p>
                  <h2 className="mt-1 text-base font-semibold text-white">{lesson.title}</h2>
                  <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{lesson.summary}</p>
                  <ol className="mt-4 space-y-1.5 text-xs text-zinc-300">
                    {lesson.steps.map((st, idx) => (
                      <li key={st} className="flex items-start gap-2">
                        <span className="font-mono text-[10px] text-zinc-500 mt-0.5">0{idx + 1}</span>
                        <span>{st}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-2">
                <Link
                  href={lesson.studioHref}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-white hover:text-cyan-300 transition-colors"
                >
                  Practice in Studio <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => toggleDone(lesson.id)}
                  className={
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] border transition-colors ' +
                    (isDone
                      ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-300'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white')
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isDone ? 'Done' : 'Mark done'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/* 4. HELP CENTER — STICKY DOCS SIDEBAR + LIVE SEARCH + STATIC ENGINE SPECS */
export function HelpCenterView() {
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string>(HELP_ARTICLES[0].id);

  const q = query.trim().toLowerCase();
  const visible = q
    ? HELP_ARTICLES.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.section.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q) ||
          a.body.some((p) => p.toLowerCase().includes(q)) ||
          (a.code?.toLowerCase().includes(q) ?? false)
      )
    : HELP_ARTICLES;

  return (
    <div className="space-y-10">
      <section className="max-w-3xl">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
          <HelpCircle className="w-3.5 h-3.5 text-cyan-300" />
          Help center &amp; local documentation
        </span>
        <h1 className="mt-4 text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Documentation for CLIPPER’s local engine &amp; Studio
        </h1>
        <p className="mt-3 text-base text-zinc-400">
          Search setup commands, FastAPI endpoints, Brand Kit rules, FCPXML handoff notes, and troubleshooting steps. No background telemetry or auto-probes are fired from this page.
        </p>

        <div className="mt-6 relative max-w-xl">
          <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search docs (e.g. FFmpeg, FCPXML, Brand Kit, CLIPPER_MAX_UPLOAD_MB, MCP)..."
            className="w-full rounded-full border border-white/15 bg-[#09090b] pl-11 pr-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-400/60"
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-4 lg:sticky lg:top-24 rounded-2xl border border-white/[0.14] bg-[#09090b] p-4 space-y-1">
          <p className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
            Documentation index ({visible.length})
          </p>
          {visible.map((art) => (
            <a
              key={art.id}
              href={'#' + art.id}
              onClick={() => setActiveId(art.id)}
              className={
                'block rounded-xl px-3 py-2 text-xs transition-colors ' +
                (activeId === art.id
                  ? 'bg-white/[0.09] text-white font-medium'
                  : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200')
              }
            >
              {art.section}
            </a>
          ))}

          <div className="mt-4 pt-4 border-t border-white/[0.13] px-2.5 space-y-2">
            <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-500 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-cyan-300" />
              Manual capability probe
            </p>
            <code className="block rounded-lg bg-black border border-white/[0.13] p-2.5 text-[11px] font-mono text-zinc-300 break-all">
              curl http://127.0.0.1:8000/api/capabilities
            </code>
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-6">
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.14] bg-[#09090b] p-8 text-center">
              <p className="text-sm text-zinc-300">No documentation matched “{query}”.</p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-3 text-xs font-medium text-cyan-300 hover:underline"
              >
                Clear search
              </button>
            </div>
          ) : (
            visible.map((art) => (
              <article
                key={art.id}
                id={art.id}
                className="scroll-mt-24 rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300">
                    {art.section}
                  </span>
                  {art.statusNote ? (
                    <span className="rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-mono text-zinc-300">
                      {art.statusNote}
                    </span>
                  ) : null}
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-white">{art.title}</h2>
                <p className="text-sm text-zinc-400">{art.summary}</p>
                <div className="space-y-3 pt-1">
                  {art.body.map((para) => (
                    <p key={para} className="text-sm text-zinc-300 leading-relaxed">
                      {para}
                    </p>
                  ))}
                </div>
                {art.code ? (
                  <pre className="rounded-xl border border-white/[0.13] bg-black p-4 text-xs font-mono text-cyan-300 overflow-x-auto">
                    {art.code}
                  </pre>
                ) : null}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* 5. PRODUCT CHANGELOG — FILTERABLE LIVE VS. PLANNED TIMELINE */
export function ChangelogView() {
  const filters = ['All', 'Live', 'Planned'] as const;
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');

  const entries = filter === 'All' ? CHANGELOG_ENTRIES : CHANGELOG_ENTRIES.filter((e) => e.status === filter);

  return (
    <div className="space-y-12">
      <section className="max-w-3xl">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300">
          <History className="w-3.5 h-3.5 text-cyan-300" />
          Product changelog
        </span>
        <h1 className="mt-4 text-4xl sm:text-5xl font-bold tracking-tight text-white">
          Live releases &amp; transparent roadmap
        </h1>
        <p className="mt-3 text-base text-zinc-400">
          Every shipped capability in CLIPPER v7 alongside planned backend work — clearly tagged as <span className="text-emerald-300">Live</span> or <span className="text-violet-300">Planned</span>.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={pillClass(filter === f)}>
            {f}
          </button>
        ))}
      </div>

      <div className="space-y-6">
        {entries.map((entry) => (
          <article
            key={entry.id}
            className="rounded-3xl border border-white/[0.14] bg-[#09090b] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
          >
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
                <span
                  className={
                    'rounded-full px-2.5 py-0.5 border text-[11px] ' +
                    (entry.status === 'Live'
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                      : 'border-amber-400/30 bg-amber-400/10 text-violet-300')
                  }
                >
                  {entry.status}
                </span>
                <span className="text-zinc-300">{entry.version}</span>
                <span className="text-zinc-600">·</span>
                <span className="text-zinc-500">{entry.date}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">{entry.title}</h2>
              <p className="text-sm text-zinc-400 leading-relaxed">{entry.summary}</p>
              <ul className="space-y-1.5 pt-1 text-xs text-zinc-300">
                {entry.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <Wrench className="w-3.5 h-3.5 text-cyan-300 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            {entry.media ? (
              <div className="lg:col-span-5">
                <FeatureVideo
                  media={entry.media}
                  aspect="video"
                  label={entry.status}
                  specBadge={entry.specBadge}
                />
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
