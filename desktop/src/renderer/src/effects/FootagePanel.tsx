import { useEffect, useRef, useState } from 'react';
import { Film, Loader2, X } from 'lucide-react';
import { downloadClipAtResolution, getClips } from '../lib/api';
import { shortId } from '../lib/format';
import type { ProjectSummary } from '../lib/types';
import type { Footage } from './EffectStage';
import { effectsBridge, makeEffectFile, plainError } from './exporter';
import type { Aspect, Effect, OutputSpec, Params } from './types';

type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;

export async function openFootage(file: File): Promise<Footage> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () =>
        video.videoWidth ? resolve({ file, url, width: video.videoWidth, height: video.videoHeight, duration: video.duration }) : reject(new Error('That file has no picture. Choose a video.'));
      video.onerror = () => reject(new Error('CLIPEX cannot play that file. Choose an MP4 or WebM video.'));
      video.src = url;
    });
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export function nearestAspect({ width, height }: { width: number; height: number }): Aspect {
  const ratio = Math.log(width / height);
  const shapes: Array<[Aspect, number]> = [['9:16', 9 / 16], ['4:5', 4 / 5], ['1:1', 1], ['16:9', 16 / 9]];
  return shapes.reduce((best, next) => (Math.abs(Math.log(next[1]) - ratio) < Math.abs(Math.log(best[1]) - ratio) ? next : best))[0];
}

interface Props {
  effect: Effect;
  params: Params;
  output: OutputSpec;
  footage: Footage | null;
  start: number;
  projects: ProjectSummary[];
  onFootage: (footage: Footage | null) => void;
  onStart: (seconds: number) => void;
  onBusy: (busy: boolean) => void;
  onNotify: Notify;
}

export function FootagePanel({ effect, params, output, footage, start, projects, onFootage, onStart, onBusy, onNotify }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const opening = useRef(0);
  const [clips, setClips] = useState<Array<{ value: string; label: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [making, setMaking] = useState('');
  const [finished, setFinished] = useState('');
  const bridge = effectsBridge();
  const timed = effect.kind === 'transitions' || effect.kind === 'titles' || effect.kind === 'sounds';

  const ready = projects.filter((project) => (project.meta?.clip_count ?? 0) > 0);
  const ids = ready.map((project) => project.id).join();
  useEffect(() => {
    setClips(
      ready.slice(0, 40).flatMap((project) =>
        Array.from({ length: project.meta!.clip_count! }, (_, i) => ({ value: `${project.id}|${i + 1}`, label: `${project.title || shortId(project.id)}, clip ${i + 1}` })),
      ),
    );
    // The list only depends on which projects there are.
  }, [ids]);
  useEffect(() => setFinished(''), [effect, params, footage, start]);
  useEffect(
    () => () => {
      opening.current += 1;
      abort.current?.abort();
      void bridge?.cancelApply();
    },
    [bridge],
  );

  const open = async (get: () => Promise<File>): Promise<void> => {
    const turn = (opening.current += 1);
    setLoading(true);
    try {
      const next = await openFootage(await get());
      if (turn === opening.current) onFootage(next);
      else URL.revokeObjectURL(next.url);
    } catch (error) {
      if (turn === opening.current) onNotify(plainError(error), 'error');
    } finally {
      if (turn === opening.current) setLoading(false);
    }
  };

  const choose = (value: string): void => {
    const [id = '', index = '1'] = value.split('|');
    void open(async () => {
      const [clip] = (await getClips(id)).slice(Number(index) - 1);
      const blob = await downloadClipAtResolution(id, Number(index));
      return new File([blob], `${clip?.title?.slice(0, 50) || `Clip ${index}`}.mp4`, { type: 'video/mp4' });
    });
  };

  const apply = async (): Promise<void> => {
    if (!bridge || !footage) return;
    const control = new AbortController();
    abort.current = control;
    onBusy(true);
    setMaking('Preparing the effect');
    try {
      const file = await makeEffectFile({ effect, params, output, signal: control.signal, onProgress: (done, total) => setMaking(`Preparing the effect, ${Math.round((done / total) * 100)}%`) });
      if (control.signal.aborted) return;
      setMaking('Making your video');
      const video = await bridge.apply({ effect: file, kind: effect.kind, width: footage.width, height: footage.height, start: timed ? start : 0 }, footage.file);
      if (control.signal.aborted) return;
      setFinished(video);
      onNotify('Your video is ready.', 'success');
    } catch (error) {
      if (!control.signal.aborted) onNotify(plainError(error), 'error');
    } finally {
      setMaking('');
      onBusy(false);
    }
  };

  const quiet = 'rounded-lg border border-white/10 bg-layer-2 px-3 py-2 text-xs font-medium text-white outline-none hover:bg-layer-3 focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-50';
  return (
    <section className="space-y-3" aria-label="Your footage">
      <input
        ref={input}
        type="file"
        accept="video/*,.mp4,.mov,.m4v,.webm,.mkv"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(() => Promise.resolve(file));
        }}
      />
      {footage ? (
        <>
          <div className="flex items-center gap-2 rounded-lg bg-layer-2 py-1.5 pl-3 pr-1.5">
            <Film className="h-4 w-4 shrink-0 text-zinc-400" />
            <span className="min-w-0 flex-1 truncate text-xs text-white">{footage.file.name}</span>
            <button type="button" aria-label="Remove this clip" title="Remove" disabled={Boolean(making)} onClick={() => onFootage(null)} className="grid h-7 w-7 place-items-center rounded-md text-zinc-400 outline-none hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-orange-400">
              <X className="h-4 w-4" />
            </button>
          </div>
          {timed ? (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label htmlFor="effect-start" className="text-zinc-400">Starts at</label>
                <span className="tabular-nums text-white">{start.toFixed(1)}s</span>
              </div>
              <input id="effect-start" type="range" min={0} max={Math.max(0.1, Math.floor(footage.duration * 10) / 10)} step={0.1} value={start} onChange={(event) => onStart(Number(event.target.value))} className="w-full" />
            </div>
          ) : null}
          {bridge ? (
            making ? (
              <button type="button" className={`${quiet} flex w-full items-center justify-center gap-2`} onClick={() => { abort.current?.abort(); void bridge.cancelApply(); }}>
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> <span role="status">{making}</span> <span className="text-zinc-400">Stop</span>
              </button>
            ) : finished ? (
              <button type="button" className={`${quiet} w-full`} onClick={() => void bridge.reveal(finished)}>{typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? 'Show finished video in Finder' : 'Show the finished video'}</button>
            ) : (
              <button type="button" className={`${quiet} w-full`} onClick={() => void apply()}>Make a video with this effect</button>
            )
          ) : null}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={quiet} disabled={loading} onClick={() => input.current?.click()}>{loading ? 'Opening…' : 'Choose a video'}</button>
          {clips.length ? (
            <select aria-label="Choose a CLIPEX clip" value="" disabled={loading} onChange={(event) => event.target.value && choose(event.target.value)} className={`${quiet} min-w-0 flex-1`}>
              <option value="">Choose a CLIPEX clip</option>
              {clips.map((clip) => <option key={clip.value} value={clip.value}>{clip.label}</option>)}
            </select>
          ) : null}
        </div>
      )}
    </section>
  );
}
