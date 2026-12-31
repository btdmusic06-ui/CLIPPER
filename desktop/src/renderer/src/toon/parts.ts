import * as T from 'three';
import { clamp, hash, mix, smooth } from './look';
import { kept, sculpt, strand, type Lump } from './sculpt';

type P3 = readonly [number, number, number];
/** Half the width, height and depth of a head. */
export const SKULL: P3 = [0.335, 0.325, 0.318];
/** How far forward the face is at a point beside and above its middle. */
export const faceZ = (x: number, y: number): number => SKULL[2] * Math.sqrt(Math.max(0.05, 1 - (x / SKULL[0]) ** 2 - (y / SKULL[1]) ** 2));

export const headShape = (): T.BufferGeometry => kept('head', () => sculpt({ grain: 0.0085, lumps: [
  { a: [0, 0.012, 0], r: 1, s: SKULL },
  { a: [0, -0.125, 0.045], r: 1, s: [0.262, 0.196, 0.25], melt: 0.12 },
  ...[-1, 1].flatMap((x): Lump[] => [
    { a: [x * 0.158, -0.092, 0.192], r: 0.105, melt: 0.09 },
    { a: [x * 0.336, -0.02, -0.028], r: 1, s: [0.034, 0.078, 0.056], turn: [0, x * 0.32, x * -0.12], melt: 0.024 },
    { a: [x * 0.364, -0.016, -0.004], r: 1, s: [0.016, 0.047, 0.03], turn: [0, x * 0.32, x * -0.12], melt: 0.014, cut: true },
  ]),
  { a: [0, -0.052, 0.322], r: 1, s: [0.039, 0.031, 0.036], melt: 0.026 },
  { a: [0, -0.22, -0.035], b: [0, -0.43, -0.045], r: 0.078, rb: 0.074, melt: 0.05 },
], uv: (x, y, z) => {
  // Straight on at the middle, so the cheeks can be painted without stretching.
  const angle = Math.atan2(Math.hypot(x, y), z);
  const flat = Math.hypot(x, y) || 1;
  const r = (angle / ((100 * Math.PI) / 180)) * 0.5;
  return [0.5 + (x / flat) * r, 0.5 + (y / flat) * r];
} }));

/** Five parts of a hand: the palm and four fingers that bend twice. The thumb points forward. */
export const FINGERS = [
  { at: [0, -0.05, 0.031], tip: [0, -1, 0.1], long: 0.034, r: 0.0168 },
  { at: [0, -0.056, 0.001], tip: [0, -1, 0], long: 0.037, r: 0.0174 },
  { at: [0, -0.05, -0.028], tip: [0, -1, -0.12], long: 0.032, r: 0.0162 },
  { at: [-0.008, -0.012, 0.036], tip: [-0.12, -0.62, 0.78], long: 0.029, r: 0.0176 },
] as const;
export const fingerDir = (f: (typeof FINGERS)[number], side: number): T.Vector3 => new T.Vector3(f.tip[0] * side, f.tip[1], f.tip[2]).normalize();
export const handShape = (side: 1 | -1): T.BufferGeometry => kept(`hand${side}`, () => {
  const lumps: Lump[] = [
    { a: [0, -0.006, 0], r: 1, s: [0.028, 0.044, 0.041], bone: 0, melt: 0.02 },
    { a: [0, -0.034, 0.002], r: 1, s: [0.025, 0.03, 0.043], bone: 0, melt: 0.02 },
    { a: [0, 0.05, 0], b: [0, 0, 0], r: 0.027, rb: 0.028, bone: 0, melt: 0.02 },
  ];
  FINGERS.forEach((f, i) => {
    const d = fingerDir(f, side);
    const a = new T.Vector3(f.at[0] * side, f.at[1], f.at[2]);
    const b = a.clone().addScaledVector(d, f.long);
    const c = b.clone().addScaledVector(d, f.long * 0.86);
    const p = (v: T.Vector3): P3 => [v.x, v.y, v.z];
    lumps.push({ a: p(a), b: p(b), r: f.r * 1.04, rb: f.r, bone: 1 + i * 2, melt: 0.007 }, { a: p(b), b: p(c), r: f.r, rb: f.r * 0.88, bone: 2 + i * 2, melt: 0.004 });
  });
  return sculpt({ grain: 0.0044, lumps });
});

const inShoe = (part: 'upper' | 'sole' | 'cap' | 'lace'): Lump[] => {
  if (part === 'upper') return [
    { a: [0, 0.055, -0.035], r: 1, s: [0.058, 0.055, 0.062], melt: 0.03 },
    { a: [0, 0.048, 0.06], r: 1, s: [0.06, 0.04, 0.095], melt: 0.05 },
    { a: [0, 0.11, -0.03], b: [0, 0.06, -0.03], r: 0.05, rb: 0.054, melt: 0.03 },
    { a: [0, 0.145, -0.028], r: 1, s: [0.037, 0.035, 0.037], melt: 0.008, cut: true },
    { a: [0, 0.128, 0.018], r: 1, s: [0.028, 0.032, 0.013], turn: [-0.35, 0, 0], melt: 0.012 },
  ];
  if (part === 'sole') return [
    { a: [0, 0.02, -0.045], r: 1, s: [0.062, 0.021, 0.058], melt: 0.05 },
    { a: [0, 0.02, 0.07], r: 1, s: [0.07, 0.021, 0.098], melt: 0.06 },
    { a: [0, -0.1, 0.02], r: 0.1, melt: 0.004, cut: true, s: [3, 1, 3] },
  ];
  if (part === 'cap') return [{ a: [0, 0.036, 0.108], r: 1, s: [0.058, 0.036, 0.055], melt: 0.01 }];
  return [0.028, 0.05, 0.072].flatMap((z, i) => strand([[-0.04, 0.076 - i * 0.004, z], [0, 0.1 - i * 0.008, z + 0.004], [0.04, 0.076 - i * 0.004, z]], () => 0.0062, {}, 6));
};
export const shoeShape = (part: 'upper' | 'sole' | 'cap' | 'lace'): T.BufferGeometry => kept(`shoe-${part}`, () => sculpt({ grain: part === 'lace' ? 0.0034 : 0.0055, lumps: inShoe(part) }));

/** A point on the scalp: `down` from the crown and `around` from the forehead, in radians. */
const scalp = (down: number, around: number, lift = 1): P3 => [Math.sin(down) * Math.sin(around) * SKULL[0] * lift, 0.012 + Math.cos(down) * SKULL[1] * lift, Math.sin(down) * Math.cos(around) * SKULL[2] * lift];
type Way = readonly [down: number, around: number, lift?: number];
const lock = (way: readonly Way[], width: number, tip = 0.12, flat = 0.55): Lump[] => {
  const mid = way[Math.floor(way.length / 2)]!;
  const m = new T.Vector3(...scalp(mid[0], mid[1])).normalize();
  return strand(way.map(([d, a, l = 1.06]) => scalp(d, a, l)), (t) => width * (0.55 + 0.45 * smooth(0, 0.35, t)) * mix(1, tip, smooth(0.45, 1, t)), { flat, face: [m.x, m.y, m.z], melt: 0.01 }, 10);
};
/** Hair close to the head, open at the face and neck. */
const shell = (thick: number, brow = 0.15): Lump[] => [
  { a: [0, 0.03, -0.02], r: 1, s: [SKULL[0] * thick, SKULL[1] * thick, SKULL[2] * thick * 1.02] },
  { a: [0, -0.13, 0.27], r: 1, s: [0.272, 0.1 + brow * 1.55, 0.3], melt: 0.03, cut: true },
  { a: [0, -0.36, 0.05], r: 1, s: [0.42, 0.2, 0.42], melt: 0.03, cut: true },
];
const grooves = (deep: number, many: number, cx = 0, cz = -0.03) => (x: number, y: number, z: number, d: number): number => {
  const a = Math.atan2(x - cx, z - cz);
  const out = clamp(Math.hypot(x - cx, z - cz) / 0.16);
  return d + deep * out * (0.5 + 0.5 * Math.sin(a * many + Math.sin(a * 5 + y * 6) * 1.5 + y * 5));
};

export type HairStyle = 'swoop' | 'bun' | 'curly' | 'cap' | 'none';
export const hairShape = (style: Exclude<HairStyle, 'none'>): T.BufferGeometry => kept(`hair-${style}`, () => {
  if (style === 'curly') {
    const lumps: Lump[] = shell(1.08, 0.15);
    for (let i = 0; i < 170; i += 1) {
      const down = Math.acos(1 - ((i + 0.5) / 170) * 1.46);
      const around = i * 2.39996;
      const front = Math.abs(Math.atan2(Math.sin(around), Math.cos(around)));
      if (down > 0.84 && front < 1.14) continue;
      lumps.push({ a: scalp(down, around, 1.09 + hash(i) * 0.12), r: 0.041 + hash(i + 40) * 0.022, melt: 0.016 });
    }
    // Each curl has its own little spiral.
    return sculpt({ grain: 0.0095, lumps, carve: (x, y, z, d) => d + 0.0035 * Math.sin(x * 95 + Math.sin(y * 70) * 2) * Math.sin(y * 95 + Math.sin(z * 70) * 2) });
  }
  if (style === 'bun') return sculpt({ grain: 0.0088, carve: grooves(0.007, 30, 0, -0.12), lumps: [
    ...shell(1.085, 0.15),
    ...[-1, 1].flatMap((s) => [
      ...lock([[0.22, s * 0.25], [0.72, s * 0.5, 1.12], [1.12, s * 0.92, 1.1], [1.42, s * 1.28, 1.08]], 0.088, 0.3),
      ...lock([[1.0, s * 1.22, 1.08], [1.55, s * 1.2, 1.12], [2.02, s * 1.12, 1.1], [2.3, s * 0.98, 1.04]], 0.036, 0.15, 0.7),
    ]),
    ...lock([[0.1, 0.2], [0.62, 0.05, 1.13], [0.98, -0.42, 1.12]], 0.075, 0.2),
    { a: [0, 0.4, -0.13], r: 1, s: [0.145, 0.125, 0.14], melt: 0.02 },
    { a: [0.02, 0.44, -0.08], b: [-0.07, 0.35, -0.24], r: 0.05, rb: 0.04, melt: 0.012 },
    { a: [-0.05, 0.44, -0.2], b: [0.08, 0.38, -0.05], r: 0.045, rb: 0.04, melt: 0.012 },
  ] });
  if (style === 'cap') return sculpt({ grain: 0.0088, carve: grooves(0.006, 30), lumps: [
    { a: [0, 0.0, -0.03], r: 1, s: [SKULL[0] * 1.08, SKULL[1] * 1.02, SKULL[2] * 1.12] },
    { a: [0, -0.1, 0.26], r: 1, s: [0.275, 0.4, 0.3], melt: 0.03, cut: true },
    { a: [0, -0.36, 0.05], r: 1, s: [0.42, 0.19, 0.42], melt: 0.03, cut: true },
    { a: [0, 0.34, 0], r: 1, s: [0.5, 0.2, 0.5], melt: 0.01, cut: true },
    ...[-1, 1].flatMap((s) => [
      ...lock([[1.2, s * 1.18, 1.05], [1.6, s * 1.16, 1.1], [2.0, s * 1.06, 1.1], [2.22, s * 0.92, 1.05]], 0.052, 0.12, 0.6),
      ...lock([[1.4, s * 1.9, 1.08], [2.05, s * 1.8, 1.12], [2.36, s * 1.7, 1.2]], 0.085, 0.15),
      ...lock([[1.4, s * 2.5, 1.08], [2.1, s * 2.45, 1.14], [2.42, s * 2.4, 1.25]], 0.09, 0.15),
    ]),
    ...lock([[1.4, 3.14, 1.1], [2.1, 3.14, 1.16], [2.45, 3.14, 1.28]], 0.09, 0.15),
  ] });
  // Swept to one side from a parting, with a cowlick that will not lie down.
  return sculpt({ grain: 0.0088, carve: grooves(0.0065, 26, 0.06), lumps: [
    ...shell(1.085, 0.145),
    ...lock([[0.18, 0.9], [0.62, 0.62, 1.16], [1.02, 0.2, 1.17], [1.24, -0.2, 1.1]], 0.1, 0.06),
    ...lock([[0.14, 0.4], [0.58, 0.12, 1.17], [1.0, -0.32, 1.17], [1.28, -0.66, 1.1]], 0.1, 0.06),
    ...lock([[0.14, -0.2], [0.6, -0.42, 1.14], [1.05, -0.8, 1.14], [1.42, -1.04, 1.08]], 0.095, 0.06),
    ...lock([[0.24, 1.2], [0.66, 0.96, 1.14], [1.05, 0.74, 1.14], [1.22, 0.5, 1.09]], 0.085, 0.06),
    ...lock([[0.32, 1.6], [0.82, 1.28, 1.12], [1.26, 1.14, 1.11], [1.62, 1.08, 1.07]], 0.085, 0.06),
    ...[-1, 1].flatMap((s) => [
      ...lock([[0.9, s * 1.42, 1.08], [1.5, s * 1.36, 1.12], [1.95, s * 1.28, 1.08]], 0.062, 0.08),
      ...lock([[0.9, s * 1.95, 1.08], [1.7, s * 1.86, 1.13], [2.25, s * 1.76, 1.14]], 0.09, 0.08),
      ...lock([[0.9, s * 2.5, 1.08], [1.75, s * 2.45, 1.14], [2.34, s * 2.36, 1.2]], 0.1, 0.08),
    ]),
    ...lock([[0.9, 3.14, 1.08], [1.75, 3.14, 1.14], [2.36, 3.2, 1.2]], 0.1, 0.08),
    ...lock([[0.1, 2.0, 1.04], [0.2, 0.4, 1.26], [0.55, -0.5, 1.42]], 0.05, 0.05, 0.6),
    ...lock([[0.16, 2.6, 1.04], [0.2, 1.4, 1.2], [0.5, 0.9, 1.33]], 0.04, 0.05, 0.6),
  ] });
});

export const capShape = (part: 'dome' | 'brim' | 'band'): T.BufferGeometry => kept(`cap-${part}`, () => part === 'dome'
  ? sculpt({ grain: 0.0095, lumps: [
    { a: [0, 0.075, -0.02], r: 1, s: [0.375, 0.325, 0.372], melt: 0.03 },
    { a: [0, 0.41, -0.02], r: 0.024, melt: 0.01 },
    { a: [0, -0.21, 0], r: 1, s: [0.6, 0.31, 0.6], melt: 0.012, cut: true },
  ], carve: (x, _y, z, d) => {
    // Six stitched panels.
    const a = Math.atan2(x, z + 0.02) * 3;
    const near = Math.abs(Math.sin(a)) * Math.hypot(x, z + 0.02) * 0.33;
    return d + 0.006 * Math.exp(-((near / 0.0055) ** 2));
  } })
  : part === 'brim'
    ? sculpt({ grain: 0.008, lumps: [
      // A ball flattened over a bigger one, so the peak curves down at both sides.
      { a: [0, 0.115, 0.31], r: 1, s: [0.27, 0.13, 0.205], turn: [0.16, 0, 0], melt: 0.01 },
      { a: [0, -0.42, 0.3], r: 1, s: [0.62, 0.55, 0.9], melt: 0.008, cut: true },
      { a: [0, 0.96, 0.3], r: 1, s: [1.6, 0.8, 1.8], melt: 0.008, cut: true },
    ] })
    : sculpt({ grain: 0.0085, lumps: [
      { a: [0, 0.112, -0.02], r: 1, s: [0.388, 0.03, 0.385] },
    ] }));

/** Hood, folded down behind the neck. */
export const hoodShape = (): T.BufferGeometry => kept('hood', () => {
  const ring: P3[] = Array.from({ length: 13 }, (_, i) => {
    const a = (i / 12) * Math.PI * 1.7 + Math.PI * 0.15;
    return [Math.sin(a) * 0.108, 0.155 - Math.cos(a) * 0.036 - 0.02, Math.cos(a) * 0.098 - 0.005];
  });
  return sculpt({ grain: 0.0075, lumps: [
    ...strand(ring, (t) => 0.034 + 0.02 * Math.sin(t * Math.PI), { melt: 0.02 }, 22),
    { a: [0, 0.075, -0.15], r: 1, s: [0.125, 0.105, 0.05], turn: [0.28, 0, 0], melt: 0.05 },
  ], carve: (x, y, z, d) => d + 0.004 * Math.sin(y * 85 + Math.abs(x) * 40) * smooth(0, -0.1, z) });
});

/** The jacket's body over three bones; measured from the ground. */
export const jacketShape = (): T.BufferGeometry => kept('jacket', () => sculpt({ grain: 0.0085, lumps: [
  { a: [0, 0.672, 0], r: 1, s: [0.166, 0.062, 0.138], bone: 0, melt: 0.05 },
  { a: [0, 0.76, 0], r: 1, s: [0.17, 0.11, 0.142], bone: 1, melt: 0.09 },
  { a: [0, 0.86, 0.002], r: 1, s: [0.168, 0.12, 0.138], bone: 1, melt: 0.09 },
  { a: [0, 0.985, 0], r: 1, s: [0.172, 0.13, 0.13], bone: 2, melt: 0.09 },
  { a: [-0.105, 1.035, -0.004], b: [0.105, 1.035, -0.004], r: 0.072, bone: 2, melt: 0.05 },
  { a: [0, 0.585, 0], r: 1, s: [0.3, 0.052, 0.3], bone: 0, melt: 0.012, cut: true },
], carve: (x, y, z, d) => {
  const a = Math.atan2(x, z);
  // Folds gather above the hem and run out from the arms.
  const low = smooth(0.8, 0.71, y) * smooth(0.655, 0.69, y);
  const rib = smooth(0.692, 0.684, y);
  return d + 0.0055 * low * Math.sin(a * 9 + Math.sin(a * 4) * 2) + 0.008 * rib + 0.0022 * rib * Math.sin(a * 64) + 0.004 * Math.sin(y * 52 + a * 3) * smooth(0.12, 0.17, Math.abs(x)) * smooth(0.9, 1.0, y);
}, uv: (x, y, z) => [0.5 + Math.atan2(x, z) / (Math.PI * 2), (y - 0.6) / 0.52] }));
export const seatShape = (): T.BufferGeometry => kept('seat', () => sculpt({ grain: 0.0085, lumps: [
  { a: [0, 0.63, 0], r: 1, s: [0.138, 0.07, 0.118] },
  { a: [0.066, 0.6, 0], r: 0.07, melt: 0.04 },
  { a: [-0.066, 0.6, 0], r: 0.07, melt: 0.04 },
] }));

/** How thick a sleeve or trouser leg is, 0 at the body to 1 at the end, with its folds. */
export const sleeve = (t: number, a: number): number => {
  const cuff = smooth(0.885, 0.9, t) * smooth(1.0, 0.985, t);
  const base = mix(0.066, 0.05, smooth(0, 0.55, t)) - 0.006 * smooth(0.6, 0.88, t) + 0.012 * smooth(0.78, 0.86, t) * smooth(0.9, 0.87, t);
  const elbow = Math.exp(-(((t - 0.5) / 0.11) ** 2));
  const wrist = Math.exp(-(((t - 0.82) / 0.07) ** 2));
  return mix(base, 0.041 + 0.0012 * Math.sin(a * 22), cuff) + (0.0035 * elbow + 0.0045 * wrist) * Math.sin(t * 95 + Math.sin(a) * 1.8) + 0.002 * Math.sin(a * 3 + t * 9);
};
export const trouser = (t: number, a: number): number => {
  const hem = smooth(0.875, 0.885, t);
  const base = mix(0.076, 0.055, smooth(0, 0.6, t)) + 0.006 * hem;
  const knee = Math.exp(-(((t - 0.5) / 0.1) ** 2));
  const low = Math.exp(-(((t - 0.8) / 0.08) ** 2));
  return base + (0.003 * knee + 0.0045 * low) * Math.sin(t * 88 + Math.sin(a + 1) * 2) + 0.0015 * Math.sin(a * 3 + t * 7);
};

/** Realistic proportional tailored coat/jacket over three bones (hip=0.80, chest=1.22). */
export const cinemaJacketShape = (): T.BufferGeometry => kept('cinema-jacket', () => sculpt({ grain: 0.0085, lumps: [
  { a: [0, 0.80, 0], r: 1, s: [0.168, 0.082, 0.128], bone: 0, melt: 0.05 },
  { a: [0, 0.93, 0], r: 1, s: [0.156, 0.125, 0.122], bone: 1, melt: 0.08 },
  { a: [0, 1.07, 0.004], r: 1, s: [0.172, 0.14, 0.128], bone: 1, melt: 0.09 },
  { a: [0, 1.21, 0.004], r: 1, s: [0.194, 0.132, 0.126], bone: 2, melt: 0.09 },
  { a: [-0.142, 1.265, -0.004], b: [0.142, 1.265, -0.004], r: 0.068, bone: 2, melt: 0.05 },
  { a: [0, 1.315, -0.015], r: 1, s: [0.082, 0.048, 0.078], bone: 2, melt: 0.03 },
  { a: [0, 0.715, 0], r: 1, s: [0.32, 0.06, 0.32], bone: 0, melt: 0.012, cut: true },
], carve: (x, y, z, d) => {
  const a = Math.atan2(x, z);
  const drape = smooth(0.95, 0.82, y) * smooth(0.76, 0.81, y);
  const seam = smooth(0.14, 0.19, Math.abs(x)) * smooth(1.08, 1.24, y);
  return d + 0.0038 * drape * Math.sin(a * 8 + Math.sin(a * 3) * 1.5) + 0.003 * seam * Math.sin(y * 46 + a * 2);
}, uv: (x, y, z) => [0.5 + Math.atan2(x, z) / (Math.PI * 2), clamp((y - 0.75) / 0.58)] }));

export const cinemaSeatShape = (): T.BufferGeometry => kept('cinema-seat', () => sculpt({ grain: 0.0085, lumps: [
  { a: [0, 0.77, 0], r: 1, s: [0.148, 0.082, 0.114] },
  { a: [0.078, 0.73, 0], r: 0.074, melt: 0.045 },
  { a: [-0.078, 0.73, 0], r: 0.074, melt: 0.045 },
] }));

export const cinemaSleeve = (t: number, a: number): number => {
  const cuff = smooth(0.9, 0.92, t) * smooth(1.0, 0.985, t);
  const base = mix(0.062, 0.043, smooth(0, 0.7, t)) - 0.004 * smooth(0.7, 0.9, t);
  const elbow = Math.exp(-(((t - 0.5) / 0.11) ** 2));
  const wrist = Math.exp(-(((t - 0.84) / 0.07) ** 2));
  return mix(base, 0.037, cuff) + (0.0024 * elbow + 0.003 * wrist) * Math.sin(t * 92 + Math.sin(a) * 1.5);
};

export const cinemaTrouser = (t: number, a: number): number => {
  const base = mix(0.074, 0.047, smooth(0, 0.82, t)) + 0.003 * smooth(0.88, 0.92, t);
  const knee = Math.exp(-(((t - 0.48) / 0.1) ** 2));
  const ankle = Math.exp(-(((t - 0.84) / 0.08) ** 2));
  return base + (0.002 * knee + 0.0026 * ankle) * Math.sin(t * 84 + Math.sin(a + 1) * 1.6);
};

/** Sleek ergonomic torso for the Pro Stickman 3D rig (hip=0.80, chest=1.22). */
export const stickmanTorsoShape = (): T.BufferGeometry => kept('stickman-torso', () => sculpt({ grain: 0.0075, lumps: [
  { a: [0, 0.81, 0], r: 1, s: [0.095, 0.065, 0.078], bone: 0, melt: 0.05 },
  { a: [0, 0.99, 0], r: 1, s: [0.088, 0.14, 0.072], bone: 1, melt: 0.08 },
  { a: [0, 1.19, 0], r: 1, s: [0.132, 0.125, 0.086], bone: 2, melt: 0.08 },
  { a: [-0.125, 1.24, 0], b: [0.125, 1.24, 0], r: 0.048, bone: 2, melt: 0.04 },
  { a: [0, 1.32, 0], b: [0, 1.25, 0], r: 0.036, rb: 0.042, bone: 2, melt: 0.025 },
] }));

export const stickmanLimb = (t: number): number => {
  const joint = Math.exp(-(((t - 0.5) / 0.08) ** 2));
  return mix(0.036, 0.028, smooth(0, 0.9, t)) + 0.005 * joint;
};
