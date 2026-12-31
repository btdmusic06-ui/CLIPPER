import { SAMPLE_RATE } from '../effects/sounds';
import { FPS, sceneKey, timeFilm, type Film, type Voice } from './film';
import { mixFilm, type Mix } from './mixer';
import { TICK, type Movie } from './movie';
import { writeMp4, type AudioTrack, type Chunk } from './mp4';

export interface FinishedScene {
  config: Uint8Array;
  chunks: Chunk[];
}
/** Remembers finished scenes between exports. */
export interface SceneStore {
  get(key: string): Promise<FinishedScene | null>;
  put(key: string, scene: FinishedScene): Promise<void>;
}
export interface Progress {
  phase: 'picture' | 'sound' | 'saving';
  /** 0 to 1. */
  done: number;
  scene: number;
  scenes: number;
}
export interface RenderResult {
  blob: Blob;
  seconds: number;
  /** Scenes drawn now, and scenes taken from an earlier export. */
  drawn: string[];
  reused: string[];
  sound: 'aac' | 'opus' | 'none';
}
export type Size = '1080p' | '720p';
export const sizeOf = (aspect: Film['aspect'], size: Size): { width: number; height: number } => {
  const short = size === '1080p' ? 1080 : 720;
  const long = (short * 16) / 9;
  return aspect === '16:9' ? { width: long, height: short } : { width: short, height: long };
};

export class CannotExport extends Error {}

async function videoConfig(width: number, height: number): Promise<VideoEncoderConfig> {
  if (typeof VideoEncoder === 'undefined') throw new CannotExport('This browser cannot make MP4 files. Use Chrome, Edge or Safari, or the CLIPEX desktop app.');
  const bitrate = Math.round(width * height * FPS * 0.16);
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    for (const hardwareAcceleration of ['no-preference', 'prefer-software'] as const) {
      const config: VideoEncoderConfig = { codec, width, height, framerate: FPS, bitrate, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration, avc: { format: 'avc' } };
      const ok = await VideoEncoder.isConfigSupported(config).catch(() => null);
      if (ok?.supported) return config;
    }
  }
  throw new CannotExport(`This device cannot save ${width}×${height} H.264 video. Try 720p, or use Chrome, Edge or the CLIPEX desktop app.`);
}

const bytes = (source: AllowSharedBufferSource): Uint8Array => (ArrayBuffer.isView(source) ? new Uint8Array(source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength) as ArrayBuffer) : new Uint8Array((source as ArrayBuffer).slice(0)));
/** Lets the page respond without slowing down in a background tab. */
const breathe = (): Promise<void> => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    resolve();
  };
  port2.postMessage(0);
});
const stopped = (signal: AbortSignal): void => {
  if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
};

async function drawScene(movie: Movie, index: number, frames: number, config: VideoEncoderConfig, signal: AbortSignal, onFrame: (n: number) => void): Promise<FinishedScene> {
  const chunks: Chunk[] = [];
  let record: Uint8Array | null = null;
  let failed: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.description) record ??= bytes(meta.decoderConfig.description);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ data, key: chunk.type === 'key' });
    },
    error: (error) => (failed = error),
  });
  try {
    encoder.configure(config);
    for (let i = 0; i < frames; i += 1) {
      stopped(signal);
      if (failed) throw failed;
      movie.seek(index, (i / FPS / TICK) * TICK);
      movie.draw();
      const frame = new VideoFrame(movie.output, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      onFrame(i + 1);
      while (encoder.encodeQueueSize > 4 && !failed) await new Promise((r) => setTimeout(r, 2));
      if (i % 3 === 0) await breathe();
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (!record || chunks.length !== frames) throw new Error('The video encoder stopped early. Try again, or choose 720p.');
  return { config: record, chunks };
}

async function encodeSound(mix: Mix, signal: AbortSignal): Promise<AudioTrack | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const codec of ['aac', 'opus'] as const) {
    const config: AudioEncoderConfig = { codec: codec === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 };
    const ok = await AudioEncoder.isConfigSupported(config).catch(() => null);
    if (!ok?.supported) continue;
    const chunks: Uint8Array[] = [];
    let record: Uint8Array | null = null;
    let failed: Error | null = null;
    const encoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig?.description) record ??= bytes(meta.decoderConfig.description);
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push(data);
      },
      error: (error) => (failed = error),
    });
    const length = mix.left.length;
    const frame = codec === 'aac' ? 1024 : 960;
    try {
      encoder.configure(config);
      const step = frame * 40;
      // A little silence at the end pushes the last sound out of the encoder.
      const total = Math.ceil((length + frame * 3) / frame) * frame;
      for (let at = 0; at < total; at += step) {
        stopped(signal);
        if (failed) break;
        const n = Math.min(step, total - at);
        const data = new Float32Array(n * 2);
        data.set(mix.left.subarray(at, Math.min(length, at + n)));
        data.set(mix.right.subarray(at, Math.min(length, at + n)), n);
        const audio = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / SAMPLE_RATE) * 1e6), data });
        encoder.encode(audio);
        audio.close();
        while (encoder.encodeQueueSize > 12 && !failed) await new Promise((r) => setTimeout(r, 2));
      }
      if (!failed) await encoder.flush();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      failed ??= error instanceof Error ? error : new Error(String(error));
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
    if (failed || !chunks.length) continue;
    const setup = record ?? Uint8Array.from([0x11, 0x90]);
    return { codec, rate: SAMPLE_RATE, channels: 2, config: setup, chunks, frame, skip: codec === 'aac' ? await encoderDelay(config, setup, chunks, mix) : 312, length };
  }
  return null;
}

/**
 * How many silent samples this device's AAC encoder puts first. It differs between systems, so it is
 * measured: decode the start and see how far it slid.
 */
async function encoderDelay(config: AudioEncoderConfig, description: Uint8Array, chunks: readonly Uint8Array[], mix: Mix): Promise<number> {
  const LIMIT = 4096;
  const WINDOW = SAMPLE_RATE;
  // Compare where there is something to hear.
  let from = 0;
  while (from < mix.left.length - WINDOW * 2 && Math.abs(mix.left[from]!) < 0.05) from += 1;
  const first = Math.max(0, Math.floor(from / 1024) - 2);
  const heard: Float32Array[] = [];
  try {
    const decoder = new AudioDecoder({
      output: (data) => {
        const part = new Float32Array(data.numberOfFrames);
        data.copyTo(part, { planeIndex: 0, format: 'f32-planar' });
        heard.push(part);
        data.close();
      },
      error: () => undefined,
    });
    decoder.configure({ codec: config.codec, sampleRate: config.sampleRate, numberOfChannels: config.numberOfChannels, description });
    chunks.slice(first, first + 56).forEach((data, i) => decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(((i * 1024) / SAMPLE_RATE) * 1e6), data })));
    await decoder.flush();
    decoder.close();
  } catch {
    return 0;
  }
  const all = new Float32Array(heard.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of heard) {
    all.set(p, at);
    at += p.length;
  }
  const base = first * 1024;
  const score = (lag: number, step: number): number => {
    let s = 0;
    for (let i = 2048; i < WINDOW && i + lag < all.length; i += step) s += (mix.left[base + i] ?? 0) * all[i + lag]!;
    return s;
  };
  let best = 0;
  let top = 0;
  for (let lag = 0; lag <= LIMIT; lag += 1) {
    const s = score(lag, 7);
    if (s > top) {
      top = s;
      best = lag;
    }
  }
  return best;
}

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Makes the finished MP4 on this device. Scenes that did not change are reused. */
export async function renderFilm(movie: Movie, film: Film, voices: Readonly<Record<string, Voice>>, { size, signal, store, onProgress }: { size: Size; signal: AbortSignal; store: SceneStore; onProgress: (p: Progress) => void }): Promise<RenderResult> {
  const { width, height } = sizeOf(film.aspect, size);
  const config = await videoConfig(width, height);
  const timings = timeFilm(film, voices);
  const total = timings.reduce((n, t) => n + t.frames, 0);
  const drawn: string[] = [];
  const reused: string[] = [];
  const parts: FinishedScene[] = [];
  let before = 0;
  movie.load(film, voices, width, height);
  for (const [i, timing] of timings.entries()) {
    stopped(signal);
    const report = (n: number): void => onProgress({ phase: 'picture', done: ((before + n) / total) * 0.94, scene: i + 1, scenes: timings.length });
    report(0);
    const key = await sceneKey(film, i, timing, `${width}x${height}|${config.codec}|${config.hardwareAcceleration}`, timings[i - 1]);
    let part = await store.get(key).catch(() => null);
    if (part && part.chunks.length === timing.frames && (!parts[0] || same(part.config, parts[0].config))) reused.push(film.scenes[i]!.id);
    else {
      part = await drawScene(movie, i, timing.frames, config, signal, report);
      if (parts[0] && !same(part.config, parts[0].config)) throw new Error('The video encoder changed its settings during the export. Export again.');
      drawn.push(film.scenes[i]!.id);
      await store.put(key, part).catch(() => undefined);
    }
    parts.push(part);
    before += timing.frames;
  }
  onProgress({ phase: 'sound', done: 0.95, scene: timings.length, scenes: timings.length });
  const audio = await encodeSound(await mixFilm(film, voices), signal);
  stopped(signal);
  onProgress({ phase: 'saving', done: 0.99, scene: timings.length, scenes: timings.length });
  const blob = writeMp4({ width, height, fps: FPS, config: parts[0]!.config, chunks: parts.flatMap((p) => p.chunks) }, audio);
  return { blob, seconds: total / FPS, drawn, reused, sound: audio?.codec ?? 'none' };
}

export function memoryStore(): SceneStore {
  const map = new Map<string, FinishedScene>();
  return { get: async (key) => map.get(key) ?? null, put: async (key, scene) => void map.set(key, scene) };
}
