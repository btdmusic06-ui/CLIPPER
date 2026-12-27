import { useEffect, useRef, useState } from 'react';
import { Check, FolderOpen, GripVertical, X } from 'lucide-react';
import { drawWave, soundFor } from './drawing';
import { effectsBridge, fileKey, isRendered, makeEffectFile, plainError } from './exporter';
import { EffectRenderer } from './render';
import type { Effect, OutputSpec, Params } from './types';

const CELLS = 7;
const CELL = 64;
const HEIGHT = 56;

/** Files made since the app opened, by exact settings. */
const made = new Map<string, string>();

type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;

/**
 * The effect as a timeline clip. It fills with its real frames while it renders; once full,
 * it is the file, ready to drag into an editor.
 */
export function ExportStrip({ effect, params, output, busy, onNotify }: { effect: Effect; params: Params; output: OutputSpec; busy: boolean; onNotify: Notify }) {
  const strip = useRef<HTMLCanvasElement>(null);
  const abort = useRef<AbortController | null>(null);
  const preparing = useRef<Promise<string> | null>(null);
  const key = fileKey(effect, params, output);
  const [progress, setProgress] = useState<number | null>(null);
  const [path, setPath] = useState(() => made.get(key) ?? '');
  const bridge = effectsBridge();
  const rendered = isRendered(effect);

  useEffect(() => {
    abort.current?.abort();
    preparing.current = null;
    setProgress(null);
    setPath(made.get(key) ?? '');
  }, [key]);
  useEffect(() => () => abort.current?.abort(), []);

  // Settings change many times a second while a slider moves, so the picture waits for a pause.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const target = strip.current;
      const c = target?.getContext('2d');
      if (!target || !c) return;
      if (effect.kind === 'sounds') {
        drawWave(target, soundFor(effect, params), '#ffffff');
        return;
      }
      let renderer: EffectRenderer | null = null;
      try {
        renderer = new EffectRenderer();
        if (effect.kind === 'looks') {
          // One wide picture, before on the left and after on the right.
          c.drawImage(renderer.preview({ effect, params, t: 0, frame: 0, frames: 2, split: 0.5 }, target.width, HEIGHT), 0, 0);
          return;
        }
        for (let i = 0; i < CELLS; i += 1) {
          const t = (i + 0.5) / CELLS;
          c.drawImage(renderer.preview({ effect, params, t, frame: Math.floor(t * 30), frames: 30 }, 100, HEIGHT), i * CELL, 0, CELL, HEIGHT);
        }
      } catch {
        c.clearRect(0, 0, target.width, target.height);
      } finally {
        renderer?.dispose();
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [effect, params]);

  if (!bridge) {
    // Only the website gets here, so the link goes to its own download address.
    return (
      <p className="rounded-xl bg-layer-2 px-4 py-3 text-sm text-zinc-400">
        To save this effect or drag it into an editor, use{' '}
        <a href="/download/windows" className="rounded font-medium text-white underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
          CLIPEX for Windows
        </a>
        .
      </p>
    );
  }

  const make = async (): Promise<string> => {
    const control = new AbortController();
    abort.current = control;
    if (rendered) setProgress(0);
    try {
      const file = await makeEffectFile({ effect, params, output, signal: control.signal, onProgress: (done, total) => !control.signal.aborted && setProgress(done / total) });
      made.set(key, file);
      if (!control.signal.aborted) setPath(file);
      return file;
    } finally {
      if (!control.signal.aborted) setProgress(null);
    }
  };
  const render = (): void => {
    make().catch((error: unknown) => {
      if ((error as Error).name !== 'AbortError') onNotify(plainError(error), 'error');
    });
  };

  // The file may have been deleted since it was made, so stop offering it.
  const failed = (error: unknown): void => {
    made.delete(key);
    setPath('');
    onNotify(plainError(error), 'error');
  };

  const drag = async (event: React.DragEvent): Promise<void> => {
    // The browser's own drag carries a picture; the real file goes through Windows instead.
    event.preventDefault();
    const icon = document.createElement('canvas');
    icon.width = 96;
    icon.height = 54;
    const c = icon.getContext('2d')!;
    c.fillStyle = '#262a31';
    c.fillRect(0, 0, 96, 54);
    if (strip.current) c.drawImage(strip.current, 2 * CELL, 0, 100, HEIGHT, 0, 0, 96, 54);
    try {
      const file = rendered ? path : await (preparing.current ?? make());
      await bridge.drag(file, icon.toDataURL('image/png'));
    } catch (error) {
      failed(error);
    }
  };

  const ready = Boolean(path) || !rendered;
  const rendering = progress !== null;
  return (
    <div className="space-y-2.5" data-effect-export-strip>
      <div
        draggable={ready}
        data-effect-export-preview
        onPointerDown={() => {
          // Looks and sounds are ready in a moment, so they are only written once they are picked up.
          if (!rendered) {
            preparing.current = make();
            preparing.current.catch(() => undefined);
          }
        }}
        onDragStart={(event) => void drag(event)}
        title={ready ? 'Drag into your editor' : undefined}
        className={`relative flex h-14 select-none overflow-hidden rounded-lg ring-1 ${ready ? 'cursor-grab ring-orange-400 active:cursor-grabbing' : 'ring-white/15'}`}
      >
        <div className="relative min-w-0 flex-1 bg-[#15171b]" data-true-color>
          <canvas ref={strip} width={CELLS * CELL} height={HEIGHT} className="h-full w-full" />
          {ready ? null : <div data-effect-export-progress className="absolute inset-y-0 right-0 bg-black/75" style={{ left: `${(progress ?? 0) * 100}%` }} />}
          {rendering ? (
            <span role="status" className="absolute inset-0 grid place-items-center text-sm font-medium tabular-nums text-white [text-shadow:0_1px_3px_#000]">
              {Math.round(progress * 100)}%
            </span>
          ) : null}
        </div>
        {ready ? (
          <div data-effect-export-grip className="grid w-7 place-items-center bg-orange-400 text-black">
            <GripVertical className="h-4 w-4" />
          </div>
        ) : null}
      </div>
      {ready ? (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-zinc-300">
            {path ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" /> : null}
            {effect.kind === 'transitions'
              ? 'Drag it above your cut, with its middle on the cut.'
              : effect.kind === 'looks'
                ? 'Drag it into a folder, then import it as a LUT.'
                : effect.kind === 'sounds'
                  ? 'Drag it onto an audio track.'
                  : 'Drag it onto the track above your clip.'}
          </p>
          <button
            type="button"
            onClick={() => {
              (rendered ? Promise.resolve(path) : make()).then((file) => bridge.reveal(file)).catch(failed);
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-300 outline-none hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-orange-400"
          >
            <FolderOpen className="h-3.5 w-3.5" /> {typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? 'Show in Finder' : 'Show in folder'}
          </button>
        </div>
      ) : rendering ? (
        <button
          type="button"
          onClick={() => {
            abort.current?.abort();
            setProgress(null);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-white outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-orange-400"
        >
          <X className="h-4 w-4" /> Stop
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={render}
          className="w-full rounded-xl bg-orange-400 px-4 py-2.5 text-sm font-semibold text-black outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
        >
          Render clip
        </button>
      )}
    </div>
  );
}
