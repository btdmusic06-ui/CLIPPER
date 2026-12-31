import { BufferGeometry, Float32BufferAttribute } from 'three';

/**
 * Hard-surface modeling: machined shapes built from cross-sections, the way aircraft and vehicles
 * are drawn. Units are metres, -z is forward, +x is the right side.
 */

/** One cross-section: z, half width, height above, depth below, y offset, squareness (2 is round, 5 is nearly square). */
export type Section = readonly [z: number, halfWidth: number, top: number, bottom: number, y: number, squareness: number];
/** One end of a wing: x, y, leading edge z, trailing edge z. */
export type WingEnd = readonly [x: number, y: number, leading: number, trailing: number];

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const STEPS = 5;

/** Catmull-Rom between sections, so a few of them make one smooth skin. */
function refine(sections: readonly Section[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < sections.length - 1; i += 1) {
    const a = sections[Math.max(i - 1, 0)]!;
    const b = sections[i]!;
    const c = sections[i + 1]!;
    const d = sections[Math.min(i + 2, sections.length - 1)]!;
    for (let k = 0; k < STEPS; k += 1) {
      const t = k / STEPS;
      out.push(b.map((v, q) => {
        if (q === 0) return mix(v, c[0], t);
        const [p0, p2, p3] = [a[q]!, c[q]!, d[q]!];
        return 0.5 * (2 * v + (p2 - p0) * t + (2 * p0 - 5 * v + 4 * p2 - p3) * t * t + (3 * v - p0 - 3 * p2 + p3) * t * t * t);
      }));
    }
  }
  out.push([...sections[sections.length - 1]!]);
  return out;
}

function build(positions: number[], uvs: number[], index: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}

/** A body: a skin stretched over cross-sections. */
export function loft(sections: readonly Section[], around = 40, x = 0): BufferGeometry {
  if (sections.length < 2) throw new Error('A loft needs at least two sections');
  const rings = refine(sections);
  const first = sections[0]![0];
  const length = sections[sections.length - 1]![0] - first;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (const [z, w, top, bottom, y, squareness] of rings as unknown as Section[]) {
    const round = (v: number): number => Math.sign(v) * Math.abs(v) ** (2 / squareness);
    for (let j = 0; j <= around; j += 1) {
      const angle = (j / around) * Math.PI * 2;
      const s = Math.sin(angle);
      positions.push(x + round(Math.cos(angle)) * Math.max(w, 0.01), y + round(s) * Math.max(s > 0 ? top : bottom, 0.01), z);
      uvs.push(j / around, 1 - (z - first) / length);
    }
  }
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < around; j += 1) {
      const a = i * (around + 1) + j;
      const b = a + around + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = build(positions, uvs, index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Position along the chord, and thickness there: sharp edges with a hard crease between facets. */
const PROFILE = [[0, 0], [0.06, 0.45], [0.35, 1], [0.7, 0.7], [1, 0.04], [0.7, -0.5], [0.35, -0.7], [0.06, -0.35]] as const;

/** A wing, fin or tailplane, tapering from root to tip with crisp facets. */
export function wing(root: WingEnd, tip: WingEnd, thickness: number): BufferGeometry {
  const spans = 10;
  const around = PROFILE.length;
  const dx = tip[0] - root[0];
  const dy = tip[1] - root[1];
  const span = Math.hypot(dx, dy);
  if (!span) throw new Error('A wing needs some span');
  const nx = (-dy / span) * Math.sign(dx || 1);
  const ny = Math.abs(dx) / span;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= spans; i += 1) {
    const t = i / spans;
    const depth = thickness * mix(1, 0.35, t);
    for (const [chord, offset] of PROFILE) {
      positions.push(mix(root[0], tip[0], t) + nx * offset * depth, mix(root[1], tip[1], t) + ny * offset * depth, mix(mix(root[2], tip[2], t), mix(root[3], tip[3], t), chord));
      uvs.push(t, 1 - chord);
    }
  }
  for (let i = 0; i < spans; i += 1) {
    for (let j = 0; j < around; j += 1) {
      const a = i * around + j;
      const b = i * around + ((j + 1) % around);
      index.push(a, b, a + around, b, b + around, a + around);
    }
  }
  const end = spans * around;
  for (let j = 1; j < around - 1; j += 1) index.push(end, end + j, end + j + 1);
  const smooth = build(positions, uvs, index);
  const flat = smooth.toNonIndexed();
  smooth.dispose();
  flat.computeVertexNormals();
  return flat;
}

export type JetSurface = 'body' | 'wing' | 'tail' | 'glass' | 'dark';
export interface JetPart {
  name: string;
  surface: JetSurface;
  geometry: BufferGeometry;
}

/** The Kestrel jet's outer skin, about 18 m from nose to tail. */
export function jetParts(): JetPart[] {
  const parts: JetPart[] = [
    { name: 'fuselage', surface: 'body', geometry: loft([[-9.6, .02, .02, .02, -.12, 2], [-8.6, .3, .24, .24, -.1, 2], [-7, .62, .52, .5, -.04, 2.1], [-5, .86, .78, .68, .02, 2.3], [-2.6, 1.12, .95, .8, .08, 2.7], [0, 1.5, .92, .84, .08, 3], [2.6, 1.72, .82, .8, .06, 3.2], [5, 1.6, .66, .68, .04, 3.1], [6.8, 1.36, .5, .52, .02, 2.8]], 56) },
    { name: 'canopy', surface: 'glass', geometry: loft([[-6.3, .05, .05, .05, .5, 2], [-5.5, .4, .42, .1, .56, 2], [-4.3, .54, .72, .1, .62, 2], [-3, .5, .68, .1, .72, 2], [-1.6, .3, .36, .1, .86, 2], [-.5, .06, .06, .05, .95, 2]], 32) },
    { name: 'spine', surface: 'body', geometry: loft([[-1.4, .14, .1, .1, 1, 2], [.4, .3, .24, .2, .92, 2], [3, .3, .2, .2, .78, 2], [6.2, .1, .08, .1, .52, 2]], 20) },
  ];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'left' : 'right';
    parts.push(
      { name: `${side} intake`, surface: 'body', geometry: loft([[-2.9, .34, .42, .46, -.12, 5], [-2.2, .42, .5, .54, -.12, 5], [0, .5, .52, .56, -.1, 4], [3, .42, .4, .44, -.04, 3], [5.4, .16, .2, .2, 0, 2]], 28, s * 1.42) },
      { name: `${side} wing`, surface: 'wing', geometry: wing([s * 1.3, .06, -.6, 5], [s * 7.3, .12, -1.6, .9], .2) },
      { name: `${side} root extension`, surface: 'wing', geometry: wing([s, .02, -4.6, .6], [s * 1.75, .05, -1.5, .6], .09) },
      { name: `${side} canard`, surface: 'tail', geometry: wing([s * .8, .2, -5.7, -4.1], [s * 2.9, .42, -4.5, -3.9], .07) },
      { name: `${side} fin`, surface: 'tail', geometry: wing([s * 1.15, .4, 3.6, 6.9], [s * 2.45, 3.1, 6.2, 7.7], .12) },
      { name: `${side} tailplane`, surface: 'wing', geometry: wing([s * 1.3, 0, 5.2, 7.6], [s * 3.6, -.12, 6.9, 8.2], .09) },
      { name: `${side} wingtip pod`, surface: 'dark', geometry: loft([[-2.7, .02, .02, .02, .12, 2], [-2, .1, .1, .1, .12, 2], [1.2, .1, .1, .1, .12, 2], [1.8, .03, .03, .03, .12, 2]], 12, s * 7.35) },
    );
  }
  return parts;
}
