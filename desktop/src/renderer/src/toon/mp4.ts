/** A small MP4 writer for H.264 video with AAC or Opus sound. */
export interface Chunk {
  data: Uint8Array;
  key: boolean;
}
export interface VideoTrack {
  width: number;
  height: number;
  fps: number;
  /** The avcC record from the encoder. */
  config: Uint8Array;
  chunks: readonly Chunk[];
}
export interface AudioTrack {
  codec: 'aac' | 'opus';
  rate: number;
  channels: number;
  config: Uint8Array;
  chunks: readonly Uint8Array[];
  /** Samples in each chunk. */
  frame: number;
  /** Silent samples the encoder adds at the start. */
  skip: number;
  /** Samples that should be heard. */
  length: number;
}

const text = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u8 = (...v: number[]): Uint8Array => Uint8Array.from(v);
const u16 = (...v: number[]): Uint8Array => Uint8Array.from(v.flatMap((n) => [(n >>> 8) & 255, n & 255]));
const u32 = (...v: number[]): Uint8Array => {
  const out = new Uint8Array(v.length * 4);
  const view = new DataView(out.buffer);
  v.forEach((n, i) => view.setUint32(i * 4, n >>> 0));
  return out;
};
function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const box = (name: string, ...parts: Uint8Array[]): Uint8Array => {
  const body = join(parts);
  return join([u32(body.length + 8), text(name), body]);
};
const full = (name: string, flags: number, ...parts: Uint8Array[]): Uint8Array => box(name, u32(flags), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const table32 = (values: readonly number[]): Uint8Array => join([u32(values.length), u32s(values)]);
function u32s(values: readonly number[]): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((n, i) => view.setUint32(i * 4, n >>> 0));
  return out;
}

interface Track {
  id: number;
  scale: number;
  media: number;
  sizes: number[];
  delta: number;
  keys: number[] | null;
  offsets: number[];
  perChunk: number[];
  entry: Uint8Array;
  video?: { width: number; height: number };
  skip: number;
  length: number;
}
const MOVIE = 1000;

function trak(t: Track): Uint8Array {
  const movie = Math.round((t.length / t.scale) * MOVIE);
  const groups: number[] = [];
  t.perChunk.forEach((n, i) => {
    if (n !== t.perChunk[i - 1]) groups.push(i + 1, n, 1);
  });
  const stbl = box(
    'stbl',
    full('stsd', 0, u32(1), t.entry),
    full('stts', 0, u32(1, t.sizes.length, t.delta)),
    ...(t.keys ? [full('stss', 0, table32(t.keys))] : []),
    full('stsc', 0, u32(groups.length / 3), u32s(groups)),
    full('stsz', 0, u32(0, t.sizes.length), u32s(t.sizes)),
    full('stco', 0, table32(t.offsets)),
  );
  return box(
    'trak',
    full('tkhd', 3, u32(0, 0, t.id, 0, movie, 0, 0), u16(0, 0, t.video ? 0 : 0x100, 0), MATRIX, u32((t.video?.width ?? 0) * 65536, (t.video?.height ?? 0) * 65536)),
    // Starts after the encoder's silence, so sound and picture line up.
    box('edts', full('elst', 0, u32(1, movie, t.skip, 0x10000))),
    box(
      'mdia',
      full('mdhd', 0, u32(0, 0, t.scale, t.media), u16(0x55c4, 0)),
      full('hdlr', 0, u32(0), text(t.video ? 'vide' : 'soun'), u32(0, 0, 0), text('CLIPEX\0')),
      box('minf', t.video ? full('vmhd', 1, u16(0, 0, 0, 0)) : full('smhd', 0, u16(0, 0)), box('dinf', full('dref', 0, u32(1), full('url ', 1))), stbl),
    ),
  );
}

export function writeMp4(video: VideoTrack, audio: AudioTrack | null): Blob {
  if (!video.chunks.length) throw new Error('There is no video to save.');
  if (!video.chunks[0]!.key) throw new Error('The video does not start with a full picture.');
  const scale = 90_000;
  const delta = Math.round(scale / video.fps);
  const visual = box(
    'avc1',
    u8(0, 0, 0, 0, 0, 0), u16(1), new Uint8Array(16), u16(video.width, video.height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
    box('avcC', video.config),
    box('colr', text('nclx'), u16(1, 1, 1), u8(0)),
    box('pasp', u32(1, 1)),
  );
  const v: Track = { id: 1, scale, media: video.chunks.length * delta, sizes: video.chunks.map((c) => c.data.length), delta, keys: video.chunks.flatMap((c, i) => (c.key ? [i + 1] : [])), offsets: [], perChunk: [], entry: visual, video, skip: 0, length: video.chunks.length * delta };
  let a: Track | null = null;
  if (audio?.chunks.length) {
    const size = (n: number): Uint8Array => u8(0x80, 0x80, 0x80, n);
    const head = [u8(0, 0, 0, 0, 0, 0), u16(1), new Uint8Array(8), u16(audio.channels, 16, 0, 0), u32(audio.rate * 65536)];
    const n = audio.config.length;
    const entry = audio.codec === 'aac'
      ? box('mp4a', ...head, full('esds', 0, u8(3), size(n + 32), u16(1), u8(0), u8(4), size(n + 18), u8(0x40, 0x15, 0, 0, 0), u32(256_000, 192_000), u8(5), size(n), audio.config, u8(6), size(1), u8(2)))
      : box('Opus', ...head, box('dOps', u8(0, audio.channels), u16(audio.skip), u32(audio.rate), u16(0), u8(0)));
    a = { id: 2, scale: audio.rate, media: audio.chunks.length * audio.frame, sizes: audio.chunks.map((c) => c.length), delta: audio.frame, keys: null, offsets: [], perChunk: [], entry, skip: audio.skip, length: audio.length };
  }

  // Half-second runs of picture and sound, side by side, so players can stream it.
  const order: Uint8Array[] = [];
  let vi = 0;
  let ai = 0;
  const run = Math.max(1, Math.round(video.fps / 2));
  const place = (t: Track, chunks: Uint8Array[]): void => {
    if (!chunks.length) return;
    t.offsets.push(order.reduce((n, p) => n + p.length, 0));
    t.perChunk.push(chunks.length);
    order.push(join(chunks));
  };
  while (vi < video.chunks.length || (a && ai < audio!.chunks.length)) {
    place(v, video.chunks.slice(vi, vi + run).map((c) => c.data));
    vi += run;
    if (a) {
      const until = vi >= video.chunks.length ? audio!.chunks.length : Math.ceil(((vi / video.fps) * audio!.rate + audio!.skip) / audio!.frame);
      place(a, audio!.chunks.slice(ai, until) as Uint8Array[]);
      ai = Math.max(ai, until);
    }
  }
  const type = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'));
  const build = (): Uint8Array => {
    const seconds = Math.max(v.length / v.scale, a ? a.length / a.scale : 0);
    return box('moov', full('mvhd', 0, u32(0, 0, MOVIE, Math.round(seconds * MOVIE), 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, a ? 3 : 2)), trak(v), ...(a ? [trak(a)] : []));
  };
  const start = type.length + build().length + 8;
  for (const t of [v, a]) if (t) t.offsets = t.offsets.map((o) => o + start);
  const size = order.reduce((n, p) => n + p.length, 8);
  if (size + start > 0xffff_ffff) throw new Error('This video is too large for one MP4 file.');
  return new Blob([type, build(), u32(size), text('mdat'), ...order] as BlobPart[], { type: 'video/mp4' });
}
