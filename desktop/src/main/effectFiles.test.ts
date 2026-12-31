import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EffectFiles } from './effectFiles';

let base = '';
let files: EffectFiles;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'clipex-effects-'));
  files = new EffectFiles(join(base, 'library'), () => 'ffmpeg');
});
afterEach(async () => {
  await files.cancelAll();
  rmSync(base, { recursive: true, force: true });
});

const sound = { name: 'Soft Whoosh', kind: 'sounds', hash: 'abcd1234', format: 'wav' as const };
const clip = { name: 'Ink', kind: 'transitions', hash: 'abcd1234', format: 'mov' as const, width: 64, height: 32, fps: 30, frames: 3 };
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

describe('effect files', () => {
  it('writes a file once and leaves a finished file alone', async () => {
    const path = await files.write(sound, new Uint8Array([1, 2, 3]));
    expect(await files.write(sound, new Uint8Array([9]))).toBe(path);
    expect([...readFileSync(path)]).toEqual([1, 2, 3]);
    expect(readdirSync(join(base, 'library', 'Sounds'))).toEqual(['Soft Whoosh abcd1234.wav']);
  });

  it('keeps names and folders inside the library', async () => {
    const path = await files.write({ ...sound, name: '..\\..\\evil:<name>' }, new Uint8Array([1]));
    expect(path).toBe(join(base, 'library', 'Sounds', 'evilname abcd1234.wav'));
    await expect(files.write({ ...sound, kind: '../x' }, new Uint8Array([1]))).rejects.toThrow('Invalid');
    await expect(files.write({ ...sound, kind: 'constructor' }, new Uint8Array([1]))).rejects.toThrow('Invalid');
    await expect(files.write({ ...sound, hash: '../../a' }, new Uint8Array([1]))).rejects.toThrow('Invalid');
    await expect(files.write({ ...sound, format: 'exe' as never }, new Uint8Array([1]))).rejects.toThrow('Invalid');
  });

  it('only hands out finished files from the library', async () => {
    const path = await files.write(sound, new Uint8Array([1]));
    expect(files.owned(path)).toBe(path);
    const outside = join(base, 'secret.wav');
    writeFileSync(outside, 'x');
    expect(() => files.owned(outside)).toThrow('Not an effect file');
    expect(() => files.owned(join(base, 'library', '..', 'secret.wav'))).toThrow('Not an effect file');
    expect(() => files.owned(join(base, 'library', 'gone.wav'))).toThrow('missing');
  });

  it('rejects impossible sizes and explains a missing FFmpeg', async () => {
    await expect(files.begin({ ...clip, width: 100_000 })).rejects.toThrow('width');
    const broken = new EffectFiles(join(base, 'library'), () => join(base, 'no-ffmpeg.exe'));
    const started = await broken.begin(clip);
    if (!('job' in started)) throw new Error('expected a job');
    await expect((async () => {
      for (let i = 0; i < 3; i += 1) await broken.frame(started.job, new Uint8Array(64 * 32 * 4));
      await broken.finish(started.job);
    })()).rejects.toThrow('FFmpeg was not found');
    await broken.cancelAll();
  });

  it('keeps 3D scenes and transparent clips in their own formats', async () => {
    const scene = { ...clip, name: 'Jet canyon', kind: 'scenes', format: 'mp4' as const };
    await expect(files.begin({ ...scene, format: 'mov' })).rejects.toThrow('Invalid');
    await expect(files.begin({ ...clip, format: 'mp4' })).rejects.toThrow('Invalid');
    await expect(files.begin({ ...scene, width: 63 })).rejects.toThrow('size');
  });

  it.runIf(hasFfmpeg)('makes an ordinary MP4 from a 3D scene, the right way up', async () => {
    const started = await files.begin({ ...clip, name: 'Jet canyon', kind: 'scenes', format: 'mp4' });
    if (!('job' in started)) throw new Error('expected a job');
    const frame = new Uint8Array(64 * 32 * 4);
    // Top half white, bottom half black.
    for (let i = 0; i < 64 * 32; i += 1) frame.set(i < 64 * 16 ? [255, 255, 255, 255] : [0, 0, 0, 255], i * 4);
    for (let i = 0; i < 3; i += 1) await files.frame(started.job, frame);
    const path = await files.finish(started.job);
    expect(path).toBe(join(base, 'library', '3D Scenes', 'Jet canyon abcd1234.mp4'));
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1']);
    expect(raw).toHaveLength(64 * 32 * 3);
    expect(raw[64 * 4 + 32]).toBeGreaterThan(240);
    expect(raw[64 * 28 + 32]).toBeLessThan(15);
  }, 20_000);

  it.runIf(hasFfmpeg)('keeps color and transparency through the finished clip', async () => {
    const started = await files.begin(clip);
    if (!('job' in started)) throw new Error('expected a job');
    const frame = new Uint8Array(64 * 32 * 4);
    // Left half: orange at half strength. Right half: fully clear.
    for (let i = 0; i < 64 * 32; i += 1) frame.set(i % 64 < 32 ? [230, 120, 40, 128] : [230, 120, 40, 0], i * 4);
    await expect(files.frame(started.job, new Uint8Array(5))).rejects.toThrow('Invalid frame');
    for (let i = 0; i < 3; i += 1) await files.frame(started.job, frame);
    const path = await files.finish(started.job);
    expect(existsSync(path)).toBe(true);
    const info = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_name,pix_fmt,color_space,nb_read_frames', '-of', 'csv=p=0', path]).toString();
    expect(info).toMatch(/prores,yuva444p1[02]le,bt709,3/);
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'scale=in_color_matrix=bt709,format=rgba', '-frames:v', '1', '-f', 'rawvideo', '-']);
    const at = (x: number): number[] => [...raw.subarray((16 * 64 + x) * 4, (16 * 64 + x) * 4 + 4)];
    [230, 120, 40, 128].forEach((value, i) => expect(Math.abs(at(12)[i]! - value)).toBeLessThanOrEqual(4));
    expect(at(52)[3]).toBeLessThanOrEqual(1);
    expect(await files.begin(clip)).toEqual({ path });
  });

  it.runIf(hasFfmpeg)('puts looks, overlays, transitions and sounds on a clip without touching it', async () => {
    const source = join(base, 'my clip.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x204080:s=64x32:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=out_color_matrix=bt709', source]);
    const before = readFileSync(source);
    const pixel = (path: string, at: number): number[] => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-i', path, '-vf', 'scale=in_color_matrix=bt709,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', '-']).subarray((16 * 64 + 12) * 3, (16 * 64 + 12) * 3 + 3)];
    const near = (actual: number[], expected: number[]): void => expected.forEach((value, i) => expect(Math.abs(actual[i]! - value)).toBeLessThanOrEqual(6));
    near(pixel(source, 0.2), [32, 64, 128]);

    const started = await files.begin(clip);
    if (!('job' in started)) throw new Error('expected a job');
    const red = new Uint8Array(64 * 32 * 4).map((_v, i) => [255, 0, 0, 255][i % 4]!);
    for (let i = 0; i < 3; i += 1) await files.frame(started.job, red);
    const effect = await files.finish(started.job);
    const shape = { effect, width: 64, height: 32 };

    const once = await files.apply({ ...shape, kind: 'transitions', start: 0.5 }, 'my clip.mp4', { path: source });
    expect(once).toBe(join(base, 'library', 'Finished', 'my clip - Ink.mp4'));
    near(pixel(once, 0.2), [32, 64, 128]);
    near(pixel(once, 0.53), [255, 0, 0]);
    near(pixel(once, 0.8), [32, 64, 128]);

    const always = await files.apply({ ...shape, kind: 'overlays', start: 0 }, 'my clip.mp4', { bytes: new Uint8Array(before) });
    near(pixel(always, 0.9), [255, 0, 0]);
    expect(always).toContain('Ink 2.mp4');

    const swap = ['LUT_3D_SIZE 2', '0 0 0', '0 0 1', '0 1 0', '0 1 1', '1 0 0', '1 0 1', '1 1 0', '1 1 1'].join('\n');
    const cube = await files.write({ ...sound, kind: 'looks', format: 'cube' }, new TextEncoder().encode(swap));
    near(pixel(await files.apply({ ...shape, effect: cube, kind: 'looks', start: 0 }, 'my clip.mp4', { path: source }), 0.5), [128, 64, 32]);

    const wav = join(base, 'tone.wav');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.2:r=48000', wav]);
    const tone = await files.write({ ...sound, name: 'Tone' }, new Uint8Array(readFileSync(wav)));
    const loud = await files.apply({ ...shape, effect: tone, kind: 'sounds', start: 0.5 }, 'my clip.mp4', { path: source });
    const info = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', loud]).toString();
    expect(info).toMatch(/video,1\.0/);
    expect(info).toMatch(/audio,(1\.0|0\.9)/);
    // The clip had no sound of its own; adding to one that does has to keep both.
    const both = await files.apply({ ...shape, effect: tone, kind: 'sounds', start: 0 }, 'loud.mp4', { path: loud });
    const level = (at: number): number => {
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-t', '0.1', '-i', both, '-ac', '1', '-f', 's16le', '-']);
      let peak = 0;
      for (let i = 0; i + 1 < raw.length; i += 2) peak = Math.max(peak, Math.abs(raw.readInt16LE(i)));
      return peak;
    };
    expect(level(0.05)).toBeGreaterThan(1000);
    expect(level(0.35)).toBeLessThan(200);
    expect(level(0.55)).toBeGreaterThan(1000);

    expect(readFileSync(source).equals(before)).toBe(true);
    await expect(files.apply({ ...shape, effect: source, kind: 'looks', start: 0 }, 'x.mp4', { path: source })).rejects.toThrow('Not an effect file');
    await expect(files.apply({ ...shape, kind: 'overlays', start: 0 }, 'x', { path: join(base, 'notes.txt') })).rejects.toThrow('cannot be opened');
  }, 30_000);

  it.runIf(hasFfmpeg)('leaves nothing behind when a render is cancelled or cut short', async () => {
    const first = await files.begin(clip);
    if (!('job' in first)) throw new Error('expected a job');
    await files.frame(first.job, new Uint8Array(64 * 32 * 4));
    await expect(files.finish(first.job)).rejects.toThrow('ended early');
    const second = await files.begin(clip);
    if ('job' in second) await files.cancel(second.job);
    expect(readdirSync(join(base, 'library', 'Transitions'))).toEqual([]);
  });
});
