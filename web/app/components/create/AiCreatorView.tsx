'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

type Mode = 'single' | 'batch';
type Tier = 'local_rig' | 'budget_cloud' | 'cinematic_cloud';
type Concept = {
  id: string;
  lane: string;
  slug: string;
  title: string;
  hook: string;
  premise: string;
  takeaway: string;
  tags: string[];
  status?: string;
  mp4_path?: string | null;
  youtube_url?: string | null;
  scheduled_publish_at?: string | null;
};
type Job = {
  job_id?: string;
  status?: string;
  stage?: string;
  shot_index?: number;
  qa_retries?: number;
  project_id?: string | null;
  error?: string | null;
  keyframes?: { index: number; url: string; qa_ok: boolean }[];
};

const SAMPLE: Concept[] = [
  {
    id: '01',
    lane: 'comedy',
    slug: 'stickman-vs-one-tiny-mosquito',
    title: 'Stickman vs. One Tiny Mosquito',
    hook: 'Camping in the woods is super peaceful until one tiny mosquito buzzes by.',
    premise: 'The stickman swings a pan and misses every time.',
    takeaway: 'The tiniest bug always wins the camping trip.',
    tags: ['#stickman', '#comedy', '#shorts'],
    status: 'pending',
  },
  {
    id: '02',
    lane: 'lessons',
    slug: 'stickman-shares-the-last-cookie',
    title: 'Stickman Shares the Last Cookie',
    hook: 'One cookie is left and two stickmen both want it.',
    premise: 'They try splitting it and the crumbs go everywhere.',
    takeaway: 'Sharing still counts when the pieces are tiny.',
    tags: ['#stickman', '#lessons', '#shorts'],
    status: 'pending',
  },
  {
    id: '03',
    lane: 'games',
    slug: 'stickman-countdown-race',
    title: 'Stickman Countdown Race',
    hook: 'The race starts in three and nobody tied their shoes.',
    premise: 'He hops, trips, and still crosses the line.',
    takeaway: 'Starting messy can still finish first.',
    tags: ['#stickman', '#games', '#shorts'],
    status: 'pending',
  },
];

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { error: text || `HTTP ${response.status}` };
  }
}

export function AiCreatorView() {
  const [mode, setMode] = useState<Mode>('single');
  const [title, setTitle] = useState('Stickman vs. One Tiny Mosquito');
  const [lane, setLane] = useState('comedy');
  const [prompt, setPrompt] = useState('Camping is peaceful until one tiny mosquito buzzes by. The tiniest bug always wins.');
  const [concepts, setConcepts] = useState<Concept[]>(SAMPLE);
  const [manifestText, setManifestText] = useState(JSON.stringify({ channel: 'Otaku Oasis', style_preset: 'ricks_clips_stickman', concepts: SAMPLE }, null, 2));
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [publishAt, setPublishAt] = useState('2026-12-29T07:00:00+01:00');
  const [madeForKids, setMadeForKids] = useState(false);
  const [tier, setTier] = useState<Tier>('local_rig');
  const [quoteNote, setQuoteNote] = useState('Cost preview: $0.00. Free local tier.');

  useEffect(() => {
    let cancelled = false;
    async function loadQuote() {
      if (tier === 'local_rig') {
        setQuoteNote('Cost preview: $0.00. Free local tier. No API key required.');
        return;
      }
      const response = await fetch('/api/generator/quote', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, prompt }),
      });
      const body = await readJson(response);
      if (cancelled) return;
      if (body.available && typeof body.cost_usd === 'number') {
        setQuoteNote(`Cost preview: $${body.cost_usd.toFixed(2)} before the 4-shot render.`);
      } else {
        setQuoteNote(String(body.reason || body.detail || 'Cloud quote needs REVANA_API_KEY. The free tier stays at $0.'));
      }
    }
    void loadQuote().catch(() => {
      if (!cancelled) setQuoteNote('Cost preview is unavailable until the local engine answers.');
    });
    return () => {
      cancelled = true;
    };
  }, [tier, prompt]);

  const rows = useMemo(() => concepts.slice(0, 30), [concepts]);

  function applyManifest() {
    try {
      const parsed = JSON.parse(manifestText) as { concepts?: Concept[] };
      if (!Array.isArray(parsed.concepts) || !parsed.concepts.length) {
        setNotice('Manifest needs a concepts array.');
        return;
      }
      setConcepts(parsed.concepts);
      setNotice(`Loaded ${parsed.concepts.length} concept${parsed.concepts.length === 1 ? '' : 's'}.`);
    } catch {
      setNotice('That manifest is not valid JSON.');
    }
  }

  async function poll(jobId: string) {
    for (let i = 0; i < 240; i += 1) {
      const response = await fetch('/api/generator/job', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job_id: jobId }),
      });
      const body = await readJson(response);
      if (response.status === 401) {
        setNotice('Sign in to watch this job.');
        return;
      }
      setJob(body as Job);
      if (body.status === 'complete' || body.status === 'failed' || body.status === 'engine_offline') return;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  async function generateSingle() {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/generator/shorts', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, lane, prompt, provider_mode: tier, style_preset: 'ricks_clips_stickman', qa_strict: true }),
      });
      const body = await readJson(response);
      if (response.status === 401) {
        setNotice('Sign in on this computer, then generate. The free tier still runs locally.');
        return;
      }
      if (body.status === 'engine_offline') {
        setNotice('The local engine is offline. This Short is queued and will render when the PC is back.');
        setJob(body as Job);
        return;
      }
      if (!response.ok) {
        setNotice(String(body.detail || body.error || 'Could not start the Short.'));
        return;
      }
      setJob(body as Job);
      if (typeof body.job_id === 'string') await poll(body.job_id);
    } finally {
      setBusy(false);
    }
  }

  async function generateBatch() {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/generator/batches', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concepts: concepts.slice(0, 30),
          style_preset: 'ricks_clips_stickman',
          provider_mode: tier,
          concurrency: 1,
        }),
      });
      const body = await readJson(response);
      if (response.status === 401) {
        setNotice('Sign in to run a batch on the local engine.');
        return;
      }
      if (body.status === 'engine_offline') {
        setNotice('Engine offline. The batch is queued and will resume when CLIPEX is back.');
        setJob(body as Job);
        return;
      }
      if (!response.ok) {
        setNotice(String(body.detail || body.error || 'Could not start the batch.'));
        return;
      }
      setJob(body as Job);
      if (typeof body.job_id === 'string') await poll(body.job_id);
    } finally {
      setBusy(false);
    }
  }

  async function regenerate(index: number) {
    if (!job?.job_id) return;
    setBusy(true);
    try {
      const response = await fetch('/api/generator/regenerate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job_id: job.job_id, index }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setNotice(String(body.detail || body.error || 'Could not regenerate that keyframe.'));
        return;
      }
      setNotice(`Shot ${index} keyframe regenerated.`);
      await poll(job.job_id);
    } finally {
      setBusy(false);
    }
  }

  async function schedule() {
    if (!job?.project_id) {
      setNotice('Generate a Short first so there is a project to schedule.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/generator/youtube', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: job.project_id,
          title,
          description: prompt,
          tags: ['stickman', 'shorts'],
          publish_at: publishAt,
          made_for_kids: madeForKids,
        }),
      });
      const body = await readJson(response);
      if (body.status === 'engine_offline') {
        setNotice('Engine offline. The YouTube schedule was queued.');
        return;
      }
      if (body.ok && body.youtube_url) {
        setNotice(`Scheduled: ${String(body.youtube_url)}`);
        return;
      }
      setNotice(String(body.error || body.detail || 'YouTube did not accept the schedule.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-200/80">AI Creator</p>
      <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-5xl">Stickman Shorts from a sentence.</h1>
      <p className="mt-4 max-w-2xl text-base text-zinc-300">
        Four shots, a fitted voiceover, burned captions, and a 1080×1920 file. The default path stays on this computer and does not call a paid image or voice API.
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        {([
          ['local_rig', '$0 Free / Local', 'CPU puppet. No API key.'],
          ['budget_cloud', 'Budget Cloud', 'Revana, only when a key is set.'],
          ['cinematic_cloud', 'Cinematic Cloud', 'Revana cinematic models, only when a key is set.'],
        ] as const).map(([id, label, detail]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTier(id)}
            className={`rounded-2xl border px-4 py-3 text-left ${tier === id ? 'border-amber-300/70 bg-amber-300/10' : 'border-white/10 bg-white/[0.03]'}`}
          >
            <span className="block text-sm font-semibold text-white">{label}</span>
            <span className="mt-1 block text-xs text-zinc-400">{detail}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-zinc-300">{quoteNote}</p>

      <div className="mt-8 flex gap-2">
        {(['single', 'batch'] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setMode(item)}
            className={`rounded-full px-4 py-2 text-sm ${mode === item ? 'bg-white text-black' : 'border border-white/15 text-zinc-200'}`}
          >
            {item === 'single' ? 'Single Short' : '30-Video Batch'}
          </button>
        ))}
      </div>

      {mode === 'single' ? (
        <div className="mt-8 grid gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <label className="grid gap-1 text-sm text-zinc-300">
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
          </label>
          <label className="grid gap-1 text-sm text-zinc-300">
            Lane
            <select value={lane} onChange={(e) => setLane(e.target.value)} className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white">
              <option value="comedy">Comedy</option>
              <option value="lessons">Lessons</option>
              <option value="games">Games</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm text-zinc-300">
            Concept
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
          </label>
          <button type="button" disabled={busy} onClick={generateSingle} className="w-fit rounded-full bg-amber-300 px-5 py-2 text-sm font-semibold text-black disabled:opacity-50">
            {busy ? 'Working…' : 'Generate Short'}
          </button>
        </div>
      ) : (
        <div className="mt-8 grid gap-4">
          <label className="grid gap-1 text-sm text-zinc-300">
            Manifest JSON
            <textarea value={manifestText} onChange={(e) => setManifestText(e.target.value)} rows={8} className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white" />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={applyManifest} className="rounded-full border border-white/15 px-4 py-2 text-sm text-white">Load table</button>
            <button type="button" disabled={busy} onClick={generateBatch} className="rounded-full bg-amber-300 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
              {busy ? 'Working…' : `Generate batch (${Math.min(rows.length, 30)})`}
            </button>
          </div>
          <div className="overflow-x-auto rounded-3xl border border-white/10">
            <table className="min-w-full text-left text-sm text-zinc-200">
              <thead className="bg-white/5 text-xs uppercase tracking-wide text-zinc-400">
                <tr>
                  <th className="px-3 py-2">ID</th>
                  <th className="px-3 py-2">Lane</th>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">YouTube</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-white/10">
                    <td className="px-3 py-2">{row.id}</td>
                    <td className="px-3 py-2">{row.lane}</td>
                    <td className="px-3 py-2">{row.title}</td>
                    <td className="px-3 py-2">{row.status || 'pending'}</td>
                    <td className="px-3 py-2">{row.youtube_url || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {job ? (
        <div className="mt-8 rounded-3xl border border-white/10 p-5">
          <p className="text-sm text-zinc-300">
            Job {job.job_id || '—'} · {job.status || 'queued'} · {job.stage || 'starting'} · shot {job.shot_index || 0} · QA retries {job.qa_retries || 0}
          </p>
          {job.error ? <p className="mt-2 text-sm text-red-300">{job.error}</p> : null}
          {job.project_id ? (
            <p className="mt-2 text-sm">
              <Link className="text-amber-200 underline" href={`/projects/${job.project_id}/clips/1/download`}>Download the Short</Link>
            </p>
          ) : null}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(job.keyframes || []).map((frame) => (
              <figure key={frame.index} className="rounded-2xl border border-white/10 p-2">
                {frame.qa_ok ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/generator/keyframe?job_id=${job.job_id}&index=${frame.index}`} alt={`Shot ${frame.index} keyframe`} className="aspect-[9/16] w-full rounded-xl object-cover" />
                ) : (
                  <div className="grid aspect-[9/16] place-items-center rounded-xl bg-black/40 text-xs text-zinc-400">QA hold</div>
                )}
                <button type="button" disabled={busy} onClick={() => regenerate(frame.index)} className="mt-2 w-full rounded-full border border-white/15 py-1 text-xs text-white">
                  Regenerate
                </button>
              </figure>
            ))}
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <label className="grid gap-1 text-sm text-zinc-300">
              Publish at
              <input value={publishAt} onChange={(e) => setPublishAt(e.target.value)} className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input type="checkbox" checked={madeForKids} onChange={(e) => setMadeForKids(e.target.checked)} />
              Made for Kids
            </label>
            <p className="text-xs text-zinc-500 sm:col-span-3">Off by default. Leave it off for a general audience so comments and subscriber notifications stay on.</p>
            <button type="button" disabled={busy} onClick={schedule} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
              Schedule on YouTube
            </button>
          </div>
        </div>
      ) : null}
      {notice ? <p className="mt-4 text-sm text-zinc-300">{notice}</p> : null}
    </section>
  );
}
