import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Clapperboard, Copy, ExternalLink, Flame, Hash, Loader2, Scissors, Search, Sparkles, TrendingUp } from 'lucide-react';
import * as api from '../lib/api';
import type { Capabilities, TrendFocus, TrendJob, TrendReport, TrendVideo } from '../lib/types';
import { compactNumber, liftLabel, planText } from '../lib/trends';

const FOCUS_OPTIONS: Array<{ id: TrendFocus; label: string }> = [
  { id: 'any', label: 'Any length' },
  { id: 'shorts', label: 'Short videos' },
  { id: 'long', label: 'Long videos' },
];

function minutes(seconds: number | null): string {
  if (!seconds) return '';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-white/[0.08] bg-black/20 px-4 py-3">
      <p className="text-[11px] text-zinc-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-white">{value}</p>
      {hint ? <p className="text-[11px] text-zinc-500">{hint}</p> : null}
    </div>
  );
}

function VideoRow({ video, onClip }: { video: TrendVideo; onClip?: (url: string) => void }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 p-2">
      {video.thumbnail ? (
        <img src={video.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-12 w-20 shrink-0 rounded-lg object-cover" />
      ) : (
        <div className="h-12 w-20 shrink-0 rounded-lg bg-white/5" />
      )}
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-xs font-medium text-zinc-100">{video.title}</p>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          {video.channel ? `${video.channel} · ` : ''}
          {video.views !== null ? `${compactNumber(video.views)} views` : 'views hidden'}
          {video.duration ? ` · ${minutes(video.duration)}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        <a
          href={video.url}
          target="_blank"
          rel="noreferrer noopener"
          title="Watch on YouTube"
          aria-label={`Watch ${video.title} on YouTube`}
          className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
        {onClip ? (
          <button
            type="button"
            onClick={() => onClip(video.url)}
            title="Make clips from this video (only videos you have the right to use)"
            aria-label={`Make clips from ${video.title}`}
            className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <Scissors className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </li>
  );
}

export function TrendsView({
  caps,
  offline,
  website,
  initialTopic = '',
  onMakeVideo,
  onClipUrl,
  onNotify,
}: {
  caps: Capabilities | null;
  offline: boolean;
  website: boolean;
  initialTopic?: string;
  onMakeVideo?: (text: string) => void;
  onClipUrl?: (url: string) => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [topic, setTopic] = useState(initialTopic);
  const [focus, setFocus] = useState<TrendFocus>('any');
  const [job, setJob] = useState<TrendJob | null>(null);
  const [recent, setRecent] = useState<TrendJob[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [aiModel, setAiModel] = useState<string | null>(null);
  const autoStarted = useRef(false);
  const available = caps?.features?.trend_research === true && !offline;

  useEffect(() => {
    if (!available) return;
    api.getTrendStatus().then((s) => setAiModel(s.ai_model)).catch(() => undefined);
    api.listTrendResearch().then(setRecent).catch(() => undefined);
  }, [available]);

  useEffect(() => {
    if (available && initialTopic.trim() && !autoStarted.current) {
      autoStarted.current = true;
      void research(initialTopic, focus);
    }
  }, [available, initialTopic]);

  const active = job && (job.status === 'queued' || job.status === 'working');
  useEffect(() => {
    if (!job || !active) return;
    const timer = window.setTimeout(async () => {
      try {
        const next = await api.getTrendResearch(job.id);
        setJob(next);
        if (next.status === 'done' || next.status === 'error') {
          api.listTrendResearch().then(setRecent).catch(() => undefined);
          if (next.status === 'error') setError(next.error || 'Trend research failed.');
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Lost track of the research. Try again.');
        setJob(null);
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [job, active]);

  async function research(nextTopic: string, nextFocus: TrendFocus) {
    const clean = nextTopic.trim();
    if (!clean) {
      setError('Type a topic or niche, for example "home workouts".');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const started = await api.startTrendResearch(clean, nextFocus);
      setJob(started);
      if (started.status === 'error') setError(started.error || 'Trend research failed.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the research');
    } finally {
      setBusy(false);
    }
  }

  async function openRecent(item: TrendJob) {
    try {
      const full = await api.getTrendResearch(item.id);
      setJob(full);
      setTopic(full.topic);
      setFocus(full.focus);
      setError(full.status === 'error' ? full.error || '' : '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That research is no longer available.');
    }
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(`Copied the ${what}.`, 'success');
    } catch {
      onNotify?.('Could not copy. Select the text and copy it instead.', 'error');
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void research(topic, focus);
  }

  if (!available) {
    return (
      <div className="mx-auto max-w-3xl space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
        <p className="font-semibold">Trend research isn't available right now</p>
        <p className="text-xs text-amber-200/80">
          {offline
            ? 'The CLIPEX engine is not running. Start it from the sidebar, then try again.'
            : 'Trend research is paused until a compliant data source is available. You can still create videos from your own files.'}
        </p>
      </div>
    );
  }

  const report: TrendReport | null | undefined = job?.status === 'done' ? job.report : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
          <TrendingUp className="h-5 w-5 text-violet-400" /> Trend research
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          See what's working on YouTube for a topic, then get video ideas, hashtags and a 7-day plan. It runs on{' '}
          {website ? 'the CLIPEX PC' : 'this computer'}
          {aiModel ? ' with its local AI model' : ''}.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={80}
              placeholder="A topic or niche, e.g. home workouts, budget travel, Valorant tips"
              aria-label="Topic to research"
              className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !!active}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy || active ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Research
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Video length">
          {FOCUS_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={focus === option.id}
              onClick={() => setFocus(option.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                focus === option.id
                  ? 'border-violet-400/60 bg-violet-500/20 font-medium text-white'
                  : 'border-white/[0.08] bg-black/20 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {option.label}
            </button>
          ))}
          {recent.length ? <span className="mx-1 h-5 w-px bg-white/10" aria-hidden /> : null}
          {recent.slice(0, 5).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void openRecent(item)}
              className="rounded-full border border-white/[0.08] bg-black/20 px-3 py-1.5 text-[11px] text-zinc-400 hover:text-zinc-200"
              title="Open this research again"
            >
              {item.topic}
            </button>
          ))}
        </div>
      </form>

      {error ? <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">{error}</p> : null}

      {active ? (
        <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-5 text-sm text-zinc-300" role="status">
          <Loader2 className="h-5 w-5 animate-spin text-violet-300" />
          <div>
            <p className="font-medium text-white">{job?.step || 'Starting'}…</p>
            <p className="text-xs text-zinc-500">
              {job?.step?.startsWith('Writing')
                ? 'The first run after the PC starts can take a few minutes while the AI model loads.'
                : 'Reading the most-watched videos and this month\u2019s uploads.'}
            </p>
          </div>
        </div>
      ) : null}

      {report ? (
        <div className="space-y-6">
          <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h3 className="text-lg font-semibold text-white">{report.topic}</h3>
              <span className="rounded-full border border-white/10 bg-black/30 px-2.5 py-1 text-[11px] text-zinc-400">
                {report.ideas_source === 'ai' ? `Ideas by ${report.ai_model || 'the local AI model'}` : 'Ideas from the counts (AI model not available)'}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-zinc-300">{report.summary}</p>
            {report.focus === 'shorts' ? (
              <p className="text-[11px] text-zinc-500">
                YouTube search doesn't list Shorts, so these numbers come from regular videos. The ideas and plan are for short videos.
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Videos read" value={String(report.videos_read)} hint="Top results and this month's uploads" />
              <Stat label="Views of the middle video" value={compactNumber(report.median_views)} hint="Half get more, half get fewer" />
              <Stat label="Middle video this month" value={compactNumber(report.month_median_views)} hint="Uploaded in the last month" />
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-violet-300" /> Video ideas
            </h3>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {report.ideas.map((idea, i) => (
                <article key={i} className="flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-layer-1 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white">{idea.title}</h4>
                    <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-zinc-400">
                      {idea.format === 'short' ? 'Short' : 'Long'}
                    </span>
                  </div>
                  {idea.hook ? <p className="text-xs text-zinc-300">“{idea.hook}”</p> : null}
                  {idea.why ? <p className="text-[11px] text-zinc-500">{idea.why}</p> : null}
                  <div className="mt-auto flex gap-2 pt-1">
                    {onMakeVideo ? (
                      <button
                        type="button"
                        onClick={() => onMakeVideo(`${idea.title}. ${idea.hook}`.trim())}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500/90 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-400"
                      >
                        <Clapperboard className="h-3.5 w-3.5" /> Make it
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void copy(`${idea.title}\n${idea.hook}`, 'idea')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/[0.06]"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">7-day plan</h3>
                <button
                  type="button"
                  onClick={() => void copy(planText(report), 'plan')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.06]"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy plan
                </button>
              </div>
              <ol className="space-y-2">
                {report.plan.map((entry) => (
                  <li key={entry.day} className="flex gap-3 rounded-xl bg-black/20 p-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-xs font-semibold text-violet-200">
                      {entry.day}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-100">
                        {entry.title} <span className="text-zinc-500">· {entry.format === 'short' ? 'short' : 'long'}</span>
                      </p>
                      {entry.note ? <p className="mt-0.5 text-[11px] text-zinc-500">{entry.note}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
              <div>
                <h3 className="text-sm font-semibold text-white">Words in the titles that get views</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {report.phrases.length ? (
                    report.phrases.map((p) => (
                      <span key={p.phrase} className="rounded-full border border-white/10 bg-black/30 px-2.5 py-1 text-[11px] text-zinc-200">
                        {p.phrase} <span className="text-zinc-500">×{p.videos}</span>
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-zinc-500">No words repeat across these titles.</span>
                  )}
                </div>
              </div>
              {report.rising_phrases.length ? (
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Flame className="h-4 w-4 text-orange-300" /> Rising this month
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {report.rising_phrases.map((p) => (
                      <span key={p.phrase} className="rounded-full border border-orange-400/30 bg-orange-400/10 px-2.5 py-1 text-[11px] text-orange-100">
                        {p.phrase}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Hash className="h-4 w-4 text-zinc-400" /> Hashtags
                  </h3>
                  {report.hashtags.length ? (
                    <button
                      type="button"
                      onClick={() => void copy(report.hashtags.join(' '), 'hashtags')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.06]"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  ) : null}
                </div>
                <p className="mt-2 text-xs text-zinc-300">{report.hashtags.join(' ') || 'No hashtags found.'}</p>
              </div>
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
              <h3 className="text-sm font-semibold text-white">Title styles</h3>
              {report.formats.length ? (
                <ul className="space-y-2.5">
                  {report.formats.map((f) => (
                    <li key={f.id}>
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-zinc-100">{f.label}</span>
                        <span className="text-zinc-400">
                          {liftLabel(f.lift)} · {Math.round(f.share * 100)}% of titles
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                        <div className="h-full rounded-full bg-violet-400" style={{ width: `${Math.min(100, Math.round((f.lift || 0) * 40))}%` }} />
                      </div>
                      <p className="mt-1 line-clamp-1 text-[11px] text-zinc-500">e.g. {f.example}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-zinc-500">No title style repeats often enough to compare.</p>
              )}
            </section>

            <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
              <h3 className="text-sm font-semibold text-white">Video length</h3>
              <ul className="space-y-2">
                {report.lengths.map((band) => (
                  <li key={band.id} className="flex items-center justify-between rounded-xl bg-black/20 px-3 py-2.5 text-xs">
                    <span className="text-zinc-200">{band.label}</span>
                    <span className="text-zinc-400">
                      {Math.round(band.share * 100)}% of videos · middle {compactNumber(band.median_views)} views
                    </span>
                  </li>
                ))}
              </ul>
              {report.channels.length ? (
                <p className="text-[11px] text-zinc-500">
                  Channels that show up most: {report.channels.map((c) => `${c.channel} (${c.videos})`).join(', ')}
                </p>
              ) : null}
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-white">Most-watched</h3>
              <ul className="space-y-2">
                {report.top_videos.map((v) => (
                  <VideoRow key={v.url} video={v} onClip={onClipUrl} />
                ))}
              </ul>
            </section>
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-white">Doing well this month</h3>
              {report.rising_videos.length ? (
                <ul className="space-y-2">
                  {report.rising_videos.map((v) => (
                    <VideoRow key={v.url} video={v} onClip={onClipUrl} />
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-zinc-500">YouTube returned no uploads from this month for this topic.</p>
              )}
            </section>
          </div>
          <p className="text-[11px] text-zinc-500">
            From public YouTube search results. Results for the same topic are kept for six hours. Only clip videos you have the right to use.
          </p>
        </div>
      ) : null}
    </div>
  );
}
