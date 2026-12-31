import { SAMPLE_RATE } from '../effects/sounds';
import { FPS, type Film, type Voice } from './film';
import { mixFilm } from './mixer';
import { Movie } from './movie';
import { sizeOf } from './render';

type Voices = Readonly<Record<string, Voice>>;

/** Live preview: draws the film to a canvas and keeps the picture in step with the sound. */
export class Player {
  readonly movie: Movie;
  time = 0;
  playing = false;
  onTime: (time: number, playing: boolean) => void = () => undefined;
  private film: Film | null = null;
  private voices: Voices = {};
  private context: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private mixed: { film: Film; voices: Voices; buffer: AudioBuffer } | null = null;
  private startedAt = 0;
  private from = 0;
  private loop = 0;
  private quality = 1;
  private turn = 0;
  private closed = false;
  /** Paused on a scene, this shows a moment from the middle of it. Playing still starts at `time`. */
  private peek = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.movie = new Movie(canvas);
  }
  get seconds(): number {
    return this.movie.seconds;
  }
  load(film: Film, voices: Voices): void {
    if (this.playing) this.pause();
    this.film = film;
    this.voices = voices;
    this.size();
    this.time = Math.min(this.time, Math.max(0, this.seconds - 1 / FPS));
    this.show();
  }
  private size(): void {
    const { width, height } = sizeOf(this.film!.aspect, '720p');
    this.movie.load(this.film!, this.voices, Math.round((width * this.quality) / 2) * 2, Math.round((height * this.quality) / 2) * 2);
  }
  show(): void {
    if (!this.film || this.closed) return;
    const { index, t } = this.movie.locate(this.time);
    this.movie.seek(index, t + Math.min(this.peek, (this.movie.timings[index]?.seconds ?? 0) * 0.5));
    this.movie.draw();
    this.onTime(this.time, this.playing);
  }
  seek(time: number): void {
    const again = this.playing;
    if (again) this.stop();
    this.peek = 0;
    this.time = Math.min(Math.max(0, time), Math.max(0, this.seconds - 1 / FPS));
    this.show();
    if (again) void this.play();
  }
  /** Opens a scene at its start and shows what it looks like. */
  open(index: number): void {
    if (this.playing) this.stop();
    this.time = this.movie.timings[index]?.start ?? 0;
    this.peek = 1.6;
    this.show();
  }
  async play(): Promise<void> {
    if (!this.film || this.playing) return;
    const turn = (this.turn += 1);
    this.context ??= new AudioContext({ sampleRate: SAMPLE_RATE });
    const resumed = this.context.resume();
    if (this.mixed?.film !== this.film || this.mixed.voices !== this.voices) {
      const { film, voices } = this;
      const mix = await mixFilm(film, voices);
      const buffer = this.context.createBuffer(2, mix.left.length, SAMPLE_RATE);
      buffer.copyToChannel(mix.left as Float32Array<ArrayBuffer>, 0);
      buffer.copyToChannel(mix.right as Float32Array<ArrayBuffer>, 1);
      this.mixed = { film, voices, buffer };
    }
    await resumed;
    // Something else was pressed while the sound was being made.
    if (turn !== this.turn || this.closed || this.mixed.film !== this.film) return;
    if (this.time > this.seconds - 0.1) this.time = 0;
    this.source = this.context.createBufferSource();
    this.source.buffer = this.mixed.buffer;
    this.source.connect(this.context.destination);
    this.from = this.time;
    this.startedAt = this.context.currentTime + 0.05;
    this.source.start(this.startedAt, this.from);
    this.playing = true;
    this.peek = 0;
    let last = -1;
    let slow = 0;
    let drawn = 0;
    const tick = (): void => {
      if (!this.playing) return;
      // The sound is the clock: what is heard now decides what is drawn.
      const heard = this.context!.currentTime - (this.context!.outputLatency || 0) - this.startedAt;
      this.time = this.from + Math.max(0, heard);
      if (this.time >= this.seconds - 1 / FPS) {
        this.pause();
        this.open(0);
        return;
      }
      const frame = Math.floor(this.time * FPS);
      if (frame !== last) {
        const began = performance.now();
        this.show();
        drawn += 1;
        if (last >= 0 && (frame - last > 1 || performance.now() - began > 28)) slow += 1;
        last = frame;
        // A slower graphics card gets a smaller picture instead of a stuttering one.
        if (drawn >= 45) {
          if (slow > 15 && this.quality > 0.45) {
            this.quality *= 0.75;
            this.size();
          }
          drawn = slow = 0;
        }
      }
      this.loop = requestAnimationFrame(tick);
    };
    this.onTime(this.time, true);
    this.loop = requestAnimationFrame(tick);
  }
  private stop(): void {
    this.turn += 1;
    this.playing = false;
    cancelAnimationFrame(this.loop);
    this.source?.stop();
    this.source?.disconnect();
    this.source = null;
  }
  pause(): void {
    this.stop();
    this.onTime(this.time, false);
  }
  /** A small picture of the middle of a scene. */
  thumbnail(index: number): string {
    const seconds = this.movie.timings[index]?.seconds ?? 0;
    this.movie.seek(index, seconds * 0.5);
    this.movie.draw();
    const { width, height } = this.movie.output;
    const small = document.createElement('canvas');
    small.height = 200;
    small.width = Math.round((200 * width) / height);
    small.getContext('2d')!.drawImage(this.movie.output, 0, 0, small.width, small.height);
    return small.toDataURL('image/jpeg', 0.8);
  }
  /** Gives the drawing back after an export used it. */
  restore(): void {
    if (!this.film || this.closed) return;
    this.size();
    this.show();
  }
  dispose(): void {
    this.closed = true;
    this.stop();
    void this.context?.close();
    this.movie.dispose();
  }
}
