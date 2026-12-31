import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path';
import type { EffectApplyRequest, EffectClipRequest, EffectFileRequest, EffectFormat } from '@shared/ipc';

const FOLDERS: Record<string, string> = { transitions: 'Transitions', overlays: 'Overlays', looks: 'Looks', sounds: 'Sounds', titles: 'Titles', scenes: '3D Scenes' };
const WRITTEN: ReadonlySet<EffectFormat> = new Set(['wav', 'cube']);
const RENDERED: ReadonlySet<EffectFormat> = new Set(['mov', 'mp4']);
const MAX_WRITE = 64 * 1024 * 1024;
const VIDEO = new Set(['.mp4', '.mov', '.m4v', '.mkv', '.webm']);
const plainName = (name: unknown, fallback: string): string =>
  String(name).replace(/[^\p{L}\p{N} ()-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) || fallback;

export type ClipSource = { path: string } | { bytes: Uint8Array };

interface Job {
  child: ChildProcess;
  frameBytes: number;
  framesLeft: number;
  part: string;
  path: string;
  /** Settles when FFmpeg exits; resolves to its error text, or null when it succeeded. */
  exited: Promise<string | null>;
  failed: string | null;
}

const whole = (value: unknown, low: number, high: number, what: string): number => {
  if (!Number.isInteger(value) || (value as number) < low || (value as number) > high) throw new Error(`Invalid ${what}`);
  return value as number;
};

export function ffmpegArguments(request: EffectClipRequest, output: string): string[] {
  const color = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];
  const input = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${request.width}x${request.height}`, '-r', String(request.fps), '-i', 'pipe:0'];
  if (request.format === 'mp4') {
    return [...input, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', ...color, '-movflags', '+faststart', '-f', 'mp4', output];
  }
  return [
    ...input,
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le',
    '-c:v', 'prores_ks', '-profile:v', '4444', '-alpha_bits', '16', '-vendor', 'apl0',
    ...color,
    '-f', 'mov', output,
  ];
}

/** FFmpeg arguments that put a finished effect on a clip. `look` is a .cube in FFmpeg's own folder. */
export function applyArguments(
  { effect, kind, width, height, start }: EffectApplyRequest,
  { clip, output, hasAudio }: { clip: string; output: string; hasAudio: boolean },
): string[] {
  const input = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', clip];
  const video = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
  const audio = ['-c:a', 'aac', '-b:a', '256k'];
  const finish = ['-movflags', '+faststart', '-f', 'mp4', output];
  const toVideo = 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,format=yuv420p';
  const at = start.toFixed(3);
  if (kind === 'looks') {
    return [...input, '-vf', `format=gbrp10le,lut3d=look.cube:interp=tetrahedral,${toVideo}`, '-map', '0:v:0', '-map', '0:a:0?', ...video, ...audio, ...finish];
  }
  if (kind === 'sounds') {
    const delayed = `[1:a]aresample=48000,adelay=${Math.round(start * 1000)}:all=1`;
    const mix = hasAudio ? `${delayed}[fx];[0:a:0]aresample=48000[own];[own][fx]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.97:level=0[a]` : `${delayed},apad[a]`;
    return [...input, '-i', effect, '-filter_complex', mix, '-map', '0:v:0', '-map', '[a]', '-shortest', ...video, '-vf', toVideo, ...audio, ...finish];
  }
  const loop = kind === 'overlays';
  const fit = `[1:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setpts=PTS-STARTPTS+${loop ? '0' : at}/TB[fx]`;
  const lay = `[0:v:0]setpts=PTS-STARTPTS[base];[base][fx]overlay=format=auto:${loop ? 'shortest=1' : 'eof_action=pass'},${toVideo}[v]`;
  return [...input, ...(loop ? ['-stream_loop', '-1'] : []), '-i', effect, '-filter_complex', `${fit};${lay}`, '-map', '[v]', '-map', '0:a:0?', ...video, ...audio, ...finish];
}

/**
 * The folder of finished effect files. Editing projects link to these files, so nothing here is ever
 * deleted or changed once it is complete; unfinished files have a .part name.
 */
export class EffectFiles {
  private readonly jobs = new Map<string, Job>();
  private applying: { child: ChildProcess | null; cancelled: boolean } | null = null;

  constructor(
    readonly root: string,
    private readonly ffmpeg: () => string,
  ) {}

  private async target(request: EffectFileRequest, allowed: ReadonlySet<EffectFormat>): Promise<string> {
    const folder = Object.hasOwn(FOLDERS, request.kind) ? FOLDERS[request.kind]! : null;
    if (!folder || !allowed.has(request.format) || !/^[a-z0-9]{4,20}$/.test(request.hash)) throw new Error('Invalid effect file');
    const name = plainName(request.name, 'Effect');
    const dir = join(this.root, folder);
    await mkdir(dir, { recursive: true });
    return join(dir, `${name} ${request.hash}.${request.format}`);
  }

  async write(request: EffectFileRequest, bytes: Uint8Array): Promise<string> {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > MAX_WRITE) throw new Error('Invalid effect data');
    const path = await this.target(request, WRITTEN);
    if (existsSync(path)) return path;
    const part = `${path}.${randomUUID().slice(0, 8)}.part`;
    await writeFile(part, bytes);
    await rename(part, path);
    return path;
  }

  /** Starts a render, or returns the finished file when these exact settings were rendered before. */
  async begin(request: EffectClipRequest): Promise<{ path: string } | { job: string }> {
    whole(request.width, 16, 4096, 'width');
    whole(request.height, 16, 4096, 'height');
    whole(request.fps, 1, 60, 'frame rate');
    whole(request.frames, 1, 60 * 20, 'length');
    // 3D scenes are whole videos; every other clip needs the transparency that only .mov keeps.
    if ((request.format === 'mp4') !== (request.kind === 'scenes')) throw new Error('Invalid effect file');
    if (request.format === 'mp4' && (request.width % 2 || request.height % 2)) throw new Error('Invalid size');
    const path = await this.target(request, RENDERED);
    if (existsSync(path)) return { path };
    if (this.jobs.size >= 2) throw new Error('Another effect is still rendering. Wait for it to finish.');
    const id = randomUUID();
    const part = `${path}.${id.slice(0, 8)}.part`;
    const child = spawn(this.ffmpeg(), ffmpegArguments(request, part), { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    let errors = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      errors = (errors + chunk.toString()).slice(-2000);
    });
    // A broken pipe is reported through the exit code instead.
    child.stdin?.on('error', () => undefined);
    const job: Job = { child, part, path, frameBytes: request.width * request.height * 4, framesLeft: request.frames, failed: null, exited: Promise.resolve(null) };
    job.exited = new Promise((resolve) => {
      child.once('error', (error: NodeJS.ErrnoException) => {
        job.failed = error.code === 'ENOENT' ? 'FFmpeg was not found. Open Local Engines to check your setup.' : error.message;
        resolve(job.failed);
      });
      child.once('close', (code) => {
        if (code !== 0) job.failed ??= errors.trim() || `FFmpeg stopped (${String(code)})`;
        resolve(job.failed);
      });
    });
    this.jobs.set(id, job);
    return { job: id };
  }

  async frame(id: string, bytes: Uint8Array): Promise<void> {
    const job = this.jobs.get(id);
    if (!job) throw new Error('This render is no longer running');
    if (!(bytes instanceof Uint8Array) || bytes.byteLength !== job.frameBytes || job.framesLeft <= 0) throw new Error('Invalid frame');
    if (job.failed) throw new Error(job.failed);
    job.framesLeft -= 1;
    const stdin = job.child.stdin!;
    if (!stdin.write(bytes)) {
      await Promise.race([new Promise<void>((resolve) => stdin.once('drain', resolve)), job.exited]);
    }
    if (job.failed) throw new Error(job.failed);
  }

  async finish(id: string): Promise<string> {
    const job = this.jobs.get(id);
    if (!job) throw new Error('This render is no longer running');
    if (job.framesLeft > 0) {
      await this.cancel(id);
      throw new Error('The render ended early');
    }
    job.child.stdin?.end();
    const error = await job.exited;
    this.jobs.delete(id);
    if (error) {
      await rm(job.part, { force: true });
      throw new Error(error);
    }
    await rename(job.part, job.path);
    return job.path;
  }

  async cancel(id: string): Promise<void> {
    const job = this.jobs.get(id);
    if (!job) return;
    this.jobs.delete(id);
    job.child.kill();
    await job.exited;
    await rm(job.part, { force: true }).catch(() => undefined);
  }

  private run(args: string[], cwd: string): Promise<{ code: number | null; errors: string }> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.ffmpeg(), args, { cwd, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      if (this.applying) this.applying.child = child;
      let errors = '';
      child.stderr.on('data', (chunk: Buffer) => {
        errors = (errors + chunk.toString()).slice(-8000);
      });
      child.once('error', (error: NodeJS.ErrnoException) =>
        reject(new Error(error.code === 'ENOENT' ? 'FFmpeg was not found. Open Local Engines to check your setup.' : error.message)),
      );
      child.once('close', (code) => resolve({ code, errors }));
    });
  }

  /** Makes a new video in the Finished folder. The clip is only read. */
  async apply(request: EffectApplyRequest, clipName: string, source: ClipSource): Promise<string> {
    const effect = this.owned(request.effect);
    whole(request.width, 16, 8192, 'width');
    whole(request.height, 16, 8192, 'height');
    if (!Object.hasOwn(FOLDERS, request.kind) || request.kind === 'scenes' || !Number.isFinite(request.start) || request.start < 0 || request.start > 86_400) throw new Error('Invalid effect');
    if (this.applying) throw new Error('Another video is still being made. Wait for it to finish.');
    const job: { child: ChildProcess | null; cancelled: boolean } = { child: null, cancelled: false };
    this.applying = job;
    const work = await mkdtemp(join(tmpdir(), 'clipex-apply-'));
    try {
      let clip: string;
      if ('path' in source) {
        if (!isAbsolute(source.path) || !VIDEO.has(extname(source.path).toLowerCase()) || !existsSync(source.path)) throw new Error('That clip cannot be opened');
        clip = source.path;
      } else {
        if (!(source.bytes instanceof Uint8Array) || source.bytes.byteLength === 0) throw new Error('That clip is empty');
        clip = join(work, 'clip.mp4');
        await writeFile(clip, source.bytes);
      }
      if (request.kind === 'looks') await copyFile(effect, join(work, 'look.cube'));
      const probe = await this.run(['-hide_banner', '-nostdin', '-i', clip], work);
      const folder = join(this.root, 'Finished');
      await mkdir(folder, { recursive: true });
      const made = join(work, 'made.mp4');
      if (job.cancelled) throw new Error('Cancelled');
      const { code, errors } = await this.run(applyArguments({ ...request, effect }, { clip, output: made, hasAudio: /Stream #0:\d+.*: Audio:/.test(probe.errors) }), work);
      if (job.cancelled) throw new Error('Cancelled');
      if (code !== 0) throw new Error(errors.trim().split('\n').slice(-2).join(' ') || 'FFmpeg could not make that video');
      const effectName = basename(effect, extname(effect)).replace(/ [a-z0-9]{4,20}$/, '');
      const name = `${plainName(basename(clipName, extname(clipName)), 'Clip')} - ${effectName}`;
      let output = join(folder, `${name}.mp4`);
      for (let copy = 2; existsSync(output); copy += 1) output = join(folder, `${name} ${copy}.mp4`);
      const part = `${output}.part`;
      await copyFile(made, part);
      await rename(part, output);
      return output;
    } finally {
      this.applying = null;
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  cancelApply(): void {
    if (!this.applying) return;
    this.applying.cancelled = true;
    this.applying.child?.kill();
  }

  async cancelAll(): Promise<void> {
    this.cancelApply();
    await Promise.all([...this.jobs.keys()].map((id) => this.cancel(id)));
  }

  /** The path, if it is a finished file inside this folder. Nothing else may be dragged or shown. */
  owned(path: unknown): string {
    if (typeof path !== 'string' || !existsSync(path) || !statSync(path).isFile()) throw new Error('That effect file is missing. Render it again.');
    const inside = relative(realpathSync(this.root), realpathSync(path));
    if (!inside || inside.startsWith(`..${sep}`) || inside === '..' || isAbsolute(inside) || inside.endsWith('.part')) throw new Error('Not an effect file');
    return path;
  }
}
