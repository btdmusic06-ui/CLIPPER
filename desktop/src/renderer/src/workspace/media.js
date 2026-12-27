import { uid, clamp, sequence, lane, clock, finish, gainAt, rampAt } from './model.js';
import { imageFor, prepareImage, clearFrames } from './engine.js';
import { selectBestExportMime } from './exportConfig.js';
export const recordType = (resolution = '1080p') => {
  if (
    !globalThis.MediaRecorder?.isTypeSupported ||
    !globalThis.AudioContext ||
    !globalThis.HTMLCanvasElement?.prototype.captureStream
  )
    return null;
  return selectBestExportMime(resolution);
};
const once = (el, name, ms = 12000, signal) =>
  new Promise((resolve, reject) => {
    const done = (ok) => {
      clearTimeout(timer);
      el.removeEventListener(name, success);
      el.removeEventListener('error', fail);
      signal?.removeEventListener('abort', fail);
      ok ? resolve() : reject(new Error('Media format could not be read'));
    };
    const success = () => done(true),
      fail = () => done(false),
      timer = setTimeout(fail, ms);
    el.addEventListener(name, success);
    el.addEventListener('error', fail);
    signal?.addEventListener('abort', fail, { once: true });
    if (signal?.aborted) fail();
  });
export async function inspectFile(file) {
  const fallback = /\.(jpe?g|png|avif|gif|webp|bmp)$/i.test(file.name)
    ? 'image'
    : /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i.test(file.name)
      ? 'audio'
      : /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)
        ? 'video'
        : '';
  const type = file.type.split('/')[0],
    kind = ['image', 'video', 'audio'].includes(type) ? type : fallback;
  const src = URL.createObjectURL(file),
    asset = { id: uid('file'), name: file.name.replace(/\.[^.]+$/, ''), kind, src, duration: 4.8, custom: true };
  let el;
  try {
    if (kind === 'image') {
      const image = new Image();
      image.src = src;
      await image.decode();
      asset.thumb = src;
      asset.width = image.width;
      asset.height = image.height;
    } else if (['video', 'audio'].includes(kind)) {
      el = document.createElement(kind);
      el.preload = 'auto';
      el.muted = true;
      el.playsInline = true;
      const ready = once(el, 'loadeddata');
      el.src = src;
      await ready;
      if (!Number.isFinite(el.duration)) {
        const end = once(el, 'durationchange', 3500);
        el.currentTime = 1e9;
        await end;
      }
      if (!Number.isFinite(el.duration) || el.duration < 0.15) throw new Error('Can’t determine the clip length');
      asset.duration = el.duration;
      if (kind === 'video') {
        if (!el.videoWidth || !el.videoHeight) throw Error('No video frames');
        asset.width = el.videoWidth;
        asset.height = el.videoHeight;
        const thumb = document.createElement('canvas');
        thumb.width = 384;
        thumb.height = clamp(Math.round((384 * el.videoHeight) / el.videoWidth), 16, 780);
        const seek = once(el, 'seeked', 4000);
        el.currentTime = Math.min(0.35, el.duration * 0.3);
        await seek.catch(() => {});
        thumb.getContext('2d').drawImage(el, 0, 0, thumb.width, thumb.height);
        asset.thumb = thumb.toDataURL('image/jpeg', 0.84);
      }
    } else throw new Error('Choose an image, video or audio file');
    return asset;
  } catch (err) {
    URL.revokeObjectURL(src);
    throw err;
  } finally {
    if (el) {
      el.removeAttribute('src');
      el.load();
    }
  }
}
export async function audioPeaks(file) {
  if (file.size > 36 * 1024 * 1024) return;
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const decoded = await ctx.decodeAudioData(await file.arrayBuffer()),
    d = decoded.getChannelData(0);
  const count = 1400,
    step = Math.max(1, Math.floor(d.length / count));
  const peaks = Array.from({ length: count }, (_, i) => {
    let m = 0;
    for (let j = i * step; j < Math.min((i + 1) * step, d.length); j += 2) m = Math.max(m, Math.abs(d[j]));
    return m;
  });
  const max = Math.max(0.001, ...peaks);
  return peaks.map((x) => Math.round((x / max) * 94));
}
function mediaPosition(c, a, t) {
  const wanted = Math.max(0, clock(c, t));
  if ((c.group || c.loop) && a.duration > 0 && a.duration < c.in + c.span - 0.05) return wanted % a.duration;
  return clamp(wanted, c.in, Math.max(c.in, Math.min(a.duration, c.in + c.span) - 0.035));
}
export class Mixer {
  constructor(refresh, error) {
    this.players = new Map();
    this.refresh = refresh;
    this.error = error;
  }
  prime() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.capture = this.ctx.createMediaStreamDestination();
      this.master.connect(this.capture);
      this.output = this.ctx.createGain();
      this.master.connect(this.output).connect(this.ctx.destination);
      this.master.gain.value = 1;
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => this.error('Click Play to allow sound.'));
    for (const entry of this.players.values()) this.connect(entry);
  }
  primeCapture() {
    // A paused or image-only timeline has no active media input. Keep the
    // recording audio track clocked with exact zero-valued samples, without
    // routing sound to the speakers or altering the source mix.
    this.prime();
    const silence = this.ctx.createConstantSource();
    silence.offset.value = 0;
    silence.connect(this.capture);
    silence.start();
    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      try { silence.stop(); } catch {}
      silence.disconnect();
    };
  }
  connect(entry) {
    if (entry.source || !this.ctx) return;
    const a = this.ctx,
      source = a.createMediaElementSource(entry.el),
      gain = a.createGain();
    const eq = a.createBiquadFilter(),
      noise = a.createBiquadFilter(),
      tone = a.createBiquadFilter();
    eq.type = 'peaking';
    eq.frequency.value = 2700;
    eq.Q.value = 0.85;
    noise.type = 'highpass';
    noise.frequency.value = 12;
    tone.type = 'lowpass';
    tone.frequency.value = 21000;
    gain.gain.value = 0;
    source.connect(noise).connect(eq).connect(tone).connect(gain).connect(this.master);
    Object.assign(entry, { source, gain, eq, noise, tone });
  }
  ensure(c, a) {
    let v = this.players.get(c.id);
    if (v && v.src !== a.src) {
      this.drop(c.id);
      v = null;
    }
    if (!v) {
      const el = document.createElement(a.kind === 'video' ? 'video' : 'audio');
      el.playsInline = true;
      el.preload = 'auto';
      el.src = a.src;
      el.onloadeddata = el.onseeked = () => this.refresh();
      el.onerror = () => {
        v.failed = true;
        this.error('Playback unavailable for ' + a.name);
      };
      v = { el, src: a.src };
      this.players.set(c.id, v);
      this.connect(v);
    }
    return v;
  }
  drop(id) {
    const v = this.players.get(id);
    if (!v) return;
    v.el.pause();
    v.el.onloadeddata = v.el.onseeked = v.el.onerror = null;
    v.el.removeAttribute('src');
    v.el.load();
    for (const node of ['source', 'gain', 'noise', 'tone', 'eq']) v[node]?.disconnect();
    this.players.delete(id);
  }
  async prepare(p, assets, signal) {
    if (this.ctx.state !== 'running') await this.ctx.resume();
    // On a cold audio graph the capture track starts after its first render blocks.
    // Prime the silent destination before starting the video recorder.
    const warmup = 150 - this.ctx.currentTime * 1000;
    if (warmup > 0) await new Promise((resolve) => setTimeout(resolve, warmup));
    const files = [...sequence(p), ...p.layers].filter((c) => c.asset && !p.hidden[lane(c)]);
    for (const c of files) {
      signal.throwIfAborted();
      const asset = assets[c.asset];
      if (!asset || asset.missing) throw Error('Missing media. Relink or remove it before exporting.');
      if (asset.kind === 'image') {
        await prepareImage(asset.src);
        continue;
      }
      const v = this.ensure(c, asset),
        { el } = v;
      v.failed = false;
      if (el.error) throw Error('Unable to decode ' + asset.name);
      if (el.seeking) await once(el, 'seeked', 12000, signal);
      if (el.readyState < 2) await once(el, 'loadeddata', 20000, signal);
      const start = mediaPosition(c, asset, c.start);
      if (Math.abs(el.currentTime - start) > 0.001) {
        const sought = once(el, 'seeked', 12000, signal);
        el.currentTime = start;
        await sought;
      }
    }
  }
  sync(p, assets, t, playing, muted, recording = false) {
    playing = playing && !document.hidden;
    const active = new Set();
    if (this.output) this.output.gain.value = muted ? 0 : 1;
    for (const c of [...sequence(p), ...p.layers]) {
      const a = assets[c.asset];
      if (!a || a.missing || p.hidden[lane(c)] || t < c.start - 1.6 || t >= finish(c) + 0.3) continue;
      if (a.kind === 'image') {
        imageFor(a.src);
        continue;
      }
      const v = this.ensure(c, a),
        el = v.el,
        now = playing && t >= c.start && t < finish(c);
      active.add(c.id);
      const factor = c.points ? rampAt(c.points, ((t - c.start) * c.speed) / c.span) : 1;
      el.preservesPitch = c.pitch !== false;
      const mean =
        c.points?.length > 1
          ? c.points.reduce((sum, n, i) => sum + (i === 0 || i === c.points.length - 1 ? n * 0.5 : n), 0) /
            (c.points.length - 1)
          : 1;
      const rate = clamp((c.speed * factor) / mean, 0.1, 8);
      if (Math.abs(el.playbackRate - rate) > 0.001) el.playbackRate = rate;
      const srcTime = mediaPosition(c, a, t),
        loop = c.loop || (c.group && a.duration < c.in + c.span - 0.05);
      const outside = !loop && (el.currentTime < c.in - 0.001 || el.currentTime >= c.in + c.span);
      if (
        el.readyState >= 1 &&
        !el.seeking &&
        (outside || Math.abs(el.currentTime - srcTime) > (now ? 0.12 * Math.max(rate, 1) : 0.002))
      )
        el.currentTime = srcTime;
      v.ready = el.readyState >= 2 && !el.seeking && !el.error;
      if (recording && now) {
        v.stall = v.ready ? null : (v.stall ?? performance.now());
        if (v.failed || (v.stall && performance.now() - v.stall > 300))
          throw Error('Could not play ' + a.name + ' during recording. Retry or replace the file.');
      } else v.stall = null;
      if (v.gain) {
        const heard = !now || !v.ready || c.kind === 'overlay' || c.detached ? 0 : gainAt(c, t);
        const at = this.ctx.currentTime,
          gain = v.gain.gain;
        gain.cancelScheduledValues(at);
        gain.setValueAtTime(heard, at);
        // Stop sound at the trim even if the next animation frame is delayed.
        if (heard)
          gain.setValueAtTime(
            0,
            at + Math.min(finish(c) - t, loop ? Infinity : Math.max(0, (c.in + c.span - el.currentTime) / rate)),
          );
        const deep = c.voice === 'Deep',
          high = c.voice === 'High';
        v.eq.frequency.value = deep ? 160 : high ? 4100 : 2700;
        v.eq.gain.value = (c.enhance || 0) / 9 + (deep || high ? 7 : 0);
        v.noise.frequency.value = c.voice === 'Radio' ? 520 : high ? 280 : c.noise ? 135 : 10;
        v.tone.frequency.value = c.voice === 'Radio' ? 2900 : deep ? 4200 : c.noise ? 9400 : 21000;
      }
      if (now && v.ready && el.paused && !el.ended && !v.pending && !v.failed) {
        v.pending = true;
        el.play()
          .catch((err) => {
            if (err.name !== 'AbortError') {
              v.failed = true;
              this.error('Press Play to retry ' + a.name);
            }
          })
          .finally(() => {
            v.pending = false;
          });
      } else if (!now && !el.paused) el.pause();
    }
    for (const [id, v] of this.players)
      if (!active.has(id)) {
        if (!v.el.paused) v.el.pause();
        if (!p.clips.some((c) => c.id === id) && !p.layers.some((c) => c.id === id)) this.drop(id);
      }
  }
  pause() {
    for (const v of this.players.values()) {
      if (v.gain) v.gain.gain.cancelScheduledValues(0).setValueAtTime(0, this.ctx.currentTime);
      v.el.pause();
      v.failed = false;
    }
  }
  dispose() {
    for (const id of this.players.keys()) this.drop(id);
    this.capture?.stream.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    clearFrames();
  }
}
