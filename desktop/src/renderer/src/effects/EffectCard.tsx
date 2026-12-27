import { memo, useEffect, useRef } from 'react';
import { Heart, Trash2 } from 'lucide-react';
import { drawWave, previewTime, soundFor } from './drawing';
import type { EffectRenderer } from './render';
import { num, type Effect } from './types';
import { NEW_EFFECT_IDS } from './catalog';

const WIDTH = 320;
const HEIGHT = 180;

/** Posters are drawn a few per frame, so opening a long list never freezes the window. */
const queue = new Set<() => void>();
let running = false;
function enqueue(draw: () => void): () => void {
  queue.add(draw);
  if (!running) {
    running = true;
    const work = (): void => {
      const start = performance.now();
      for (const next of queue) {
        queue.delete(next);
        next();
        if (performance.now() - start > 8) break;
      }
      if (queue.size) requestAnimationFrame(work);
      else running = false;
    };
    requestAnimationFrame(work);
  }
  return () => queue.delete(draw);
}

interface Props {
  effect: Effect;
  renderer: EffectRenderer | null;
  selected: boolean;
  favorite: boolean;
  onSelect: (effect: Effect) => void;
  onFavorite: (id: string) => void;
  onDelete?: (id: string) => void;
}

export const EffectCard = memo(function EffectCard({ effect, renderer, selected, favorite, onSelect, onFavorite, onDelete }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = useRef(0);
  const sound = effect.kind === 'sounds';

  const draw = (seconds: number | null): void => {
    const target = canvas.current;
    if (!target) return;
    if (sound) {
      drawWave(target, soundFor(effect, effect.defaults), '#8c9eff');
      return;
    }
    if (!renderer) return;
    const frames = 30;
    const at = seconds === null ? { t: effect.poster, frame: Math.floor(effect.poster * frames), frames } : previewTime(effect, effect.defaults, seconds);
    const split = effect.kind === 'looks' ? (seconds === null ? 0.5 : 0.5 - 0.5 * Math.cos(seconds * 1.6)) : 0;
    target.getContext('2d')?.drawImage(renderer.preview({ effect, params: effect.defaults, ...at, split, clock: seconds ?? 0 }, WIDTH, HEIGHT), 0, 0);
  };

  useEffect(() => {
    const target = canvas.current;
    if (!target || (!renderer && !sound)) return undefined;
    let cancel = (): unknown => undefined;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        cancel = enqueue(() => draw(null));
      },
      { rootMargin: '300px' },
    );
    seen.observe(target);
    return () => {
      seen.disconnect();
      cancel();
      cancelAnimationFrame(playing.current);
    };
    // draw only reads the two values below.
  }, [renderer, effect]);

  const play = (): void => {
    if (sound || !renderer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cancelAnimationFrame(playing.current);
    const start = performance.now();
    const tick = (now: number): void => {
      draw(Math.max(0, now - start) / 1000);
      playing.current = requestAnimationFrame(tick);
    };
    playing.current = requestAnimationFrame(tick);
  };
  const stop = (): void => {
    if (sound) return;
    cancelAnimationFrame(playing.current);
    draw(null);
  };

  return (
    <div className="group relative" onPointerEnter={play} onPointerLeave={stop}>
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(effect)}
        onFocus={(event) => event.currentTarget.matches(':focus-visible') && play()}
        onBlur={stop}
        className={`block w-full overflow-hidden rounded-xl bg-layer-1 text-left outline-none ring-1 transition-shadow focus-visible:ring-2 focus-visible:ring-orange-400 ${
          selected ? 'ring-2 ring-orange-400' : 'ring-white/10 hover:ring-white/30'
        }`}
      >
        <canvas ref={canvas} width={WIDTH} height={HEIGHT} data-true-color className={`block aspect-video w-full ${sound ? 'bg-[#15171b]' : 'bg-black'}`} />
        <span className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="truncate text-[13px] font-medium text-white">{effect.name}</span>
          {effect.kind === 'looks' ? null : <span className="shrink-0 text-xs tabular-nums text-zinc-500">{num(effect.defaults, 'duration')}s</span>}
        </span>
      </button>
      {NEW_EFFECT_IDS.has(effect.id) ? <span className="pointer-events-none absolute left-2 top-2 rounded-md border border-white/10 bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-orange-200">NEW</span> : null}
      <div className="absolute right-1.5 top-1.5 flex gap-1" data-true-color>
        {onDelete ? (
          <button
            type="button"
            aria-label={`Delete ${effect.name}`}
            title="Delete"
            onClick={() => onDelete(effect.id)}
            className="grid h-7 w-7 place-items-center rounded-lg bg-black/60 text-white opacity-0 outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-orange-400 group-hover:opacity-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={favorite ? `Remove ${effect.name} from favorites` : `Add ${effect.name} to favorites`}
          aria-pressed={favorite}
          title={favorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={() => onFavorite(effect.id)}
          className={`grid h-7 w-7 place-items-center rounded-lg bg-black/60 text-white outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-orange-400 group-hover:opacity-100 ${
            favorite ? '' : 'opacity-0'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${favorite ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
});
