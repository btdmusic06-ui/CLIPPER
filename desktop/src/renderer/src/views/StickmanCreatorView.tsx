import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clapperboard, Download, Film, Loader2, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { downloadBlob, downloadUrlAsBlob } from '../lib/api';
import {
  countNarrationWords, EMPTY_SHOTS, fullCreatorAvailable, getStickmanStatus, listStickmanJobs, MAX_NARRATION_CHARS, MAX_NARRATION_WORDS, readStickman,
  startStickman, stickmanFramePath, stickmanMediaPath, STICKMAN_EMOTIONS, STICKMAN_LANES, validStoryboard,
  type StickmanJob, type StickmanLane, type StickmanShot, type StickmanStatus,
} from '../lib/stickmanCreator';

const LANE_INFO = {
  comedy: { label: 'Comedy', setting: 'Sunny park' },
  lessons: { label: 'Lessons', setting: 'Cozy kitchen' },
  games: { label: 'Games', setting: 'Game-show stage' },
};
const BEAT_LABELS = ['Hook', 'Setup', 'Escalation', 'Payoff'];
const EXAMPLE = [
  'I came here to relax and enjoy the sunshine.',
  'I took one deep breath. What could possibly go wrong?',
  'My one quiet moment turned into complete chaos.',
  'Next time I am relaxing at home.',
];
const field = 'w-full rounded-xl border border-white/15 bg-layer-2 px-3 py-2 text-sm text-white outline-none focus:border-sky-400/70 disabled:opacity-60';
const action = 'inline-flex items-center gap-2 rounded-xl border border-white/15 bg-layer-2 px-3 py-2 text-xs font-semibold text-white hover:bg-layer-3 disabled:opacity-40';
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 py-3 text-sm font-bold text-black hover:bg-sky-300 disabled:opacity-40';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'The local Stickman engine did not answer.';
}

export function StickmanCreatorView({ offline }: { offline: boolean }) {
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [lane, setLane] = useState<StickmanLane>('comedy');
  const [characters, setCharacters] = useState<1 | 2>(1);
  const [voice, setVoice] = useState('');
  const [captions, setCaptions] = useState(true);
  const [acknowledged, setAcknowledged] = useState(false);
  const [shots, setShots] = useState<StickmanShot[]>(() => EMPTY_SHOTS.map(s => ({ ...s })));
  const [status, setStatus] = useState<StickmanStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [statusError, setStatusError] = useState('');
  const [job, setJob] = useState<StickmanJob | null>(null);
  const [history, setHistory] = useState<StickmanJob[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [pollError, setPollError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [finishedTitle, setFinishedTitle] = useState('');
  const mounted = useRef(true);
  const submitInFlight = useRef(false);
  const submission = useRef<AbortController | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; submission.current?.abort(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setStatus(null); setStatusError('');
    if (offline) { setChecking(false); return; }
    setChecking(true);
    void getStickmanStatus(controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setStatus(result);
        setVoice(current => result.voices?.some(v => v.id === current) ? current : (result.voices?.[0]?.id || ''));
      }
    }).catch(error => {
      if (!controller.signal.aborted) setStatusError(errorMessage(error));
    }).finally(() => {
      if (!controller.signal.aborted) setChecking(false);
    });
    return () => controller.abort();
  }, [offline, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setHistoryLoaded(false); setHistoryError('');
    if (offline) return;
    void listStickmanJobs(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setHistory(result);
      const newest = result.find(item => item.status === 'running') || result[0];
      setJob(current => newest?.status === 'running' ? newest : current && result.some(item => item.id === current.id) ? result.find(item => item.id === current.id)! : newest || null);
      setHistoryLoaded(true);
    }).catch(error => {
      if (!controller.signal.aborted) setHistoryError(errorMessage(error));
    });
    return () => controller.abort();
  }, [offline, refresh]);

  const jobId = job?.id;
  const running = job?.status === 'running';
  useEffect(() => {
    if (!jobId || !running || offline) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const current = await readStickman(jobId, controller.signal);
        if (controller.signal.aborted) return;
        setJob(current); setHistory(items => items.map(item => item.id === current.id ? current : item)); setPollError('');
        if (current.status === 'running') timer = setTimeout(poll, 1800);
      } catch {
        if (controller.signal.aborted) return;
        setPollError('Could not refresh job status. Reconnecting to the same job; do not generate again.');
        timer = setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [jobId, running, offline]);

  const capable = !offline && fullCreatorAvailable(status);
  const locked = busy || running;
  const historyReady = historyLoaded && !historyError;
  const valid = validStoryboard(title, shots) && Boolean(status?.voices?.some(v => v.id === voice));
  function updateShot(i: number, patch: Partial<StickmanShot>) {
    setShots(current => current.map((shot, index) => i === index ? { ...shot, ...patch } : shot));
  }
  async function generate() {
    if (submitInFlight.current || locked || !capable || !historyReady || !valid || !acknowledged) return;
    submitInFlight.current = true;
    const controller = new AbortController();
    submission.current = controller;
    setBusy(true); setNotice(''); setPollError(''); setJob(null); setFinishedTitle(title.trim());
    try {
      const current = await startStickman(title, lane, shots, characters, voice, captions, controller.signal);
      if (mounted.current && !controller.signal.aborted) { setJob(current); setHistory(items => [current, ...items.filter(item => item.id !== current.id)].slice(0, 12)); }
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) { setNotice('Could not confirm a job: ' + errorMessage(error)); setHistoryLoaded(false); setRefresh(v => v + 1); }
    } finally {
      submitInFlight.current = false;
      if (mounted.current && !controller.signal.aborted) setBusy(false);
    }
  }
  const finished = job?.status === 'ready' && Boolean(job.media_url);
  async function saveVideo() {
    if (!jobId || !finished || downloading || offline) return;
    setDownloading(true); setNotice('');
    try {
      const blob = await downloadUrlAsBlob(stickmanMediaPath(jobId));
      if (blob.type !== 'video/mp4' || !blob.size) throw Error('The engine did not return a finished MP4.');
      const safeName = (job?.title || finishedTitle).replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 70) || 'stickman-short';
      if (mounted.current) downloadBlob(blob, safeName + '.mp4');
    } catch (error) {
      if (mounted.current) setNotice(errorMessage(error));
    } finally {
      if (mounted.current) setDownloading(false);
    }
  }

  return (
    <section className="mx-auto max-w-[1320px] space-y-5 px-4 py-6 sm:px-6" aria-label="Stickman Creator">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-white/10 bg-layer-1 p-6">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sky-400/10 text-sky-300"><Clapperboard size={25} /></div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-sky-300">Native Studio • AI Creator</p>
            <h1 className="mt-1 text-2xl font-bold text-white">Stickman Creator</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-300">Create an original four-shot animated Short with your own narration. Choose the storyboard, expressions and cast. This engine uses animated presets; it does not draw arbitrary scenes from your story description.</p>
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-layer-2 p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-white"><ShieldCheck size={17} className="text-emerald-300" /> Free / Local • $0</p>
          <p className="mt-1 text-xs text-zinc-400">1080 × 1920 • ~20s • No added music</p>
        </div>
      </header>

      <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-layer-1 p-4">
        <div className="flex items-start gap-2 text-sm">
          {capable ? <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-400" size={18} /> : checking ? <Loader2 className="mt-0.5 shrink-0 animate-spin text-sky-300" size={18} /> : <AlertCircle className="mt-0.5 shrink-0 text-amber-300" size={18} />}
          <div><p className="font-semibold text-white">{capable ? 'Local storyboard renderer ready' : checking ? 'Checking local renderer…' : 'Full Short generation unavailable'}</p>
            <p className="mt-1 text-xs text-zinc-400">{capable ? 'Local movement, narration and optional captions. Voice fitted to each scene.' : offline ? 'The CLIPEX engine is offline. No job has been queued.' : statusError || status?.story_reason || status?.reason || 'The full narrated renderer is not ready yet. Your draft can still be edited.'}</p>
          </div>
        </div>
        <button className={action} type="button" disabled={checking || offline} onClick={() => setRefresh(v => v + 1)}><RefreshCw size={14} /> Check engine</button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(290px,0.65fr)]">
        <div className="space-y-5">
          <section className="space-y-4 rounded-3xl border border-white/10 bg-layer-1 p-5">
            <h2 className="text-lg font-semibold text-white">1. Story and setting</h2>
            <label className="block text-sm font-medium text-zinc-200">Title<input className={field + ' mt-2'} value={title} onChange={e => setTitle(e.target.value)} maxLength={80} disabled={locked} placeholder="Give your Short a title" /></label>
            <label className="block text-sm font-medium text-zinc-200">Story idea (notes)<textarea className={field + ' mt-2'} value={idea} onChange={e => setIdea(e.target.value)} maxLength={1200} disabled={locked} rows={3} placeholder="What happens in your story? Turn the idea into four short narration lines below." /></label>
            <p className="text-xs text-zinc-400">Your story idea is a draft note only. The narration and preset controls below determine the rendered Short.</p>
            <fieldset disabled={locked}>
              <legend className="mb-2 text-sm font-medium text-zinc-200">Setting / genre</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {STICKMAN_LANES.map(value => <button key={value} type="button" aria-pressed={lane === value} onClick={() => setLane(value)} className={'rounded-xl border p-3 text-left disabled:opacity-60 ' + (lane === value ? 'border-sky-400/60 bg-sky-400/10' : 'border-white/10 bg-layer-2')}>
                  <span className="block text-sm font-semibold text-white">{LANE_INFO[value].label}</span>
                  <span className="mt-1 block text-xs text-zinc-400">{LANE_INFO[value].setting}</span>
                </button>)}
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-zinc-200">Cast <select className={field + ' mt-2'} value={characters} disabled={locked} onChange={e => setCharacters(Number(e.target.value) as 1 | 2)}><option value={1}>1 character</option><option value={2}>2 characters</option></select></label>
              <label className="text-sm text-zinc-200">Narration voice <select className={field + ' mt-2'} value={voice} onChange={e => setVoice(e.target.value)} disabled={locked || !status?.voices?.length}><option value="" disabled>No local voice selected</option>{status?.voices?.map(v => <option key={v.id} value={v.id}>{v.label}{v.locale ? ' / ' + v.locale : ''}</option>)}</select></label>
            </div>
            <label className="flex items-center gap-2 text-sm text-zinc-200"><input type="checkbox" checked={captions} disabled={locked} onChange={e => setCaptions(e.target.checked)} /> Burn narration captions into the Short</label>
          </section>
          <section className="space-y-4 rounded-3xl border border-white/10 bg-layer-1 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-lg font-semibold text-white">2. Your four-shot storyboard</h2>
                <p className="mt-1 text-xs leading-5 text-zinc-400">About five seconds per scene. Keep narration brief; the local renderer checks that the actual speech fits.</p>
              </div>
              <button type="button" className={action} disabled={locked || Boolean(title || idea || shots.some(s => s.narration))} onClick={() => { setTitle('The quiet afternoon'); setIdea('A relaxing afternoon turns into chaos.'); setShots(EMPTY_SHOTS.map((s, i) => ({ ...s, narration: EXAMPLE[i]! }))); }}><Sparkles size={14} /> Fill example</button>
            </div>
            {shots.map((shot, i) =>
              <fieldset key={shot.beat} disabled={locked} className="space-y-3 rounded-2xl border border-white/10 bg-layer-2 p-4">
                <legend className="rounded-md bg-layer-1 px-2 text-sm font-semibold text-white">{i + 1}. {BEAT_LABELS[i]}</legend>
                <div>
                  <label className="text-xs text-zinc-300">Expression<select className={field + ' mt-1'} value={shot.emotion} onChange={e => updateShot(i, { emotion: e.target.value as StickmanShot['emotion'] })}>{STICKMAN_EMOTIONS.map(emotion => <option key={emotion} value={emotion}>{emotion[0]!.toUpperCase() + emotion.slice(1)}</option>)}</select></label>
                </div>
                <label className="block text-xs text-zinc-300">Narration<textarea className={field + ' mt-1'} value={shot.narration} maxLength={MAX_NARRATION_CHARS} onChange={e => updateShot(i, { narration: e.target.value })} rows={2} placeholder="Exactly what the narrator says" /></label>
                <p className={'text-right text-xs ' + (countNarrationWords(shot.narration) > MAX_NARRATION_WORDS ? 'text-rose-300' : 'text-zinc-400')}>{countNarrationWords(shot.narration)} / {MAX_NARRATION_WORDS} words</p>
              </fieldset>
            )}
          </section>
          <div className="sticky bottom-4 rounded-2xl border border-white/10 bg-layer-1 p-4 shadow-lg">
<label className="mb-3 flex items-start gap-2 text-xs leading-5 text-zinc-300"><input className="mt-1" type="checkbox" checked={acknowledged} disabled={locked} onChange={e => setAcknowledged(e.target.checked)} /> I understand the visuals use the selected animation presets, not free-text scene generation.</label>
            <button type="button" className={primary + ' w-full'} disabled={!capable || !historyReady || !valid || !acknowledged || locked || downloading} onClick={() => void generate()}>{locked ? <Loader2 className="animate-spin" size={18} /> : <Film size={18} />}{locked ? 'Rendering...' : 'Generate Short'}</button>
            <p className="mt-2 text-center text-xs text-zinc-400">{!capable ? 'Waiting for the local narrated engine' : !historyReady ? 'Waiting for private job history' : !valid ? 'Add a title and all four short narration lines' : !acknowledged ? 'Confirm the preset-based visual mode above' : 'Single original Short • No online services or publishing'}</p>
          </div>
        </div>

        <aside className="space-y-4 rounded-3xl border border-white/10 bg-layer-1 p-5 self-start lg:sticky lg:top-4">
          <h2 className="text-lg font-semibold text-white">3. Preview and export</h2>
          {historyError && <p role="alert" className="text-xs text-amber-300">Could not check previous jobs. Use Check engine before starting again.</p>}
          {history.length > 0 && <label className="block text-xs text-zinc-300">Your recent Shorts
            <select className={field + ' mt-1'} value={job?.id || ''} disabled={locked || offline || downloading} onChange={e => setJob(history.find(item => item.id === e.target.value) || null)}>
              <option value="" disabled>Choose a Short</option>
              {history.map(item => <option key={item.id} value={item.id}>{item.title || 'Stickman Short'} ({item.status})</option>)}
            </select>
          </label>}
          {finished && jobId && !offline ? <video className="mx-auto aspect-[9/16] max-h-[440px] w-auto rounded-2xl bg-black" controls preload="metadata" src={stickmanMediaPath(jobId)} aria-label="Finished Stickman Short" /> :
            <div className="mx-auto flex aspect-[9/16] max-h-[440px] w-full max-w-[247px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-layer-2 p-6 text-center">
              <Film size={32} className="text-zinc-400" />
              <p className="mt-3 text-sm font-semibold text-zinc-200">{running ? 'Creating your Short' : 'No finished Short yet'}</p>
              <p className="mt-2 text-xs text-zinc-400">{running ? 'Preview appears after verified export.' : 'Generate to unlock the actual video.'}</p>
            </div>}
          {job && <div role="status" className="space-y-2 rounded-xl border border-white/10 bg-layer-2 p-3 text-sm">
            <p className="font-semibold text-white">{job.status === 'ready' ? (finished ? 'MP4 ready' : 'Output not confirmed') : job.status === 'failed' ? 'Render failed' : 'Render in progress'}</p>
            {job.stage && <p className="text-xs text-zinc-400">{job.stage.replace(/_/g, ' ')}</p>}
            {typeof job.shot_index === 'number' && <p className="text-xs text-zinc-400">Scene {job.shot_index} / 4</p>}
            {typeof job.progress === 'number' && <progress className="w-full" aria-label="Render progress" value={job.progress} max={100} />}
            {job.error && <p className="text-xs text-rose-300">{job.error}</p>}
            {pollError && <p className="text-xs text-amber-300">{pollError}</p>}
            {offline && running && <p className="text-xs text-amber-300">Engine disconnected. Job state cannot be confirmed.</p>}
          </div>}
          {jobId && !offline && Boolean(job?.keyframes?.length) && <div className="grid grid-cols-2 gap-2" aria-label="Quality review frames">
            {job?.keyframes?.map(frame => <figure key={frame.index} className="rounded-xl border border-white/10 bg-layer-2 p-2 text-xs">
              {frame.qa_ok === true ? <img src={stickmanFramePath(jobId, frame.index)} alt={'Scene ' + frame.index + ' checked keyframe'} className="aspect-[9/16] w-full rounded-lg object-cover" loading="lazy" /> : <p className="grid aspect-[9/16] place-items-center text-center text-amber-300">QA hold</p>}
              <figcaption className="mt-2 text-zinc-300">Scene {frame.index} • {frame.qa_ok === true ? 'QA passed' : 'Unavailable'}</figcaption>
            </figure>)}
          </div>}
          <button type="button" className={action + ' w-full justify-center'} onClick={() => void saveVideo()} disabled={!finished || downloading || offline}><Download size={16}/>{downloading ? 'Preparing download…' : 'Download MP4'}</button>
          <p className="text-xs leading-5 text-zinc-400">Your results are private to the signed-in desktop session. No upload or scheduling is performed.</p>
          {notice && <p role="alert" className="text-sm text-amber-300">{notice}</p>}
        </aside>
      </div>
    </section>
  );
}
