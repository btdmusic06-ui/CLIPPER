import * as T from 'three';

const side = new T.Vector3();
const up = new T.Vector3();
const along = new T.Vector3();

/** A round or flat tube that follows moving points: ropes, scarves, hoses. */
export class Strand {
  readonly geometry = new T.BufferGeometry();
  private readonly position: Float32Array;
  private readonly normal: Float32Array;

  constructor(private readonly count: number, private readonly width: (t: number) => number, private readonly depth: (t: number) => number, private readonly around = 8) {
    const total = count * (around + 1);
    this.position = new Float32Array(total * 3);
    this.normal = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    const index: number[] = [];
    for (let i = 0; i < count; i += 1) {
      for (let j = 0; j <= around; j += 1) {
        const n = i * (around + 1) + j;
        uv[n * 2] = i / (count - 1);
        uv[n * 2 + 1] = j / around;
        if (i < count - 1 && j < around) index.push(n, n + 1, n + around + 1, n + 1, n + around + 2, n + around + 1);
      }
    }
    this.geometry.setAttribute('position', new T.BufferAttribute(this.position, 3).setUsage(T.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new T.BufferAttribute(this.normal, 3).setUsage(T.DynamicDrawUsage));
    this.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
  }

  update(points: readonly T.Vector3[], across: T.Vector3): void {
    for (let i = 0; i < this.count; i += 1) {
      const p = points[i]!;
      along.subVectors(points[Math.min(this.count - 1, i + 1)]!, points[Math.max(0, i - 1)]!).normalize();
      side.copy(across).addScaledVector(along, -across.dot(along)).normalize();
      up.crossVectors(along, side);
      const t = i / (this.count - 1);
      const w = this.width(t);
      const d = this.depth(t);
      for (let j = 0; j <= this.around; j += 1) {
        const a = (j / this.around) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const n = (i * (this.around + 1) + j) * 3;
        this.position[n] = p.x + side.x * c * w + up.x * s * d;
        this.position[n + 1] = p.y + side.y * c * w + up.y * s * d;
        this.position[n + 2] = p.z + side.z * c * w + up.z * s * d;
        const nx = side.x * c * d + up.x * s * w;
        const ny = side.y * c * d + up.y * s * w;
        const nz = side.z * c * d + up.z * s * w;
        const l = Math.hypot(nx, ny, nz) || 1;
        this.normal[n] = nx / l;
        this.normal[n + 1] = ny / l;
        this.normal[n + 2] = nz / l;
      }
    }
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.attributes.normal!.needsUpdate = true;
  }
}

/** Points joined by fixed lengths, moved by gravity and wind. */
export class Chain {
  readonly points: T.Vector3[];
  private readonly last: T.Vector3[];
  /** Points that cannot move. */
  readonly pinned = new Set<number>();

  constructor(points: T.Vector3[], private readonly length: number, readonly gravity = 9.8, private readonly drag = 0.02) {
    this.points = points.map((p) => p.clone());
    this.last = points.map((p) => p.clone());
  }
  place(points: readonly T.Vector3[]): void {
    points.forEach((p, i) => {
      this.points[i]!.copy(p);
      this.last[i]!.copy(p);
    });
  }
  step(dt: number, push?: (i: number, p: T.Vector3) => readonly [number, number, number], passes = 6): void {
    this.points.forEach((p, i) => {
      const q = this.last[i]!;
      if (this.pinned.has(i)) {
        q.copy(p);
        return;
      }
      const [fx, fy, fz] = push?.(i, p) ?? [0, 0, 0];
      const k = 1 - this.drag;
      const x = p.x + (p.x - q.x) * k + fx * dt * dt;
      const y = p.y + (p.y - q.y) * k + (fy - this.gravity) * dt * dt;
      const z = p.z + (p.z - q.z) * k + fz * dt * dt;
      q.copy(p);
      p.set(x, y, z);
    });
    for (let n = 0; n < passes; n += 1) {
      for (let i = 0; i < this.points.length - 1; i += 1) {
        const a = this.points[i]!;
        const b = this.points[i + 1]!;
        along.subVectors(b, a);
        const l = along.length() || 1e-6;
        const fixedA = this.pinned.has(i);
        const fixedB = this.pinned.has(i + 1);
        if (fixedA && fixedB) continue;
        along.multiplyScalar((l - this.length) / l / (fixedA || fixedB ? 1 : 2));
        if (!fixedA) a.add(along);
        if (!fixedB) b.sub(along);
      }
    }
  }
}
