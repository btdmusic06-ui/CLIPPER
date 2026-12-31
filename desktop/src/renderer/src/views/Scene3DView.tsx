import { useEffect, useRef, useState } from 'react';
import { Check, FolderOpen, Pause, Play, RotateCcw, X } from 'lucide-react';
import { effectsBridge, plainError } from '../effects/exporter';
import { outputSize, type Aspect, type OutputSpec } from '../effects/types';
import { renderScene } from '../scene3d/exporter';
import { JetCanyon } from '../scene3d/jetCanyon';
import { CAMERAS, DEFAULT_SCENE, DURATION, PAINTS, PLACES, sceneKey, TECHNIQUES, type SceneSettings } from '../scene3d/settings';

type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;

const ASPECTS: Aspect[] = ['9:16', '16:9', '1:1', '4:5'];
const FIELD = 'rounded-lg border border-white/10 bg-layer-2 px-2.5 py-2 text-xs text-white outline-none focus:border-orange-400';
const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-orange-400';
/** Longest side of the live preview, in pixels. */
const PREVIEW = 960;

/** Videos made since the app opened, by exact settings. */
const made = new Map<string, string>();

function Stage({ settings, output, held }: { settings: SceneSettings; output: OutputSpec; held: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const scene = useRef<JetCanyon | null>(null);
  const live = useRef({ settings, held });
  live.current = { settings, held };
  const [round, setRound] = useState(0);
  const [problem, setProblem] = useState('');
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const { width, height } = outputSize(output);
  const scale = PREVIEW / Math.max(width, height);
  const quality = useRef(1);
  const drawn = useRef(settings);
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];

  useEffect(() => {
    let made3d: JetCanyon;
    try {
      made3d = new JetCanyon(live.current.settings);
    } catch (error) {
      setProblem(plainError(error));
      return undefined;
    }
    setProblem('');
    let open = true;
    const { canvas } = made3d;
    canvas.className = 'block h-full w-full';
    const lost = (): void => {
      if (open) window.setTimeout(() => open && setRound((value) => value + 1), 500);
    };
    canvas.addEventListener('webglcontextlost', lost);
    frame.current?.append(canvas);
    scene.current = made3d;
    return () => {
      open = false;
      scene.current = null;
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.remove();
      made3d.dispose();
    };
  }, [round]);

  useEffect(() => {
    scene.current?.update(settings);
  }, [settings]);

  // While paused, a change still has to show, so this also runs once for every new setting.
  useEffect(() => {
    let id = 0;
    let last = performance.now();
    let spent = 0;
    let count = 0;
    const show = (step: number): void => {
      const current = scene.current;
      if (!current) return;
      current.resize(Math.max(2, Math.round(w * quality.current)), Math.max(2, Math.round(h * quality.current)));
      if (step) current.advance(step);
      if (current.time >= live.current.settings.duration) current.reset();
      current.draw();
    };
    if (!playing || held) {
      if (held) return undefined;
      // Techniques fade in and out, so a changed setting needs a second of flight to show fully.
      if (drawn.current !== live.current.settings) for (let i = 0; i < 30; i += 1) scene.current?.advance(1 / 30);
      drawn.current = live.current.settings;
      show(0);
      return undefined;
    }
    const tick = (now: number): void => {
      drawn.current = live.current.settings;
      const gap = (now - last) / 1000;
      last = now;
      show(Math.min(0.05, Math.max(0.001, gap)));
      // Slower graphics cards get a smaller picture instead of a stuttering one.
      if (gap < 0.3) {
        spent += gap;
        count += 1;
      }
      if (count >= 45) {
        if (spent / count > 0.028 && quality.current > 0.45) quality.current *= 0.8;
        spent = count = 0;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, held, w, h, round, playing ? null : settings]);

  return (
    <div className="relative grid min-h-[260px] flex-1 place-items-center overflow-hidden rounded-2xl bg-black lg:min-h-0" data-true-color>
      <div ref={frame} role="img" aria-label="Preview of a jet flying through a canyon" style={{ aspectRatio: `${w} / ${h}` }} className={`max-h-[62vh] max-w-full lg:max-h-full ${w >= h ? 'w-full' : 'h-[62vh] lg:h-full'}`} />
      {problem ? <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">{problem}</p> : null}
      {problem ? null : (
        <div className="absolute bottom-3 left-3 flex gap-1.5">
          <button type="button" aria-label={playing ? 'Pause preview' : 'Play preview'} onClick={() => setPlaying((value) => !value)} className={`grid h-9 w-9 place-items-center rounded-lg bg-black/60 text-white hover:bg-black/80 ${FOCUS}`}>
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button type="button" aria-label="Play from the start" title="Play from the start" onClick={() => { scene.current?.reset(); setPlaying(true); }} className={`grid h-9 w-9 place-items-center rounded-lg bg-black/60 text-white hover:bg-black/80 ${FOCUS}`}>
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export function Scene3DView({ onNotify }: { onNotify: Notify }) {
  const [settings, setSettings] = useState<SceneSettings>(DEFAULT_SCENE);
  const [output, setOutput] = useState<OutputSpec>({ aspect: '16:9', quality: '1080p', fps: 30 });
  const [progress, setProgress] = useState<number | null>(null);
  const [, refresh] = useState(0);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const bridge = effectsBridge();
  const path = made.get(sceneKey(settings, output)) ?? '';
  const rendering = progress !== null;
  const set = (change: Partial<SceneSettings>): void => setSettings((current) => ({ ...current, ...change }));

  const render = async (): Promise<void> => {
    const control = new AbortController();
    abort.current = control;
    setProgress(0);
    try {
      const file = await renderScene({ settings, output, signal: control.signal, onProgress: (share) => !control.signal.aborted && setProgress(share) });
      made.set(sceneKey(settings, output), file);
      if (!control.signal.aborted) onNotify('Your 3D scene is ready.', 'success');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') onNotify(plainError(error), 'error');
    } finally {
      setProgress(null);
    }
  };
  const reveal = (): void => {
    bridge?.reveal(path).catch((error: unknown) => {
      // The file may have been deleted since it was made, so stop offering it.
      made.delete(sceneKey(settings, output));
      refresh((value) => value + 1);
      onNotify(plainError(error), 'error');
    });
  };

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-5 lg:h-[calc(100vh-6.75rem)] lg:min-h-[30rem] lg:flex-row">
      <Stage settings={settings} output={output} held={rendering} />
      <aside aria-label="Scene settings" className="w-full shrink-0 rounded-2xl bg-layer-1 ring-1 ring-inset ring-white/10 lg:w-[360px] lg:overflow-y-auto">
        <fieldset disabled={rendering} className="space-y-5 p-4 pb-5">
          <legend className="sr-only">Scene settings</legend>
          <div>
            <h2 className="text-base font-semibold text-white">Jet canyon</h2>
            <p className="mt-1 text-xs text-zinc-400">A detailed 3D jet, modeled and rendered on this PC.</p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-white">Camera</h3>
            <div role="group" aria-label="Camera" className="flex gap-1">
              {CAMERAS.map((camera) => (
                <button key={camera} type="button" aria-pressed={settings.camera === camera} onClick={() => set({ camera })} className={`flex-1 rounded-lg px-2 py-2 text-xs font-medium ${FOCUS} ${settings.camera === camera ? 'bg-layer-3 text-white ring-1 ring-orange-400' : 'bg-layer-2 text-zinc-300 hover:text-white'}`}>
                  {camera}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-medium text-white">Paint</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {PAINTS.map(({ name, ...paint }) => {
                const active = paint.body === settings.body && paint.accent === settings.accent && paint.trim === settings.trim;
                return (
                  <button key={name} type="button" aria-pressed={active} onClick={() => set(paint)} className={`flex items-center gap-2 rounded-lg bg-layer-2 px-2.5 py-2 text-left text-xs text-zinc-200 hover:text-white ${FOCUS} ${active ? 'ring-1 ring-orange-400' : ''}`}>
                    <span aria-hidden data-true-color className="flex h-4 w-6 shrink-0 overflow-hidden rounded">
                      {[paint.body, paint.accent, paint.trim].map((color) => <span key={color} className="flex-1" style={{ background: color }} />)}
                    </span>
                    {name}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-4">
              {(['body', 'accent', 'trim'] as const).map((part) => (
                <label key={part} className="flex items-center gap-2 text-xs capitalize text-zinc-400">
                  <input type="color" data-true-color value={settings[part]} onChange={(event) => set({ [part]: event.target.value })} className="h-8 w-9 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0.5" />
                  {part}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-medium text-white">Video</h3>
            <div className="grid grid-cols-3 gap-2">
              <select aria-label="Shape" className={FIELD} value={output.aspect} onChange={(event) => setOutput({ ...output, aspect: event.target.value as Aspect })}>
                {ASPECTS.map((aspect) => <option key={aspect}>{aspect}</option>)}
              </select>
              <select aria-label="Quality" className={FIELD} value={output.quality} onChange={(event) => setOutput({ ...output, quality: event.target.value as OutputSpec['quality'] })}>
                <option>1080p</option>
                <option>4K</option>
              </select>
              <select aria-label="Frame rate" className={FIELD} value={output.fps} onChange={(event) => setOutput({ ...output, fps: Number(event.target.value) })}>
                {[24, 25, 30, 60].map((fps) => <option key={fps} value={fps}>{fps} fps</option>)}
              </select>
            </div>
            <label className="block text-xs text-zinc-400">
              <span className="flex justify-between">Length <span className="tabular-nums text-white">{settings.duration} s</span></span>
              <input type="range" min={DURATION.min} max={DURATION.max} step={1} value={settings.duration} onChange={(event) => set({ duration: Number(event.target.value) })} className="mt-1.5 w-full" />
            </label>
            <label className="block text-xs text-zinc-400">
              <span className="flex justify-between">Part of the canyon <span className="tabular-nums text-white">{settings.place} of {PLACES}</span></span>
              <input type="range" min={1} max={PLACES} step={1} value={settings.place} onChange={(event) => set({ place: Number(event.target.value) })} className="mt-1.5 w-full" />
            </label>
          </div>

          <div className="space-y-1">
            <h3 className="pb-1 text-sm font-medium text-white">Rendering</h3>
            {TECHNIQUES.map(({ id, name, about }) => (
              <label key={id} className="flex cursor-pointer gap-2.5 rounded-lg py-1.5">
                <input type="checkbox" checked={settings.techniques[id]} onChange={(event) => set({ techniques: { ...settings.techniques, [id]: event.target.checked } })} className="mt-0.5 h-4 w-4 shrink-0 accent-orange-400" />
                <span className="text-xs text-zinc-200">{name}<span className="mt-0.5 block text-zinc-400">{about}</span></span>
              </label>
            ))}
            <label className="mt-1 flex cursor-pointer gap-2.5 border-t border-white/10 pt-3">
              <input type="checkbox" checked={settings.buildUp} onChange={(event) => set({ buildUp: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-orange-400" />
              <span className="text-xs text-zinc-200">Build it up<span className="mt-0.5 block text-zinc-400">Start with plain boxes, then add each checked item one by one.</span></span>
            </label>
          </div>
        </fieldset>

        <div className="sticky bottom-0 space-y-2.5 border-t border-white/10 bg-layer-1 p-4">
          {!bridge ? (
            <p className="text-sm text-zinc-400">
              To save this scene as a video, use{' '}
              <a href="/download/windows" className={`rounded font-medium text-white underline underline-offset-2 ${FOCUS}`}>CLIPEX for Windows</a>.
            </p>
          ) : rendering ? (
            <>
              <div role="progressbar" aria-label="Rendering" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="h-2 overflow-hidden rounded-full bg-layer-3">
                <div className="h-full bg-orange-400" style={{ width: `${progress * 100}%` }} />
              </div>
              <button type="button" onClick={() => abort.current?.abort()} className={`flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/[0.05] ${FOCUS}`}>
                <X className="h-4 w-4" /> Stop at {Math.round(progress * 100)}%
              </button>
            </>
          ) : path ? (
            <>
              <p className="flex items-center gap-1.5 text-xs text-zinc-300"><Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" /> Saved in Videos, CLIPEX Effects, 3D Scenes.</p>
              <button type="button" onClick={reveal} className={`flex w-full items-center justify-center gap-2 rounded-xl bg-orange-400 px-4 py-2.5 text-sm font-semibold text-black hover:brightness-110 ${FOCUS}`}>
                <FolderOpen className="h-4 w-4" /> Show in folder
              </button>
            </>
          ) : (
            <button type="button" onClick={() => void render()} className={`w-full rounded-xl bg-orange-400 px-4 py-2.5 text-sm font-semibold text-black hover:brightness-110 ${FOCUS}`}>
              Render video
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
