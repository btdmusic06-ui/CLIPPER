'use client';

import { useEffect, useMemo, useState } from 'react';
import { nextPending, parseManifest, sampleConcepts, toRfc3339, type Concept, type Lane, type Tier } from './batchPlan';

type Job = {
  job_id: string;
  status?: string;
  stage?: string;
  shot_index?: number;
  qa_retries?: number;
  mp4_path?: string | null;
  project_id?: string | null;
  error?: string | null;
  summary?: { completed?: number; skipped?: number; failed?: number; manifest_path?: string };
};

type Quote = {
  tier: string;
  available: boolean;
  cost_usd: number | null;
  reason?: string;
  note?: string;
};

const TIERS: Array<{ id: Tier; label: string; detail: string }> = [
  { id: 'free', label: '$0 Free / Local', detail: 'CPU puppet, edge voice, no API key.' },
  { id: 'budget_cloud', label: 'Budget Cloud', detail: 'Revana Nano Banana 2 and Wan 3.0 when a key is set.' },
  { id: 'cinematic_cloud', label: 'Cinematic Cloud', detail: 'Revana Nano Banana Pro and Kling 4.0 when a key is set.' },
];

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { error: text || `HTTP ${response.status}` };
  }
}

export function CreatorStudio() {
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [tier, setTier] = useState<Tier>('free');
  const [lane, setLane] = useState<Lane>('comedy');
  const [title, setTitle] = useState('Stickman vs One Tiny Mosquito');
  const [hook, setHook] = useState('Camping feels perfect until one tiny mosquito shows up.');
  const [premise, setPremise] = useState('He tries to swat it and misses. The mosquito slips into his ear and the campsite panics.');
  const [takeaway, setTakeaway] = useState('The tiniest bug always wins the trip.');
  const [concepts, setConcepts] = useState<Concept[]>(() => sampleConcepts(30));
  const [manifestText, setManifestText] = useState('');
  const [job, setJob] = useState<Job | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [madeForKids, setMadeForKids] = useState(false);
  const [publishAt, setPublishAt] = useState('2026-12-29T07:00');
  const [scheduleNote, setScheduleNote] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [frameTick, setFrameTick] = useState(0);

  const pending = useMemo(() => nextPending(concepts, 3), [concepts]);

  useEffect(() => {
    let cancelled = false;
    async function loadQuote() {
      if (tier === 'free') {
        setQuote({ tier: 'free', available: true, cost_usd: 0, note: 'Free local tier. No API key required.' });
        return;
      }
      const response = await fetch('/api/generator/quote', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tier, prompt: hook }),
      });
      const body = await readJson(response);
      if (cancelled) return;
      if (body.status === 'engine_offline') {
        setOffline(true);
        return;
      }
      setQuote({
        tier,
        available: Boolean(body.available),
        cost_usd: typeof body.cost_usd === 'number' ? body.cost_usd : null,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
        note: typeof body.note === 'string' ? body.note : undefined,
      });
    }
    void loadQuote().catch(() => {
      if (!cancelled) setOffline(true);
    });
    return () => {
      cancelled = true;
    };
  }, [tier, hook]);

  useEffect(() => {
    if (!job?.job_id || job.status === 'complete' || job.status === 'failed') return;
    const timer = window.setInterval(() => {
      void fetch(`/api/generator/jobs/${job.job_id}`, { credentials: 'include' })
        .then((response) => readJson(response))
        .then((body) => {
          if (body.status === 'engine_offline') {
            setOffline(true);
            return;
          }
          setJob(body as Job);
        })
        .catch(() => setOffline(true));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [job]);

  async function post(path: string, payload: unknown) {
    setError('');
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await readJson(response);
    if (body.status === 'engine_offline') {
      setOffline(true);
      throw new Error('The local engine is offline. The job is queued and will start when the PC is back.');
    }
    if (!response.ok) {
      const detail = body.detail || body.error || `Request failed (${response.status})`;
      throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    }
    setOffline(false);
    return body;
  }

  async function generateSingle() {
    setBusy(true);
    try {
      const started = await post('/api/generator/shorts', {
        title, lane, hook, premise, takeaway, style_preset: 'ricks_clips_stickman', provider_mode: tier,
      });
      setJob({ job_id: String(started.job_id), project_id: started.project_id ? String(started.project_id) : null, status: String(started.status || 'queued') });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the Short.');
    } finally {
      setBusy(false);
    }
  }

  async function generateBatch() {
    setBusy(true);
    try {
      const started = await post('/api/generator/batches', {
        concepts: pending,
        style_preset: 'ricks_clips_stickman',
        provider_mode: tier,
        concurrency: 1,
        limit: 3,
        made_for_kids: madeForKids,
      });
      setJob({ job_id: String(started.job_id), status: String(started.status || 'queued') });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the batch.');
    } finally {
      setBusy(false);
    }
  }

  async function regenerate(shot: number) {
    if (!job?.job_id) return;
    setBusy(true);
    try {
      await post(`/api/generator/jobs/${job.job_id}/shots/${shot}/regenerate`, {});
      setFrameTick((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not regenerate that keyframe.');
    } finally {
      setBusy(false);
    }
  }

  async function scheduleQueue() {
    setBusy(true);
    setScheduleNote('');
    try {
      const when = toRfc3339(publishAt);
      const notes: string[] = [];
      const ready = concepts.filter((concept) => concept.project_id || concept.status === 'done').slice(0, 3);
      if (job?.project_id) {
        const result = await post('/api/generator/youtube', {
          project_id: job.project_id,
          title,
          description: takeaway,
          tags: ['stickman', lane, 'shorts'],
          publish_at: when,
          made_for_kids: madeForKids,
        });
        notes.push(result.youtube_url ? String(result.youtube_url) : String(result.reason || result.needs_auth ? 'Saved. Connect YouTube to upload.' : 'Scheduled.'));
      } else if (job?.summary?.manifest_path) {
        for (const concept of pending) {
          const result = await post('/api/generator/youtube', {
            manifest_path: job.summary.manifest_path,
            concept_id: concept.id,
            title: concept.title,
            description: concept.takeaway,
            tags: concept.tags,
            publish_at: when,
            made_for_kids: madeForKids,
          });
          notes.push(result.youtube_url ? `${concept.id}: ${result.youtube_url}` : `${concept.id}: ${result.reason || 'saved'}`);
        }
      } else if (ready.length) {
        notes.push('Generate the batch first so each row has a project.');
      } else {
        notes.push('Generate a Short before scheduling.');
      }
      setScheduleNote(notes.join(' · '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule.');
    } finally {
      setBusy(false);
    }
  }

  function loadManifest() {
    try {
      setConcepts(parseManifest(manifestText));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that manifest.');
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">AI Creator</p>
        <h1 className="text-3xl font-semibold text-white">Make a stickman Short</h1>
        <p className="max-w-2xl text-sm text-zinc-400">
          The default tier is $0 Free / Local. Cloud tiers stay off until a Revana key is configured.
          Made for Kids stays off so comments and subscriber notifications remain on.
        </p>
      </header>

      {offline && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          Engine offline. The request was queued and will run when the local PC is back.
        </p>
      )}
      {error && <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">{error}</p>}

      <section className="grid gap-3 md:grid-cols-3">
        {TIERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTier(item.id)}
            className={`rounded-2xl border px-4 py-3 text-left ${tier === item.id ? 'border-orange-400/70 bg-orange-500/15' : 'border-white/10 bg-white/5'}`}
          >
            <span className="block text-sm font-semibold text-white">{item.label}</span>
            <span className="mt-1 block text-xs text-zinc-400">{item.detail}</span>
          </button>
        ))}
      </section>
      <p className="text-sm text-zinc-300">
        {tier === 'free'
          ? 'Cost preview: $0.00'
          : quote?.available
            ? `Cost preview: $${(quote.cost_usd ?? 0).toFixed(2)} before the 4-shot render.`
            : quote?.reason || 'Cloud quote is unavailable until REVANA_API_KEY is set.'}
      </p>

      <div className="flex gap-2">
        <button type="button" onClick={() => setMode('single')} className={`rounded-full px-4 py-2 text-sm ${mode === 'single' ? 'bg-white text-black' : 'bg-white/10 text-white'}`}>Single Short</button>
        <button type="button" onClick={() => setMode('batch')} className={`rounded-full px-4 py-2 text-sm ${mode === 'batch' ? 'bg-white text-black' : 'bg-white/10 text-white'}`}>30-Video Batch</button>
      </div>

      {mode === 'single' ? (
        <section className="grid gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
          <label className="text-sm text-zinc-300">Title<input className="mt-1 w-full rounded-lg bg-black/40 px-3 py-2 text-white" value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="text-sm text-zinc-300">Lane
            <select className="mt-1 w-full rounded-lg bg-black/40 px-3 py-2 text-white" value={lane} onChange={(event) => setLane(event.target.value as Lane)}>
              <option value="comedy">Comedy</option>
              <option value="lessons">Lessons</option>
              <option value="games">Games</option>
            </select>
          </label>
          <label className="text-sm text-zinc-300">Hook<textarea className="mt-1 w-full rounded-lg bg-black/40 px-3 py-2 text-white" value={hook} onChange={(event) => setHook(event.target.value)} /></label>
          <label className="text-sm text-zinc-300">Premise<textarea className="mt-1 w-full rounded-lg bg-black/40 px-3 py-2 text-white" value={premise} onChange={(event) => setPremise(event.target.value)} /></label>
          <label className="text-sm text-zinc-300">Takeaway<textarea className="mt-1 w-full rounded-lg bg-black/40 px-3 py-2 text-white" value={takeaway} onChange={(event) => setTakeaway(event.target.value)} /></label>
          <button type="button" disabled={busy} onClick={() => void generateSingle()} className="rounded-full bg-orange-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">Generate Short</button>
        </section>
      ) : (
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setConcepts(sampleConcepts(30))} className="rounded-full bg-white/10 px-3 py-1.5 text-sm text-white">Load 30 concepts</button>
            <button type="button" disabled={busy} onClick={() => void generateBatch()} className="rounded-full bg-orange-500 px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-50">Generate batch 1 ({pending.length})</button>
          </div>
          <textarea className="h-24 w-full rounded-lg bg-black/40 px-3 py-2 text-xs text-white" placeholder="Paste manifest.json" value={manifestText} onChange={(event) => setManifestText(event.target.value)} />
          <button type="button" onClick={loadManifest} className="rounded-full bg-white/10 px-3 py-1.5 text-sm text-white">Load manifest</button>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs text-zinc-300">
              <thead>
                <tr className="text-zinc-500">
                  <th className="py-2">ID</th><th>Lane</th><th>Title</th><th>Status</th><th>YouTube</th>
                </tr>
              </thead>
              <tbody>
                {concepts.map((concept) => (
                  <tr key={concept.id} className="border-t border-white/10">
                    <td className="py-2">{concept.id}</td>
                    <td>{concept.lane}</td>
                    <td>{concept.title}</td>
                    <td>{concept.status}</td>
                    <td>{concept.youtube_url || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {job && (
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
          <p className="text-sm text-zinc-300">Job {job.job_id} · {job.status || 'queued'} · {job.stage || 'queued'} · shot {job.shot_index ?? 0} · QA retries {job.qa_retries ?? 0}</p>
          {job.error && <p className="text-sm text-red-200">{job.error}</p>}
          {job.mp4_path && <p className="break-all text-xs text-zinc-400">{job.mp4_path}</p>}
          <div className="grid gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((shot) => (
              <figure key={shot} className="space-y-2">
                {/* Keyframes are private generator files, served by the engine. */}
                <img alt={`Keyframe ${shot + 1}`} className="aspect-[9/16] w-full rounded-lg bg-black object-cover" src={`/api/generator/jobs/${job.job_id}/frames/${shot}?v=${frameTick}`} />
                <button type="button" disabled={busy} onClick={() => void regenerate(shot)} className="w-full rounded-full bg-white/10 px-2 py-1 text-xs text-white">Regenerate</button>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="text-lg font-semibold text-white">YouTube schedule queue</h2>
        <label className="block text-sm text-zinc-300">Publish at
          <input type="datetime-local" className="mt-1 w-full rounded-lg bg-black/40 px-3 py-2 text-white" value={publishAt} onChange={(event) => setPublishAt(event.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={madeForKids} onChange={(event) => setMadeForKids(event.target.checked)} />
          Made for Kids
        </label>
        <p className="text-xs text-zinc-500">Off by default. Leave it off for a general audience so comments and subscriber notifications stay on. The free quota is 6 uploads per day, resetting at midnight Pacific.</p>
        <button type="button" disabled={busy} onClick={() => void scheduleQueue()} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">Schedule queue</button>
        {scheduleNote && <p className="text-sm text-zinc-300">{scheduleNote}</p>}
      </section>
    </div>
  );
}
