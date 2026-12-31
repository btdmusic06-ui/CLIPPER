import { clamp, mix, smooth, spring, wobble } from './look';

/**
 * Body controls. Hands are measured from the middle of the chest and feet from the ground under the
 * hips, in metres. +x is the character's left, +z is forward.
 */
export const BODY = {
  hx: 0, hy: 0, hz: 0, hp: 0, hr: 0, ht: 0,
  sp: 0, sr: 0, st: 0,
  np: 0, nr: 0, ny: 0,
  lx: 0.27, ly: -0.33, lz: 0.05, rx: -0.27, ry: -0.33, rz: 0.05,
  flx: 0.1, fly: 0, flz: 0.02, flp: 0, frx: -0.1, fry: 0, frz: 0.02, frp: 0,
  /** Elbows: 0 hang down, 1 stick out sideways, 2 point up. */
  el: 0.35, er: 0.35,
  /** Whole-body stretch. */
  sq: 0,
  /** Height above the ground. */
  up: 0,
};
export type Body = typeof BODY;
export type BodyKey = keyof Body;
export const BODY_KEYS = Object.keys(BODY) as BodyKey[];

export interface MoveContext {
  /** Seconds since this move began. */
  t: number;
  /** Seconds in the scene. */
  time: number;
  /** Metres walked. */
  distance: number;
  speed: number;
  /** How strongly the character is speaking right now, 0 to 1. */
  talk: number;
  seed: number;
}
type Move = (c: MoveContext) => Partial<Body>;

const TAU = Math.PI * 2;
const idle = ({ time, seed, talk }: MoveContext): Partial<Body> => {
  const breath = Math.sin(time * 2.1 + seed);
  // The arms follow the chest a little late, so the body never stops all at once.
  const late = Math.sin(time * 2.1 + seed - 1.1);
  const weight = wobble(time * 0.42, seed);
  return {
    hy: breath * 0.008 - Math.abs(weight) * 0.008,
    hx: weight * 0.05,
    hr: weight * 0.042,
    sp: 0.02 + breath * 0.016 - talk * 0.03,
    sr: -weight * 0.055,
    lx: late * 0.006, ly: late * 0.009, lz: wobble(time * 0.5, seed + 8) * 0.022,
    rx: -late * 0.006, ry: late * 0.009, rz: wobble(time * 0.47, seed + 9) * 0.022,
    np: wobble(time * 0.8, seed + 2) * 0.05 - talk * 0.05,
    nr: wobble(time * 0.6, seed + 4) * 0.07 + Math.sin(time * 5.3) * talk * 0.035,
    ny: wobble(time * 0.45, seed + 6) * 0.1,
  };
};
/** Where the right hand keeps something it holds. */
export const HOLD = { rx: -0.21, ry: -0.06, rz: 0.33, er: 0.35 } as const;
/** How far a drink is raised, 0 to 1. */
export const sipping = (t: number): number => smooth(0.05, 0.5, t) * (1 - smooth(1.25, 1.7, t));
/** Moves that already say what the right hand does with an object. */
export const HANDLES: ReadonlySet<string> = new Set(['hold', 'sip', 'drop', 'lift', 'cheer', 'startle']);
const add = (a: Partial<Body>, b: Partial<Body>): Partial<Body> => {
  const out: Partial<Body> = { ...a };
  for (const key of Object.keys(b) as BodyKey[]) out[key] = (a[key] ?? 0) + b[key]!;
  return out;
};

/** Feet that stay planted while the body passes over them. */
function stride(distance: number, length: number, ground: number, lift: number): Partial<Body> & { phase: number } {
  const phase = distance / length;
  const foot = (offset: number): { z: number; y: number; p: number } => {
    const p = (((phase + offset) % 1) + 1) % 1;
    const reach = (length * ground) / 2;
    if (p < ground) {
      const k = p / ground;
      return { z: mix(reach, -reach, k), y: 0, p: mix(-0.35, 0, clamp(k * 5)) + smooth(0.7, 1, k) * 0.7 };
    }
    const k = (p - ground) / (1 - ground);
    return { z: mix(-reach, reach, smooth(0, 1, k)), y: Math.sin(k * Math.PI) * lift, p: mix(0.7, -0.35, k) };
  };
  const l = foot(0);
  const r = foot(0.5);
  return { phase, flz: l.z, fly: l.y, flp: l.p, frz: r.z, fry: r.y, frp: r.p };
}

const run: Move = (c) => {
  const { phase, ...feet } = stride(c.distance, 2.1, 0.3, 0.42);
  const k = Math.cos(phase * TAU);
  return {
    ...feet, flx: 0.07, frx: -0.07, up: 0.1 * Math.abs(Math.sin(phase * TAU + 0.5)), hy: -0.06 - 0.05 * Math.cos(phase * TAU * 2),
    hp: 0.2, sp: 0.28, ht: -0.3 * k, st: 0.5 * k, np: -0.32, hr: 0.08 * k,
    lx: 0.24, ly: -0.06 - 0.16 * k, lz: 0.05 - 0.4 * k, rx: -0.24, ry: -0.06 + 0.16 * k, rz: 0.05 + 0.4 * k, el: 0.5, er: 0.5,
  };
};

const sit: Move = (c) => ({
  ...idle(c), hy: -0.63, hz: -0.12, hp: -0.08, sp: 0.2, flx: 0.1, fly: -0.36 + 0.02 * Math.sin(c.time * 1.9), flz: 0.32 + 0.05 * Math.sin(c.time * 1.9), flp: 0.35,
  frx: -0.1, fry: -0.38 + 0.02 * Math.sin(c.time * 1.6 + 2), frz: 0.3 - 0.05 * Math.sin(c.time * 1.6 + 2), frp: 0.35, lx: 0.24, ly: -0.36, lz: -0.02, rx: -0.24, ry: -0.36, rz: -0.02, el: 0.6, er: 0.6,
});

export const MOVES = {
  stand: idle,
  /** Hands move with the words. */
  talk: (c) => {
    const beat = Math.sin(c.time * 4.4 + c.seed);
    const other = Math.sin(c.time * 3.1 + 1.7);
    return add(idle(c), {
      lx: 0.3 + 0.05 * beat, ly: -0.12 + 0.07 * beat * (0.4 + c.talk), lz: 0.27,
      rx: -0.3 - 0.04 * other, ry: -0.16 + 0.08 * other * (0.4 + c.talk), rz: 0.25, el: 0.5, er: 0.5,
    });
  },
  walk: (c) => {
    const { phase, ...feet } = stride(c.distance, 0.92, 0.58, 0.13);
    const s = Math.sin(phase * TAU);
    return {
      ...feet, flx: 0.075, frx: -0.075,
      hy: -0.03 + 0.03 * Math.cos(phase * TAU * 2 + 0.6), hr: 0.06 * Math.cos(phase * TAU), ht: -0.14 * Math.cos(phase * TAU),
      sp: 0.07, st: 0.24 * Math.cos(phase * TAU), sr: -0.05 * Math.cos(phase * TAU), nr: 0.04 * s, np: -0.03 + 0.03 * Math.cos(phase * TAU * 2),
      lx: 0.27, ly: -0.28, lz: 0.05 - 0.24 * Math.cos(phase * TAU), rx: -0.27, ry: -0.28, rz: 0.05 + 0.24 * Math.cos(phase * TAU), el: 0.3, er: 0.3,
    };
  },
  /** Testing every step. */
  creep: (c) => {
    const { phase, ...feet } = stride(c.distance, 0.62, 0.72, 0.2);
    return {
      ...feet, flx: 0.1, frx: -0.1, hy: -0.14 + 0.03 * Math.cos(phase * TAU * 2), hz: -0.05, sp: 0.26, np: 0.16, ny: 0.3 * wobble(c.time * 1.2, 3),
      hr: 0.05 * Math.sin(phase * TAU), lx: 0.5, ly: 0.02 + 0.07 * Math.sin(c.time * 7), lz: 0.18, rx: -0.5, ry: 0.0 + 0.07 * Math.sin(c.time * 6.2 + 1), rz: 0.18, el: 0.9, er: 0.9,
    };
  },
  run,
  /** Running with the arms in the air. */
  panic: (c) => {
    const base = run(c);
    const a = c.time * 17;
    return { ...base, sp: 0.12, np: -0.2, nr: 0.12 * Math.sin(a * 0.5), lx: 0.52 + 0.07 * Math.sin(a), ly: 0.34 + 0.1 * Math.cos(a), lz: 0.16, rx: -0.52 + 0.07 * Math.sin(a + 1), ry: 0.34 + 0.1 * Math.cos(a + 2), rz: 0.16, el: 0.9, er: 0.9 };
  },
  leap: ({ t }) => {
    const wind = 1 - smooth(0.16, 0.26, t);
    const fly = smooth(0.18, 0.4, t);
    return {
      hy: -0.24 * wind, hp: 0.25, sp: 0.42 * wind + 0.12 * fly, np: -0.4 * fly, sq: -0.12 * wind + 0.12 * fly,
      lx: 0.34, ly: mix(-0.3, 0.46, fly), lz: mix(-0.35, 0.28, fly), rx: -0.36, ry: mix(-0.3, 0.4, fly), rz: mix(-0.35, 0.34, fly),
      flx: 0.1, fly: 0.16 * fly, flz: mix(0.05, 0.42, fly), flp: -0.3 * fly, frx: -0.1, fry: 0.2 * fly, frz: mix(-0.05, -0.46, fly), frp: 0.8 * fly, el: 0.9, er: 0.9,
    };
  },
  /** Taking off with nothing to land on. */
  fall: ({ time }) => ({
    sp: -0.25, np: -0.3, nr: 0.1 * Math.sin(time * 9),
    lx: 0.44, ly: 0.32 + 0.1 * Math.sin(time * 11), lz: 0.12, rx: -0.44, ry: 0.32 + 0.1 * Math.cos(time * 12), rz: 0.12,
    flx: 0.16, fly: 0.12 + 0.08 * Math.sin(time * 8), flz: 0.22, flp: 0.6, frx: -0.16, fry: 0.12 + 0.08 * Math.cos(time * 9), frz: -0.2, frp: 0.7, el: 1.2, er: 1.2,
  }),
  land: ({ t }) => {
    const k = Math.exp(-t * 3.2);
    return { hy: -0.32 * k, sp: 0.5 * k, np: -0.2 * k, sq: -0.14 * Math.exp(-t * 9), lx: 0.36, ly: -0.36, lz: 0.22 * k, rx: -0.36, ry: -0.36, rz: 0.22 * k, flx: 0.17, frx: -0.17, flz: 0.12, frz: -0.08, el: 0.8, er: 0.8 };
  },
  /** Sitting on an edge with the legs hanging. */
  sit,
  /** Sitting, curled up. */
  slump: (c) => ({
    ...sit(c), sp: 0.42 + 0.03 * Math.sin(c.time * 2), np: 0.1 + 0.02 * Math.sin(c.time * 1.3 + 1), ny: 0, nr: 0.05 + 0.03 * Math.sin(c.time * 0.9 + 2), lx: 0.15, ly: -0.3, lz: 0.26, rx: -0.15, ry: -0.3, rz: 0.26, el: 0.8, er: 0.8,
  }),
  /** Sitting and reaching out with one hand. */
  reach: (c) => ({
    ...sit(c), sp: 0.06, np: -0.24, nr: 0.05 * Math.sin(c.time * 1.3), hx: 0.012 * Math.sin(c.time * 1.7 + 1), lx: 0.24 + 0.014 * Math.sin(c.time * 2.7 + 1), ly: 0.22 + 0.024 * Math.sin(c.time * 2), lz: 0.42, rx: -0.24, ry: -0.34, rz: 0.04, el: 0.4, er: 0.6,
  }),
  sad: (c) => add(idle(c), { sp: 0.26, np: 0.34, hy: -0.03, lx: 0.2, ly: -0.4, lz: 0.12, rx: -0.2, ry: -0.4, rz: 0.12, el: 0.15, er: 0.15 }),
  scared: ({ time }) => ({
    hy: -0.12, hz: -0.06, sp: -0.12, np: 0.06, hx: 0.008 * Math.sin(time * 47), lx: 0.12, ly: 0.18 + 0.008 * Math.sin(time * 51), lz: 0.2, rx: -0.12, ry: 0.18 + 0.008 * Math.sin(time * 45), rz: 0.2,
    flx: 0.06, frx: -0.06, flp: 0, frp: 0, el: 0.7, er: 0.7,
  }),
  startle: ({ t, time }) => {
    const k = spring(t, 13, 0.4);
    // Shaken hands and quick breaths once the jump is over.
    const nerves = Math.sin(time * 23) * 0.006;
    const gasp = Math.sin(time * 6.5) * 0.014;
    return { hx: nerves * 0.5, nr: 0.04 * Math.sin(time * 3.1), up: 0.17 * Math.max(0, Math.sin(clamp(t / 0.32) * Math.PI)), sq: 0.1 * Math.exp(-t * 6), sp: -0.2 * k, np: -0.08, lx: 0.46 * k + nerves, ly: 0.26 * k + gasp, lz: 0.1, rx: -0.46 * k - nerves, ry: 0.26 * k + gasp, rz: 0.1, flx: 0.17, frx: -0.17, hy: -0.04 * k + gasp * 0.7, el: 1, er: 1 };
  },
  cheer: ({ t, time }) => {
    const hop = Math.abs(Math.sin(t * 5.6));
    return { up: 0.18 * hop, hy: -0.08 * (1 - hop), sq: 0.07 * (hop - 0.5), sp: -0.12, np: -0.16, nr: 0.1 * Math.sin(time * 5.6), lx: 0.5, ly: 0.4, lz: 0.14, rx: -0.5, ry: 0.4, rz: 0.14, flx: 0.13, frx: -0.13, flz: -0.08 * hop, frz: -0.08 * hop, flp: 0.6 * hop, frp: 0.6 * hop, el: 0.9, er: 0.9 };
  },
  wave: (c) => add(idle(c), { rx: -0.52 + 0.1 * Math.sin(c.time * 9), ry: 0.3, rz: 0.2, lx: 0.27, ly: -0.33, lz: 0.05, er: 0.8, el: 0.35, sr: 0.07, nr: -0.08 }),
  point: (c) => add(idle(c), { rx: -0.42, ry: 0.13 + 0.02 * c.talk, rz: 0.26, lx: 0.23, ly: -0.24, lz: -0.02, el: 1, er: 0.4, st: -0.14, ny: -0.16, hr: 0.04 }),
  /** Shows off whatever is beside the character. */
  present: (c) => {
    const k = spring(c.t, 8, 0.4);
    return add(idle(c), { lx: 0.44 * k, ly: 0.02 + 0.1 * k, lz: 0.22, rx: -0.3, ry: -0.06 + 0.05 * Math.sin(c.time * 4), rz: 0.26, el: 0.3, er: 0.6, st: 0.2 * k, sr: 0.05, ny: 0.1 });
  },
  shrug: (c) => {
    const k = spring(c.t, 10, 0.4);
    return add(idle(c), { lx: 0.42, ly: -0.02 * k, lz: 0.2, rx: -0.42, ry: -0.02 * k, rz: 0.2, el: 0.15, er: 0.15, sp: -0.05, nr: 0.2 * k, sq: -0.02 });
  },
  think: (c) => add(idle(c), { rx: -0.05, ry: 0.13, rz: 0.24, lx: -0.12, ly: -0.16, lz: 0.22, er: 0.5, el: 0.5, np: -0.1, nr: 0.16, ny: 0.2 }),
  proud: (c) => add(idle(c), { lx: 0.2, ly: -0.32, lz: 0.05, rx: -0.2, ry: -0.32, rz: 0.05, el: 1.05, er: 1.05, sp: -0.16, np: -0.1, flx: 0.15, frx: -0.15 }),
  /** Showing what is in the right hand. */
  hold: (c) => add(idle(c), { ...HOLD, lx: 0.25, ly: -0.3, lz: 0.08, st: 0.1, ry: HOLD.ry + 0.03 * Math.sin(c.time * 2.6) + 0.04 * c.talk }),
  /** Drinking: up to the mouth, a tilt, and down again. */
  sip: (c) => {
    const k = sipping(c.t);
    return add(idle(c), { rx: mix(HOLD.rx, -0.09, k), ry: mix(HOLD.ry, 0.2, k), rz: mix(HOLD.rz, 0.39, k), lx: 0.25, ly: -0.3, lz: 0.08, er: 0.35 + 0.35 * k, np: -0.16 * k, sp: -0.04 * k });
  },
  /** Letting something go into whatever is beside the character: back, over, and open. */
  drop: (c) => {
    const back = smooth(0, 0.22, c.t) * (1 - smooth(0.24, 0.5, c.t));
    const over = smooth(0.24, 0.55, c.t);
    return add(idle(c), { rx: mix(HOLD.rx, -0.44, over) + 0.1 * back, ry: mix(HOLD.ry, 0.17, over) + 0.12 * back, rz: mix(HOLD.rz, 0.3, over) - 0.08 * back, er: 0.55, lx: 0.24, ly: -0.31, lz: 0.05, st: -0.16 * over + 0.1 * back, sr: -0.06 * over, np: 0.12 * over, ny: -0.3 * over });
  },
  /** Carrying something in the raised left hand. */
  carry: (c) => add(idle(c), { lx: 0.36, ly: 0.12, lz: 0.26, rx: -0.26, ry: -0.33, rz: 0.04, el: 0.25, er: 0.4, st: 0.1 }),
  /** Both hands lift something overhead. */
  lift: (c) => {
    const k = spring(c.t, 7, 0.35);
    return add(idle(c), { lx: 0.4, ly: mix(-0.2, 0.42, k), lz: 0.2, rx: -0.4, ry: mix(-0.2, 0.42, k), rz: 0.2, el: 1, er: 1, np: -0.3 * k, sp: -0.1 * k });
  },
  lookup: (c) => add(idle(c), { np: -0.42, sp: -0.12, lx: 0.24, ly: -0.34, lz: -0.02, rx: -0.24, ry: -0.34, rz: -0.02 }),
  crank: ({ time }) => ({ sp: 0.24, np: 0.05, hy: -0.06, st: 0.12 * Math.sin(time * 7), rx: -0.2 + 0.1 * Math.cos(time * 7), ry: -0.08 + 0.13 * Math.sin(time * 7), rz: 0.36, lx: 0.2, ly: -0.3, lz: 0.2, flx: 0.16, flz: 0.12, frx: -0.16, frz: -0.12, er: 0.6, el: 0.6 }),
} satisfies Record<string, Move>;
export type MoveName = keyof typeof MOVES;
export const poseFor = (name: MoveName, c: MoveContext): Body => ({ ...BODY, ...(MOVES[name] as Move)(c) });
/** Moves that travel: the feet follow the ground instead of a spring. */
export const TRAVEL: ReadonlySet<string> = new Set(['walk', 'creep', 'run', 'panic']);
/** Moves that happen to someone, so nothing winds up first. */
export const SUDDEN: ReadonlySet<string> = new Set(['startle', 'land', 'leap', 'fall', 'scared', 'slump', 'sit']);
export const TRAVEL_SPEED: Record<string, number> = { walk: 1.15, creep: 0.55, run: 4.2, panic: 4.4 };
