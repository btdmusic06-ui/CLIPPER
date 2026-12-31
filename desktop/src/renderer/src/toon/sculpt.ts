import * as T from 'three';

type P3 = readonly [number, number, number];
/** One lump of clay. Lumps melt into each other over `melt` metres. */
export interface Lump {
  /** A ball, or with `b` a rod from `a` to `b`. */
  a: P3;
  b?: P3;
  r: number;
  /** Radius at `b`. */
  rb?: number;
  /** Stretch of each axis, for balls. */
  s?: P3;
  /** Turn in radians, for balls. */
  turn?: P3;
  melt?: number;
  /** Takes clay away instead. */
  cut?: boolean;
  bone?: number;
  /** Where along a strand this rod starts and ends, 0 to 1. */
  along?: readonly [number, number];
  /** Squashes a rod to this share of its thickness along `face`. */
  flat?: number;
  face?: P3;
}
interface Ready extends Lump {
  back: T.Matrix3 | null;
  low: P3;
  high: P3;
}

const seg = { t: 0 };
function distance(l: Ready, x: number, y: number, z: number): number {
  let px = x - l.a[0];
  let py = y - l.a[1];
  let pz = z - l.a[2];
  if (!l.b) {
    seg.t = 0;
    if (!l.s) return Math.hypot(px, py, pz) - l.r;
    if (l.back) {
      const m = l.back.elements;
      [px, py, pz] = [m[0]! * px + m[3]! * py + m[6]! * pz, m[1]! * px + m[4]! * py + m[7]! * pz, m[2]! * px + m[5]! * py + m[8]! * pz];
    }
    const [sx, sy, sz] = [l.s[0] * l.r, l.s[1] * l.r, l.s[2] * l.r];
    const k0 = Math.hypot(px / sx, py / sy, pz / sz);
    const k1 = Math.hypot(px / (sx * sx), py / (sy * sy), pz / (sz * sz));
    return k1 < 1e-9 ? -Math.min(sx, sy, sz) : (k0 * (k0 - 1)) / k1;
  }
  const dx = l.b[0] - l.a[0];
  const dy = l.b[1] - l.a[1];
  const dz = l.b[2] - l.a[2];
  const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz || 1e-9)));
  seg.t = t;
  px -= dx * t;
  py -= dy * t;
  pz -= dz * t;
  const r = l.r + ((l.rb ?? l.r) - l.r) * t;
  if (l.flat && l.face) {
    const n = px * l.face[0] + py * l.face[1] + pz * l.face[2];
    const k = 1 / l.flat - 1;
    const d = Math.hypot(px + l.face[0] * n * k, py + l.face[1] * n * k, pz + l.face[2] * n * k);
    return (d - r) * (l.flat + (1 - l.flat) * (d > 1e-6 ? 1 - Math.min(1, Math.abs(n / l.flat) / d) : 0));
  }
  return Math.hypot(px, py, pz) - r;
}

export interface Clay {
  lumps: Lump[];
  /** Size of the smallest detail, in metres. */
  grain: number;
  /** Carves grooves and folds: gets a point and its distance, gives a new distance. */
  carve?: (x: number, y: number, z: number, d: number) => number;
  /** Texture coordinates; without it they follow the strands. */
  uv?: (x: number, y: number, z: number) => readonly [number, number];
}

/** Turns lumps of clay into one smooth, closed mesh. With bones, the skin follows the nearest lumps. */
export function sculpt({ lumps, grain, carve, uv }: Clay): T.BufferGeometry {
  const ready: Ready[] = lumps.map((l) => {
    const back = l.turn ? new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...l.turn)).invert()) : null;
    const reach = (l.s ? Math.max(...l.s) : 1) * Math.max(l.r, l.rb ?? 0);
    const b = l.b ?? l.a;
    const box = (sign: number) => (i: number): number => sign * Math.max(sign * l.a[i]!, sign * b[i]!) + sign * (reach + (l.melt ?? 0.02) + grain * 3);
    const low = box(-1);
    const high = box(1);
    return { ...l, back, low: [low(0), low(1), low(2)], high: [high(0), high(1), high(2)] };
  });
  const solid = ready.filter((l) => !l.cut);
  const min = [0, 1, 2].map((i) => Math.min(...solid.map((l) => l.low[i]!)));
  const max = [0, 1, 2].map((i) => Math.max(...solid.map((l) => l.high[i]!)));
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((max[i]! - min[i]!) / grain) + 1) as [number, number, number];
  const FAR = 1;
  const blend = (d: number, l: Ready, e: number): number => {
    const k = l.melt ?? 0.02;
    if (l.cut) {
      const h = Math.max(0, k - Math.abs(d + e)) / k;
      return Math.max(d, -e) + h * h * k * 0.25;
    }
    const h = Math.max(0, k - Math.abs(d - e)) / k;
    return Math.min(d, e) - h * h * k * 0.25;
  };
  const field = new Float32Array(nx * ny * nz).fill(FAR);
  for (const l of ready) {
    const from = [0, 1, 2].map((i) => Math.max(0, Math.floor((l.low[i]! - min[i]!) / grain)));
    const to = [0, 1, 2].map((i) => Math.min([nx, ny, nz][i]! - 1, Math.ceil((l.high[i]! - min[i]!) / grain)));
    for (let k = from[2]!; k <= to[2]!; k += 1) for (let j = from[1]!; j <= to[1]!; j += 1) for (let i = from[0]!; i <= to[0]!; i += 1) {
      const n = i + nx * (j + ny * k);
      field[n] = blend(field[n]!, l, distance(l, min[0]! + i * grain, min[1]! + j * grain, min[2]! + k * grain));
    }
  }
  if (carve) for (let k = 0, n = 0; k < nz; k += 1) for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1, n += 1) if (Math.abs(field[n]!) < 0.06) field[n] = carve(min[0]! + i * grain, min[1]! + j * grain, min[2]! + k * grain, field[n]!);

  // Surface nets: one point in every cell that the surface crosses.
  const spot = new Int32Array(nx * ny * nz).fill(-1);
  const points: number[] = [];
  const index: number[] = [];
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  for (let k = 0; k < nz - 1; k += 1) for (let j = 0; j < ny - 1; j += 1) for (let i = 0; i < nx - 1; i += 1) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let count = 0;
    let inside = 0;
    for (let c = 0; c < 8; c += 1) if (field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]! < 0) inside += 1;
    if (!inside || inside === 8) continue;
    for (let c = 0; c < 8; c += 1) for (const bit of [1, 2, 4]) {
      if (c & bit) continue;
      const u = c | bit;
      const p = field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!;
      const q = field[at(i + (u & 1), j + ((u >> 1) & 1), k + (u >> 2))]!;
      if (p < 0 === q < 0) continue;
      const t = p / (p - q);
      sx += (c & 1) + (bit === 1 ? t : 0);
      sy += ((c >> 1) & 1) + (bit === 2 ? t : 0);
      sz += (c >> 2) + (bit === 4 ? t : 0);
      count += 1;
    }
    spot[at(i, j, k)] = points.length / 3;
    points.push(min[0]! + (i + sx / count) * grain, min[1]! + (j + sy / count) * grain, min[2]! + (k + sz / count) * grain);
  }
  const quad = (a: number, b: number, c: number, d: number, turned: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (turned) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k += 1) for (let j = 1; j < ny - 1; j += 1) for (let i = 1; i < nx - 1; i += 1) {
    const here = field[at(i, j, k)]! < 0;
    if (here !== field[at(i + 1, j, k)]! < 0) quad(spot[at(i, j - 1, k - 1)]!, spot[at(i, j, k - 1)]!, spot[at(i, j, k)]!, spot[at(i, j - 1, k)]!, !here);
    if (here !== field[at(i, j + 1, k)]! < 0) quad(spot[at(i - 1, j, k - 1)]!, spot[at(i - 1, j, k)]!, spot[at(i, j, k)]!, spot[at(i, j, k - 1)]!, !here);
    if (here !== field[at(i, j, k + 1)]! < 0) quad(spot[at(i - 1, j - 1, k)]!, spot[at(i, j - 1, k)]!, spot[at(i, j, k)]!, spot[at(i - 1, j, k)]!, !here);
  }

  // Every point moves onto the exact surface and takes its slope from there.
  const total = points.length / 3;
  const position = new Float32Array(points);
  const normal = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const boned = lumps.some((l) => l.bone !== undefined);
  const skinIndex = new Uint16Array(boned ? total * 4 : 0);
  const skinWeight = new Float32Array(boned ? total * 4 : 0);
  const near: Ready[] = [];
  const exact = (x: number, y: number, z: number): number => {
    let d = FAR;
    for (const l of near) d = blend(d, l, distance(l, x, y, z));
    return carve ? carve(x, y, z, d) : d;
  };
  const e = grain * 0.45;
  for (let n = 0; n < total; n += 1) {
    let [x, y, z] = [position[n * 3]!, position[n * 3 + 1]!, position[n * 3 + 2]!];
    near.length = 0;
    for (const l of ready) if (x > l.low[0] && x < l.high[0] && y > l.low[1] && y < l.high[1] && z > l.low[2] && z < l.high[2]) near.push(l);
    let gx = 0;
    let gy = 1;
    let gz = 0;
    for (let pass = 0; pass < 2; pass += 1) {
      gx = exact(x + e, y, z) - exact(x - e, y, z);
      gy = exact(x, y + e, z) - exact(x, y - e, z);
      gz = exact(x, y, z + e) - exact(x, y, z - e);
      const g = Math.hypot(gx, gy, gz) || 1;
      gx /= g;
      gy /= g;
      gz /= g;
      if (pass) break;
      const d = Math.max(-grain, Math.min(grain, exact(x, y, z)));
      x -= gx * d;
      y -= gy * d;
      z -= gz * d;
    }
    position.set([x, y, z], n * 3);
    normal.set([gx, gy, gz], n * 3);
    let best = Infinity;
    const pull = new Map<number, number>();
    for (const l of near) {
      if (l.cut) continue;
      const d = distance(l, x, y, z);
      if (boned) pull.set(l.bone ?? 0, Math.max(pull.get(l.bone ?? 0) ?? 0, Math.exp(-Math.max(0, d) * 140)));
      if (d >= best) continue;
      best = d;
      const [from, to] = l.along ?? [0, 1];
      uvs[n * 2] = from + (to - from) * seg.t;
      uvs[n * 2 + 1] = l.b ? ((x - l.a[0]) * gz - (z - l.a[2]) * gx + (y - l.a[1]) * (gx + gz) * 0.5) * 2 : Math.atan2(x, z) / 6.283;
    }
    if (uv) uvs.set(uv(x, y, z), n * 2);
    if (boned) {
      const top = [...pull].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
      top.forEach(([bone, w], i) => {
        skinIndex[n * 4 + i] = bone;
        skinWeight[n * 4 + i] = w / sum;
      });
      if (!top.length) skinWeight[n * 4] = 1;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  if (boned) {
    geometry.setAttribute('skinIndex', new T.BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new T.BufferAttribute(skinWeight, 4));
  }
  geometry.setIndex(index);
  return geometry;
}

/** A tapering strand through several points: locks of hair, tails, handles. */
export function strand(points: readonly P3[], radius: (t: number) => number, extra: Partial<Lump> = {}, steps = 9): Lump[] {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const at = curve.getPoints(steps).map((p) => p.toArray() as unknown as P3);
  return at.slice(1).map((b, i) => ({ a: at[i]!, b, r: radius(i / steps), rb: radius((i + 1) / steps), along: [i / steps, (i + 1) / steps] as const, melt: 0.012, ...extra }));
}

const made = new Map<string, T.BufferGeometry>();
/** Sculpts once and keeps the result for every character that needs it. */
export function kept(key: string, make: () => T.BufferGeometry): T.BufferGeometry {
  let g = made.get(key);
  if (!g) {
    g = make();
    g.userData.kept = true;
    made.set(key, g);
  }
  return g;
}

/** How far forward a sculpted shape reaches at any point beside and above its middle. */
export function frontOf(geometry: T.BufferGeometry, half = 0.36, cells = 60): (x: number, y: number) => number {
  const at = geometry.attributes.position!;
  const n = cells + 1;
  const grid = new Float32Array(n * n).fill(-1);
  const cell = (v: number): number => Math.round(((v + half) / (half * 2)) * cells);
  for (let i = 0; i < at.count; i += 1) {
    const x = cell(at.getX(i));
    const y = cell(at.getY(i));
    if (x >= 0 && x < n && y >= 0 && y < n) grid[y * n + x] = Math.max(grid[y * n + x]!, at.getZ(i));
  }
  const get = (x: number, y: number): number => grid[Math.min(cells, Math.max(0, y)) * n + Math.min(cells, Math.max(0, x))]!;
  return (px, py) => {
    const x = ((px + half) / (half * 2)) * cells;
    const y = ((py + half) / (half * 2)) * cells;
    let sum = 0;
    let weight = 0;
    // A small soft window hides the steps between cells.
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 2; j += 1) for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 2; i += 1) {
      const z = get(i, j);
      const w = z <= -1 ? 0 : Math.max(0, 1 - Math.hypot(i - x, j - y) / 2);
      sum += z * w;
      weight += w;
    }
    return weight ? sum / weight : 0;
  };
}
