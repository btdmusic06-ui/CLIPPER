import { clamp, num, type Params } from './types';

export const SAMPLE_RATE = 48_000;
const TAU = Math.PI * 2;

export interface Sound {
  left: Float32Array;
  right: Float32Array;
}

/** Repeatable random numbers, so the same settings always make the same file. */
function randomizer(seed: number): () => number {
  let state = (Math.floor(seed * 7919) ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two-pole filter that can sweep while it runs. */
function filter(): (input: number, hz: number, q: number) => { low: number; band: number; high: number } {
  let s1 = 0;
  let s2 = 0;
  return (input, hz, q) => {
    const g = Math.tan((Math.PI * clamp(hz, 20, 20_000)) / SAMPLE_RATE);
    const k = 1 / q;
    const a = 1 / (1 + g * (g + k));
    const high = (input - (g + k) * s1 - s2) * a;
    const band = g * high + s1;
    const low = g * band + s2;
    s1 = g * high + band;
    s2 = g * band + low;
    return { low, band, high };
  };
}

interface Ctx {
  /** Seconds since the start, and position 0-1. */
  t: number;
  x: number;
  /** Pitch multiplier from the pitch setting, and brightness 0-1. */
  pitch: number;
  tone: number;
  noise: () => number;
  /** Running phase of a steady or sweeping oscillator. */
  osc: (id: number, hz: number) => number;
  filt: (id: number, input: number, hz: number, q: number) => { low: number; band: number; high: number };
  random: readonly number[];
}

/** Each program returns one stereo sample. */
type Program = (c: Ctx) => [number, number];
const mono = (v: number): [number, number] => [v, v];
const decay = (t: number, rate: number): number => (t < 0 ? 0 : Math.exp(-t * rate));
const attack = (t: number, seconds: number): number => clamp(t / seconds);
const saw = (phase: number): number => ((phase / TAU) % 1) * 2 - 1;

const PROGRAMS: Record<string, Program> = {
  whoosh: ({ x, pitch, tone, noise, filt }) => {
    const bell = Math.sin(Math.PI * x ** 0.8) ** 2.4;
    const hz = (260 + 2600 * tone) * pitch * (0.35 + 1.5 * bell);
    const l = filt(0, noise(), hz, 1.5).band;
    const r = filt(1, noise(), hz * 1.07, 1.5).band;
    const pan = x * 1.4 - 0.7;
    return [l * bell * (1 - pan * 0.6), r * bell * (1 + pan * 0.6)];
  },
  swish: ({ x, pitch, tone, noise, filt }) => {
    const env = attack(x, 0.25) * (1 - x) ** 2.2;
    const hz = (1800 + 5200 * tone) * pitch * (1.3 - 0.7 * x);
    return [filt(0, noise(), hz, 2.2).band * env, filt(1, noise(), hz * 1.1, 2.2).band * env];
  },
  impact: ({ t, pitch, tone, noise, osc, filt }) => {
    const body = Math.sin(osc(0, (46 + 150 * decay(t, 24)) * pitch)) * decay(t, 3.6);
    const crack = filt(0, noise(), 700 + 5200 * tone, 0.7).low * decay(t, 30);
    const tail = filt(1, noise(), 190 + 500 * tone, 0.8).low * decay(t, 3.2) * 0.8;
    const tailR = filt(2, noise(), 210 + 500 * tone, 0.8).low * decay(t, 3) * 0.8;
    const hit = Math.tanh((body * 1.5 + crack) * 1.4);
    return [hit + tail, hit + tailR];
  },
  sub: ({ t, x, pitch, osc }) => mono(Math.sin(osc(0, (30 + 62 * (1 - x) ** 2) * pitch)) * attack(t, 0.01) * (1 - x) ** 1.3),
  riser: ({ x, pitch, tone, noise, osc, filt }) => {
    const env = x ** 2 * clamp((1 - x) * 60);
    const hz = 110 * pitch * 2 ** (x * 3);
    const tones = saw(osc(0, hz)) + saw(osc(1, hz * 1.008)) + saw(osc(2, hz * 1.498)) * 0.5;
    const cutoff = 260 + 7000 * tone * x ** 1.5;
    const air = filt(2, noise(), 900 + 6000 * x, 1.2).band;
    return [(filt(0, tones, cutoff, 1).low * 0.35 + air * 0.7) * env, (filt(1, tones, cutoff * 1.1, 1).low * 0.35 + air * 0.6) * env];
  },
  downer: ({ t, x, pitch, tone, noise, osc, filt }) => {
    const hz = 520 * pitch * 2 ** (-x * 3.4);
    const tones = saw(osc(0, hz)) + saw(osc(1, hz * 1.011));
    const v = filt(0, tones, 300 + 5000 * tone * (1 - x), 1.1).low * 0.5 + filt(1, noise(), 500 + 2500 * (1 - x), 1).band * 0.35;
    return mono(v * attack(t, 0.01) * (1 - x) ** 1.5);
  },
  click: ({ t, pitch, tone, noise, osc, filt }) =>
    mono(filt(0, noise(), (1500 + 5000 * tone) * pitch, 2.4).band * decay(t, 230) + Math.sin(osc(0, 1500 * pitch)) * decay(t, 190) * 0.5),
  key: ({ t, pitch, tone, noise, osc, filt }) => {
    const press = decay(t, 170);
    const release = decay(t - 0.075, 210) * 0.45;
    return mono(filt(0, noise(), (900 + 3600 * tone) * pitch, 1.8).band * (press + release) + Math.sin(osc(0, 190 * pitch)) * press * 0.4);
  },
  pop: ({ t, pitch, osc }) => mono(Math.sin(osc(0, (300 + 900 * (1 - decay(t, 42))) * pitch)) * attack(t, 0.002) * decay(t, 34)),
  ding: ({ t, pitch, tone, osc }) => {
    const partial = (id: number, ratio: number, level: number, rate: number): number => Math.sin(osc(id, 880 * pitch * ratio)) * level * decay(t, rate);
    const v = partial(0, 1, 1, 3.4) + partial(1, 2.756, 0.45 * tone + 0.1, 6) + partial(2, 5.404, 0.3 * tone, 11);
    return [v * attack(t, 0.002), (v + partial(3, 1.003, 0.4, 3.2)) * attack(t, 0.002) * 0.85];
  },
  chime: ({ t, pitch, tone, osc }) => {
    const note = (id: number, start: number, ratio: number): number =>
      t < start ? 0 : (Math.sin(osc(id, 660 * pitch * ratio)) + 0.3 * tone * Math.sin(osc(id + 4, 1320 * pitch * ratio))) * attack(t - start, 0.004) * decay(t - start, 5);
    const a = note(0, 0, 1);
    const b = note(1, 0.13, 1.5);
    return [a + b * 0.7, a * 0.7 + b];
  },
  buzz: ({ t, x, pitch, tone, osc, filt }) => {
    const gate = t % 0.24 < 0.17 ? 1 : 0;
    const v = Math.sign(Math.sin(osc(0, 132 * pitch))) + Math.sign(Math.sin(osc(1, 140 * pitch))) * 0.7;
    return mono(filt(0, v * gate, 500 + 3500 * tone, 0.8).low * clamp((1 - x) * 20));
  },
  glitch: ({ t, x, pitch, tone, noise, osc, filt, random }) => {
    const step = Math.floor(t * 28);
    const pick = random[step % random.length]!;
    const next = random[(step * 7 + 3) % random.length]!;
    const gate = pick > 0.28 ? 1 : 0;
    const beep = Math.sign(Math.sin(osc(0, (120 + 2600 * next * next) * pitch)));
    const v = (pick > 0.66 ? filt(0, noise(), 1500 + 6000 * tone, 1.6).band * 1.6 : beep * 0.55) * gate * clamp((1 - x) * 12);
    return next > 0.5 ? [v, v * 0.4] : [v * 0.4, v];
  },
  shutter: ({ t, pitch, tone, noise, osc, filt }) => {
    const snap = decay(t, 95) + decay(t - 0.085, 75) * 0.85;
    return mono(filt(0, noise(), (1400 + 4200 * tone) * pitch, 1.3).band * snap + Math.sin(osc(0, 140 * pitch)) * snap * 0.35);
  },
  laser: ({ t, x, pitch, tone, osc, filt }) => mono(filt(0, saw(osc(0, (180 + 2700 * decay(t, 11)) * pitch)), 900 + 9000 * tone, 1.6).low * (1 - x) ** 1.4 * attack(t, 0.002)),
  coin: ({ t, pitch, tone, osc }) => {
    const wave = Math.sin(osc(0, (t < 0.075 ? 988 : 1319) * pitch));
    return mono((Math.sign(wave) * (0.25 + 0.4 * tone) + wave * 0.5) * decay(Math.max(0, t - 0.075), 6));
  },
  heartbeat: ({ t, pitch, osc }) => {
    const beat = t % 0.95;
    const thump = (at: number, level: number): number => attack(beat - at, 0.008) * decay(beat - at, 17) * level;
    return mono(Math.tanh(Math.sin(osc(0, (52 + 34 * decay(beat % 0.24, 38)) * pitch)) * (thump(0, 1.5) + thump(0.24, 1.1))));
  },
  clock: ({ t, pitch, tone, noise, osc, filt }) => {
    const second = Math.floor(t * 2);
    const at = t - second / 2;
    const up = second % 2 ? 0.82 : 1;
    return mono(filt(0, noise(), (2100 + 3000 * tone) * pitch * up, 5).band * decay(at, 130) + Math.sin(osc(0, 1700 * pitch * up)) * decay(at, 120) * 0.35);
  },
  rain: ({ pitch, tone, noise, filt }) => {
    const drop = (id: number): number => (noise() > 0.9985 ? noise() * 5 : 0) + filt(id + 4, noise(), 600 * pitch, 0.6).high * 0.32;
    const hz = (2600 + 7000 * tone) * pitch;
    return [filt(0, drop(0), hz, 0.7).low, filt(1, drop(1), hz, 0.7).low];
  },
  wind: ({ x, pitch, tone, noise, filt }) => {
    const gust = 0.55 + 0.3 * Math.sin(TAU * x * 2) + 0.15 * Math.sin(TAU * x * 5 + 1);
    const hz = (220 + 700 * tone) * pitch * (0.6 + gust * 0.9);
    return [filt(0, noise(), hz, 2.2).band * gust, filt(1, noise(), hz * 1.12, 2.2).band * (1.25 - gust * 0.6)];
  },
  vinyl: ({ tone, noise, filt }) => {
    const crackle = (id: number): number => filt(id, noise() > 0.9992 ? noise() * 14 : 0, 2600 + 4000 * tone, 0.9).band + filt(id + 2, noise(), 900, 0.6).low * 0.035;
    return [crackle(0), crackle(1)];
  },
  hum: ({ pitch, tone, noise, osc, filt }) => {
    const v = Math.sin(osc(0, 60 * pitch)) * 0.6 + Math.sin(osc(1, 120 * pitch)) * 0.3 + Math.sin(osc(2, 180 * pitch)) * 0.12 * tone;
    return [v + filt(0, noise(), 420, 0.7).low * 0.3, v + filt(1, noise(), 440, 0.7).low * 0.3];
  },
  'fabric-sweep': ({ x, pitch, tone, noise, filt }) => {
    const env = Math.sin(Math.PI * x) ** 1.7;
    const h = (320 + 2100 * tone) * pitch * (1.1 + .6 * env);
    const l = filt(0, noise(), h, 0.9).band + filt(1, noise(), h * .38, 0.7).low * .32;
    const r = filt(2, noise(), h * 1.04, 0.9).band + filt(3, noise(), h * .32, .7).low * .32;
    return [l * env * (1.1 - .3*x), r * env * (.8 + .3*x)];
  },
  'metal-latch': ({ t, pitch, tone, noise, osc, filt }) => {
    const strike = decay(t, 90) + .64 * decay(t - .105, 120);
    const ring = Math.sin(osc(0, 713*pitch)) * decay(t, 22) + Math.sin(osc(1, 1421*pitch)) * decay(t, 37) * .32;
    return mono(filt(0, noise(), (1200+6000*tone)*pitch, 2).band * strike + ring * .32);
  },
  'air-release': ({ t, x, pitch, tone, noise, filt }) => {
    const env = attack(t,.025) * (1-x) ** 2.4;
    const cut = (1300+7000*tone) * pitch * (.25+.75*(1-x));
    return [filt(0,noise(),cut,.9).band*env,filt(1,noise(),cut*1.14,.9).band*env];
  },
  'finger-snap': ({ t, pitch, tone, noise, filt }) => {
    const snap=attack(t,.0018)*decay(t,140);
    const slap=decay(t-.006,100)*.3;
    const n=noise();
    const dry=filt(0,n,(2200+5000*tone)*pitch,1.3).band;
    return mono((dry*1.4+filt(1,n,590*pitch,.7).low*.55)*snap+dry*slap);
  },
  'glass-tap': ({ t, pitch, tone, noise, osc, filt }) => {
    const click=filt(0,noise(),(2600+6500*tone)*pitch,1.6).band*decay(t,190)*.4;
    const ring=Math.sin(osc(0,1873*pitch))*decay(t,13)+Math.sin(osc(1,2527*pitch))*decay(t,20)*.4+
      Math.sin(osc(2,3979*pitch))*decay(t,42)*.2;
    return mono((ring*.7+click)*attack(t,.001));
  },
  'reel-advance': ({ t, x, pitch, tone, noise, filt }) => {
    const pulsed=t*(13+5*x); const phase=pulsed-Math.floor(pulsed);
    const ratchet=Math.exp(-phase*15)*attack(phase,.035)*(1-x)**1.4;
    const mechanical=filt(0,noise(),(750+3500*tone)*pitch,1.6).band;
    return [mechanical*ratchet,filt(1,noise(),(850+3800*tone)*pitch,1.4).band*ratchet*.82];
  },
  'paper-crumple': ({ t, x, pitch, tone, noise, filt, random }) => {
    const k=Math.floor(t*22); const local=t-k/22; const p=random[k%random.length]!;
    const env=Math.sin(Math.PI*x)*(.16+.84*p)*decay(local,25+65*p);
    const h=(1000+5800*tone)*pitch*(.6+.7*p); const n=noise();
    return [filt(0,n,h,1.6).band*env,filt(1,noise(),h*.82,1.4).band*env];
  },
  'water-drop': ({ t, pitch, tone, noise, osc, filt }) => {
    const body=Math.sin(osc(0,(810+420*decay(t,25))*pitch))*attack(t,.002)*decay(t,18);
    const splash=filt(0,noise(),(1600+5400*tone)*pitch,1.3).band*decay(t-.012,75);
    return [body*.65+splash*.48,body*.65+splash*.37];
  },

};

export const SOUND_ENGINES = Object.keys(PROGRAMS);
const LOOPS = new Set(['rain', 'wind', 'vinyl', 'hum']);
export const isLoopingSound = (engine: string): boolean => LOOPS.has(engine);

export function makeSound(engine: string, params: Params): Sound {
  const program = PROGRAMS[engine];
  if (!program) throw new Error(`Unknown sound: ${engine}`);
  const seconds = clamp(num(params, 'duration', 1), 0.05, 20);
  const length = Math.round(seconds * SAMPLE_RATE);
  // A looping sound is made a little long, then its end is blended into its start.
  const overlap = LOOPS.has(engine) ? Math.round(Math.min(0.5, seconds / 4) * SAMPLE_RATE) : 0;
  const total = length + overlap;
  const rand = randomizer(num(params, 'seed', 1));
  const phases: number[] = [];
  const filters: Array<ReturnType<typeof filter>> = [];
  const ctx = {
    t: 0,
    x: 0,
    pitch: 2 ** (num(params, 'pitch') / 12),
    tone: num(params, 'tone', 0.5),
    noise: () => rand() * 2 - 1,
    osc: (id: number, hz: number) => (phases[id] = (phases[id] ?? 0) + (TAU * hz) / SAMPLE_RATE),
    filt: (id: number, input: number, hz: number, q: number) => (filters[id] ??= filter())(input, hz, q),
    random: Array.from({ length: 64 }, () => rand()),
  };
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    ctx.t = i / SAMPLE_RATE;
    ctx.x = i / length;
    const [l, r] = program(ctx);
    left[i] = l;
    right[i] = r;
  }
  for (const channel of [left, right]) {
    for (let i = 0; i < overlap; i += 1) {
      const k = i / overlap;
      channel[i] = channel[i]! * Math.sqrt(k) + channel[length + i]! * Math.sqrt(1 - k);
    }
    if (!overlap) {
      const fade = Math.min(240, length);
      for (let i = 0; i < fade; i += 1) channel[length - 1 - i]! *= i / fade;
    }
  }
  const sound = { left: left.subarray(0, length), right: right.subarray(0, length) };
  let peak = 0;
  for (let i = 0; i < length; i += 1) peak = Math.max(peak, Math.abs(sound.left[i]!), Math.abs(sound.right[i]!));
  const gain = peak > 0 ? (10 ** (-3 / 20) / peak) * num(params, 'level', 1) : 0;
  for (let i = 0; i < length; i += 1) {
    sound.left[i]! *= gain;
    sound.right[i]! *= gain;
  }
  return sound;
}

/** 16-bit stereo WAV. */
export function wavFile({ left, right }: Sound): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + left.length * 4);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string): void => {
    for (let i = 0; i < value.length; i += 1) bytes[at + i] = value.charCodeAt(i);
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + left.length * 4, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, left.length * 4, true);
  for (let i = 0; i < left.length; i += 1) {
    view.setInt16(44 + i * 4, Math.round(clamp(left[i]!, -1, 1) * 32767), true);
    view.setInt16(46 + i * 4, Math.round(clamp(right[i]!, -1, 1) * 32767), true);
  }
  return bytes;
}
