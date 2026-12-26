import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { drawWave, previewTime, soundFor, useRenderer } from './drawing';
import { frameCount } from './render';
import { wavFile } from './sounds';
import { num, outputSize, type Effect, type OutputSpec, type Params } from './types';

export interface Footage {
  file: File;
  url: string;
  width: number;
  height: number;
  duration: number;
}

interface Props {
  effect: Effect;
  params: Params;
  output: OutputSpec;
  footage: Footage | null;
  /** Where the effect begins on the footage, in seconds. */
  start: number;
}

/** The large preview. It draws with the same code as the finished file. */
export function EffectStage({ effect, params, output, footage, start }: Props) {
  const { renderer, problem } = useRenderer();
  const canvas = useRef<HTMLCanvasElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const clock = useRef(0);
  const isSound = effect.kind === 'sounds';
  const isLook = effect.kind === 'looks';
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [split, setSplit] = useState(0.5);
  const [soundOn, setSoundOn] = useState(false);

  const shape = footage ? footage.width / footage.height : outputSize(output).width / outputSize(output).height;
  const width = Math.round(shape >= 1 ? 720 : 720 * shape);
  const height = Math.round(width / shape);

  // Read inside the frame loop, so changing a setting never restarts the animation.
  const live = useRef({ params, start, split });
  live.current = { params, start, split };

  useEffect(() => {
    clock.current = 0;
    if (video.current && footage) video.current.currentTime = Math.max(0, live.current.start - 1);
  }, [effect.id, footage]);

  useEffect(() => {
    if (isSound && video.current) video.current.currentTime = start;
  }, [start, isSound, footage]);

  useEffect(() => {
    if (!renderer) return undefined;
    let id = 0;
    let last = performance.now();
    const clip = video.current;
    const moving = playing && !isSound;
    if (clip) {
      if (moving) void clip.play().catch(() => undefined);
      else clip.pause();
    }
    const tick = (now: number): void => {
      if (moving) clock.current += Math.max(0, now - last) / 1000;
      last = now;
      const { params: current, start: begin, split: divide } = live.current;
      let at = previewTime(effect, current, clock.current);
      let shown = true;
      if (!playing && !clip) at = { ...at, t: clock.current ? at.t : effect.poster };
      if (clip && footage && (effect.kind === 'transitions' || effect.kind === 'titles')) {
        // Follow the clip's own time, looping the part around the effect.
        const length = num(current, 'duration', 1);
        const from = Math.max(0, begin - 1);
        if (moving && (clip.currentTime > begin + length + 1 || clip.currentTime < from - 0.5 || clip.ended)) {
          clip.currentTime = from;
          void clip.play().catch(() => undefined);
        }
        const t = (clip.currentTime - begin) / length;
        shown = t >= 0 && t <= 1;
        const frames = frameCount(current, 30);
        at = { t: Math.min(1, Math.max(0, t)), frame: Math.floor(Math.min(1, Math.max(0, t)) * (frames - 1)), frames };
      }
      const drawn = shown ? effect : { ...effect, kind: 'sounds' as const };
      try {
        const picture = renderer.preview({ effect: drawn, params: current, ...at, split: isLook ? divide : 0, clock: clock.current, footage: clip }, width, height);
        canvas.current?.getContext('2d')?.drawImage(picture, 0, 0, width, height);
      } catch {
        // The graphics card reset; useRenderer supplies a new renderer.
        return;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [renderer, effect, footage, playing, width, height, isSound, isLook]);

  // Sounds: draw the shape after the sliders settle, since making a long sound takes a moment.
  useEffect(() => {
    if (!isSound) return undefined;
    audio.current?.pause();
    setSoundOn(false);
    const timer = window.setTimeout(() => wave.current && drawWave(wave.current, soundFor(effect, params), '#8c9eff'), 120);
    return () => {
      window.clearTimeout(timer);
      audio.current?.pause();
    };
  }, [isSound, effect, params]);

  const playSound = (): void => {
    if (soundOn) {
      audio.current?.pause();
      setSoundOn(false);
      return;
    }
    const url = URL.createObjectURL(new Blob([wavFile(soundFor(effect, params))], { type: 'audio/wav' }));
    const player = new Audio(url);
    audio.current = player;
    const over = (): void => {
      URL.revokeObjectURL(url);
      if (audio.current === player) setSoundOn(false);
    };
    player.onended = over;
    player.onpause = over;
    player.onerror = over;
    setSoundOn(true);
    player.play().catch(over);
  };

  const running = isSound ? soundOn : playing;
  return (
    <div className="relative grid place-items-center overflow-hidden rounded-xl bg-black" data-true-color>
      {footage ? <video ref={video} src={footage.url} muted playsInline loop={isLook || effect.kind === 'overlays'} className="hidden" /> : null}
      {isSound && !footage ? null : (
        <div className="relative">
          <canvas ref={canvas} width={width} height={height} className="block max-h-[min(300px,34vh)] max-w-full" aria-label={`Preview of ${effect.name}`} role="img" />
          {isLook ? (
            <input
              type="range"
              min={0}
              max={1}
              step={0.005}
              value={split}
              onChange={(event) => setSplit(Number(event.target.value))}
              aria-label="Compare before and after"
              className="absolute inset-x-0 bottom-3 w-full"
            />
          ) : null}
        </div>
      )}
      {isSound ? <canvas ref={wave} width={720} height={footage ? 120 : 260} className="block w-full bg-[#15171b]" aria-label={`Sound wave of ${effect.name}`} role="img" /> : null}
      {problem ? <p className="absolute inset-0 grid place-items-center bg-black p-6 text-center text-sm text-white">{problem}</p> : null}
      {isLook && !footage ? null : (
        <button
          type="button"
          aria-label={running ? 'Pause preview' : 'Play preview'}
          onClick={isSound ? playSound : () => setPlaying((value) => !value)}
          className={`absolute left-2 grid h-9 w-9 place-items-center rounded-lg bg-black/60 text-white outline-none hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-orange-400 ${isLook ? 'top-2' : 'bottom-2'}`}
        >
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}
