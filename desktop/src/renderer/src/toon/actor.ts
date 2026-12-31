import * as T from 'three';
import { FACE, FACE_KEYS, FACE_SIZE, MOODS, drawFace, speechAt, type Face, type Mood, type Word } from './face';
import { box, brush, canvasTexture, clamp, hash, ink, lathe, mesh, mix, seeded, shade, smooth, toon, v3, wobble } from './look';
import { BODY, BODY_KEYS, SUDDEN, TRAVEL, poseFor, type Body, type MoveName } from './moves';
import { disposeAll } from './place';
import { Chain, Strand } from './strand';

export type HairStyle = 'swoop' | 'bun' | 'curly' | 'cap' | 'none';
/** A character's look. The same recipe always builds the same character. */
export interface CastMember {
  id: string;
  name: string;
  skin: string;
  hair: HairStyle;
  hairColor: string;
  jacket: string;
  trim: string;
  shoes: string;
  scarf: string | null;
  glasses: boolean;
  /** This character's own voice; without one the film's voice speaks. */
  voice?: { id: string; rate: number; pitch: number };
}

const LEG = 0.284;
const ARM = 0.285;
const HIP = 0.66;
const CHEST = 0.95;
const HEAD = 0.345;
const LIMB = '#2a1e2c';

/** A bending limb: one skin over two bones. */
class Limb {
  readonly upper = new T.Bone();
  readonly lower = new T.Bone();
  readonly end = new T.Object3D();
  private readonly dir = v3();
  private readonly mid = v3();
  private readonly pole = v3();
  private readonly d0 = v3();
  private readonly d1 = v3();
  private readonly q = new T.Quaternion();

  constructor(parent: T.Object3D, private readonly length: number, thick: number, thin: number) {
    const total = length * 2;
    const rings = 22;
    const geometry = new T.CylinderGeometry(1, 1, total, 10, rings, true);
    geometry.translate(0, -length, 0);
    const p = geometry.attributes.position!;
    const skinIndex: number[] = [];
    const skinWeight: number[] = [];
    for (let i = 0; i < p.count; i += 1) {
      const d = -p.getY(i);
      const r = mix(thick, thin, d / total);
      p.setX(i, p.getX(i) * r);
      p.setZ(i, p.getZ(i) * r);
      const w = smooth(length * 0.68, length * 1.32, d);
      skinIndex.push(0, 1, 0, 0);
      skinWeight.push(1 - w, w, 0, 0);
    }
    geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(skinWeight, 4));
    this.lower.position.y = -length;
    this.upper.add(this.lower);
    this.end.position.y = -length;
    this.lower.add(this.end);
    const skin = new T.SkinnedMesh(geometry, toon({ color: LIMB, rim: 0.9 }));
    skin.add(this.upper);
    skin.bind(new T.Skeleton([this.upper, this.lower]));
    skin.castShadow = skin.receiveShadow = true;
    skin.frustumCulled = false;
    parent.add(skin);
  }

  /** Reaches from `from` to `to`, bending toward `pole`. */
  aim(from: T.Vector3, to: T.Vector3, pole: T.Vector3): void {
    const l = this.length;
    this.dir.subVectors(to, from);
    const raw = this.dir.length() || 1e-5;
    const stretch = clamp(raw / (l * 1.985), 1, 1.18);
    const reach = Math.min(raw, l * 1.985 * stretch);
    const len = l * stretch;
    this.dir.divideScalar(raw);
    this.pole.copy(pole).addScaledVector(this.dir, -pole.dot(this.dir)).normalize();
    const h = Math.sqrt(Math.max(0, len * len - (reach / 2) ** 2));
    this.mid.copy(from).addScaledVector(this.dir, reach / 2).addScaledVector(this.pole, h);
    this.d0.subVectors(this.mid, from).normalize();
    this.d1.copy(from).addScaledVector(this.dir, reach).sub(this.mid).normalize();
    this.upper.position.copy(from);
    this.upper.quaternion.setFromUnitVectors(DOWN, this.d0);
    // The lower bone turns on from the upper one, so the skin never twists.
    this.q.setFromUnitVectors(this.d0, this.d1);
    this.lower.quaternion.copy(this.upper.quaternion).invert().multiply(this.q).multiply(this.upper.quaternion);
    this.upper.scale.set(1, stretch, 1);
  }
}
const DOWN = v3(0, -1, 0);

function hairGeometry(style: HairStyle): T.BufferGeometry[] {
  const out: T.BufferGeometry[] = [];
  const R = HEAD * 1.035;
  const at = (theta: number, phi: number, lift: number): T.Vector3 => v3(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi)).multiplyScalar(R * lift);
  // The cap follows the hairline: high over the face, low at the back. Its edge folds under, so it has thickness.
  const cap = new T.SphereGeometry(R, 112, 44);
  const p = cap.attributes.position!;
  const uv = cap.attributes.uv!;
  const line = (phi: number): number => mix(0.98, 2.2, smooth(0.5, 1.75, Math.abs(phi)));
  for (let i = 0; i < p.count; i += 1) {
    // From the grid, not the position: at the poles every column shares one point.
    const turn = (uv.getX(i) - 0.25) * Math.PI * 2;
    const phi = Math.atan2(Math.sin(turn), Math.cos(turn));
    const down = 1 - uv.getY(i);
    const along = Math.min(1, down / 0.88);
    const under = clamp((down - 0.88) / 0.12);
    const to = at(along * line(phi) + Math.sin(under * Math.PI) * 0.012, phi, 1.095 + 0.012 * Math.sin(along * Math.PI) - under * 0.16);
    p.setXYZ(i, to.x, to.y, to.z);
    // Strokes run from the crown down.
    uv.setXY(i, down * 0.8, uv.getX(i) * 6);
  }
  cap.computeVertexNormals();
  out.push(cap);
  const lock = (from: readonly [number, number], to: readonly [number, number], width: number, puff: number, flick = 0): void => {
    const n = 14;
    const strand = new Strand(n, (t) => width * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.5 + 0.12) * Math.PI * 0.5)) * (1 - t ** 3 * 0.97), (t) => width * 0.52 * (1 - t ** 2 * 0.94), 10);
    const points = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return at(mix(from[0], to[0], t), mix(from[1], to[1], t), 1.0 + puff * Math.sin(t * Math.PI * 0.8) + flick * t ** 3);
    });
    const mid = at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 1);
    strand.update(points, v3().crossVectors(mid, v3().subVectors(points[n - 1]!, points[0]!)).normalize());
    out.push(strand.geometry);
  };
  if (style === 'swoop') {
    // A fringe swept to one side, with a cowlick on top.
    for (const [a, b, w, f] of [[-0.95, 0.62, 0.1, 0.05], [-0.62, 0.3, 0.115, 0.06], [-0.28, -0.02, 0.12, 0.05], [0.08, -0.36, 0.115, 0.04], [0.42, -0.72, 0.1, 0.06]] as const) lock([0.35, a + 0.5], [1.06 + Math.abs(b) * 0.4, b], w, 0.13, f);
    for (const s of [-1, 1]) {
      lock([0.6, s * 1.2], [1.62, s * 1.12], 0.085, 0.1, 0.05);
      lock([0.6, s * 1.7], [2.05, s * 1.6], 0.11, 0.12, 0.1);
      lock([0.6, s * 2.3], [2.38, s * 2.15], 0.13, 0.12, 0.1);
      lock([0.6, s * 2.75], [2.42, s * 2.65], 0.12, 0.12, 0.1);
    }
    lock([0.6, 3.1], [2.45, 3.1], 0.13, 0.12, 0.1);
    lock([0.2, 0.6], [0.55, -1.4], 0.075, 0.2, 0.42);
    lock([0.25, 2.2], [0.5, 1.5], 0.06, 0.16, 0.36);
  } else if (style === 'bun') {
    for (const s of [-1, 1]) {
      lock([0.2, s * 0.2], [1.25, s * 0.78], 0.13, 0.08);
      lock([0.3, s * 0.7], [1.72, s * 1.1], 0.09, 0.07, 0.06);
      lock([0.4, s * 1.6], [1.8, s * 1.7], 0.13, 0.08);
      lock([0.5, s * 2.5], [1.9, s * 2.5], 0.14, 0.08);
    }
    const bun = new T.SphereGeometry(HEAD * 0.42, 28, 18);
    bun.scale(1, 0.86, 1);
    bun.translate(0, HEAD * 1.3, -HEAD * 0.22);
    out.push(bun);
    const tie = new T.TorusGeometry(HEAD * 0.26, HEAD * 0.07, 10, 28);
    tie.rotateX(Math.PI / 2 - 0.2);
    tie.translate(0, HEAD * 1.0, -HEAD * 0.16);
    out.push(tie);
  } else if (style === 'curly') {
    const random = seeded(5);
    for (let i = 0; i < 46; i += 1) {
      const theta = Math.acos(1 - (i + 0.5) / 46 * 1.35);
      const phi = i * 2.39996;
      const front = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI);
      if (theta > 0.92 && front < 1.0) continue;
      const curl = new T.SphereGeometry(HEAD * (0.24 + random() * 0.09), 14, 10);
      const c = at(theta, phi, 1.06);
      curl.translate(c.x, c.y, c.z);
      out.push(curl);
    }
  }
  return out;
}

function jacketTexture(member: CastMember): T.CanvasTexture {
  return canvasTexture(1024, 512, (g, w, h) => {
    brush(g, w, h, member.jacket, 11, { strength: 0.1, count: 260 });
    const line = shade(member.jacket, -0.6);
    // u = 0.25 faces forward on a lathe turned a quarter turn.
    const front = w * 0.5;
    g.fillStyle = shade(member.jacket, -0.22);
    g.fillRect(0, h * 0.86, w, h * 0.14);
    g.strokeStyle = shade(member.jacket, -0.42);
    g.lineWidth = 3;
    for (let x = 0; x < w; x += 15) {
      g.beginPath();
      g.moveTo(x, h * 0.87);
      g.lineTo(x, h);
      g.stroke();
    }
    g.fillStyle = member.trim;
    g.fillRect(0, h * 0.4, w, h * 0.1);
    g.strokeStyle = line;
    g.lineWidth = 6;
    g.strokeRect(-10, h * 0.4, w + 20, h * 0.1);
    g.fillStyle = shade(member.jacket, -0.28);
    g.fillRect(front - 11, 0, 22, h);
    g.fillStyle = '#efe2b8';
    for (let y = 8; y < h; y += 17) g.fillRect(front - 5 + (y % 2 ? 0 : 2), y, 9, 8);
    g.lineWidth = 7;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(front + s * 62, h * 0.8);
      g.quadraticCurveTo(front + s * 96, h * 0.74, front + s * 116, h * 0.6);
      g.stroke();
    }
    // A small star patch.
    g.translate(front + 92, h * 0.27);
    g.beginPath();
    for (let i = 0; i < 10; i += 1) g[i ? 'lineTo' : 'moveTo'](Math.sin((i * Math.PI) / 5) * (i % 2 ? 11 : 26) * 0.62, -Math.cos((i * Math.PI) / 5) * (i % 2 ? 11 : 26));
    g.closePath();
    g.fillStyle = member.trim;
    g.fill();
    g.stroke();
  });
}

interface Cue {
  at: number;
  move?: MoveName;
  mood?: Mood;
  /** Walks here, taking until `until`. */
  to?: readonly [number, number];
  until?: number;
  /** Turns to this heading in radians; 0 faces +z. */
  turn?: number;
  /** Looks at a point, or back to the camera with null. */
  look?: readonly [number, number, number] | null;
}
export type { Cue };

const tmp = v3();
const tmp2 = v3();
const pole = v3();

export class Actor {
  readonly root = new T.Group();
  readonly head = new T.Group();
  readonly handL = new T.Group();
  readonly handR = new T.Group();
  /** World position of what the eyes follow. */
  readonly gaze = v3(0, 1.4, 10);
  /** Extra height, set by jumps and falls in the scene. */
  lift = 0;
  private readonly body = new T.Group();
  private readonly hips = new T.Bone();
  private readonly spine = new T.Bone();
  private readonly chest = new T.Bone();
  private readonly arms: [Limb, Limb];
  private readonly legs: [Limb, Limb];
  private readonly feet: [T.Group, T.Group];
  private readonly now: Body = { ...BODY };
  private readonly vel: Body = Object.fromEntries(BODY_KEYS.map((k) => [k, 0])) as Body;
  private readonly face: Face = { ...FACE };
  private readonly faceVel: Face = Object.fromEntries(FACE_KEYS.map((k) => [k, 0])) as unknown as Face;
  private readonly canvas = document.createElement('canvas');
  private readonly skin: T.CanvasTexture;
  private readonly cheek: string;
  private readonly tail: Strand | null = null;
  private readonly cloth: Chain | null = null;
  private readonly eyes: [number, number] = [0, 0];
  private readonly seed: number;
  private readonly blob: T.Mesh;
  private move: MoveName = 'stand';
  private mood: Mood = 'calm';
  private moveAt = 0;
  private distance = 0;
  private speed = 0;
  private heading = 0;
  private turnTo = 0;
  private time = 0;
  private talk = 0;
  private lastX = 0;
  private lastZ = 0;
  private looking: readonly [number, number, number] | null = null;
  private walk: { from: [number, number]; to: readonly [number, number]; start: number; end: number } | null = null;

  constructor(readonly member: CastMember, index = 0) {
    this.seed = index * 7 + 1;
    this.cheek = '#ff8f8a';
    this.root.add(this.body);

    // Body: one jacket over three bones.
    const outline: Array<[number, number]> = [[0.02, 0.555], [0.13, 0.558], [0.172, 0.585], [0.188, 0.64], [0.196, 0.74], [0.194, 0.85], [0.184, 0.95], [0.163, 1.04], [0.125, 1.105], [0.07, 1.14], [0.02, 1.15]];
    const curve = new T.CatmullRomCurve3(outline.map(([x, y]) => v3(x, y)));
    const shell = lathe(curve.getPoints(34).map((p) => [Math.max(0.001, p.x), p.y] as const), 44);
    shell.rotateY(Math.PI);
    shell.scale(1.04, 1, 0.9);
    const at = shell.attributes.position!;
    const index4: number[] = [];
    const weight4: number[] = [];
    for (let i = 0; i < at.count; i += 1) {
      const y = at.getY(i);
      const a = smooth(0.62, 0.84, y);
      const b = smooth(0.8, 1.02, y);
      index4.push(0, 1, 2, 0);
      weight4.push(1 - a, a * (1 - b), a * b, 0);
    }
    shell.setAttribute('skinIndex', new T.Uint16BufferAttribute(index4, 4));
    shell.setAttribute('skinWeight', new T.Float32BufferAttribute(weight4, 4));
    this.hips.position.y = HIP;
    this.spine.position.y = 0.1;
    this.chest.position.y = CHEST - HIP - 0.1;
    this.hips.add(this.spine);
    this.spine.add(this.chest);
    this.body.add(this.hips);
    this.body.updateMatrixWorld(true);
    const jacket = new T.SkinnedMesh(shell, toon({ map: jacketTexture(member), rim: 0.75 }));
    jacket.frustumCulled = false;
    jacket.castShadow = jacket.receiveShadow = true;
    this.body.add(jacket);
    jacket.bind(new T.Skeleton([this.hips, this.spine, this.chest]));
    ink(jacket);

    // Head.
    this.canvas.width = this.canvas.height = FACE_SIZE;
    this.skin = new T.CanvasTexture(this.canvas);
    this.skin.colorSpace = T.SRGBColorSpace;
    this.skin.anisotropy = 8;
    this.skin.generateMipmaps = true;
    this.skin.minFilter = T.LinearMipmapLinearFilter;
    const ball = new T.SphereGeometry(HEAD, 128, 96);
    const bp = ball.attributes.position!;
    const buv = ball.attributes.uv!;
    for (let i = 0; i < bp.count; i += 1) {
      tmp.set(bp.getX(i), bp.getY(i), bp.getZ(i)).normalize();
      const angle = Math.acos(clamp(tmp.z, -1, 1));
      const r = (angle / ((100 * Math.PI) / 180)) * 0.5;
      const flat = Math.hypot(tmp.x, tmp.y) || 1;
      buv.setXY(i, 0.5 + (tmp.x / flat) * r, 0.5 + (tmp.y / flat) * r);
      // A touch of cheek and chin instead of a perfect ball.
      const low = smooth(0.2, -0.7, tmp.y);
      bp.setXYZ(i, bp.getX(i) * (1.03 + low * 0.025), bp.getY(i) * 0.985, bp.getZ(i) * (1 - low * 0.02));
    }
    ball.computeVertexNormals();
    this.head.position.y = HEAD * 0.9 + 0.185;
    this.chest.add(this.head);
    ink(mesh(ball, toon({ map: this.skin, rim: 0.5 }), this.head));
    const hairMaterial = toon({ map: canvasTexture(256, 128, (g, w, h) => {
      const fill = g.createLinearGradient(0, 0, w, 0);
      for (const [at, tone] of [[0, -0.34], [0.26, -0.06], [0.44, 0.3], [0.56, 0.02], [1, -0.4]] as const) fill.addColorStop(at, shade(member.hairColor, tone));
      g.fillStyle = fill;
      g.fillRect(0, 0, w, h);
      const random = seeded(4);
      for (let i = 0; i < 60; i += 1) {
        g.globalAlpha = 0.12 + random() * 0.2;
        g.strokeStyle = shade(member.hairColor, random() < 0.5 ? -0.5 : 0.35);
        g.lineWidth = 0.6 + random() * 2;
        const y = random() * h;
        g.beginPath();
        g.moveTo(random() * w * 0.4, y);
        g.lineTo(w * (0.5 + random() * 0.5), y + (random() - 0.5) * 6);
        g.stroke();
      }
    }), rim: 0.9 });
    for (const geometry of member.hair === 'none' || member.hair === 'cap' ? [] : hairGeometry(member.hair)) ink(mesh(geometry, hairMaterial, this.head), 0.0036);
    if (member.hair === 'cap') {
      const cloth = toon({ color: member.hairColor, rim: 0.9 });
      const dome = lathe([...Array.from({ length: 18 }, (_, i) => [Math.max(0.003, Math.sin((i / 17) * 1.5) * 1.1), 0.22 + Math.cos((i / 17) * 1.5) * 0.95] as const), [0.92, 0.27] as const].map(([x, y]) => [x * HEAD, y * HEAD] as const), 72);
      const hat = new T.Group();
      hat.rotation.x = -0.16;
      this.head.add(hat);
      ink(mesh(dome, cloth, hat));
      ink(mesh(new T.TorusGeometry(HEAD * 1.075, HEAD * 0.045, 10, 72), toon({ color: shade(member.hairColor, -0.3), rim: 0.6 }), hat, [0, HEAD * 0.3, 0])).rotation.x = Math.PI / 2;
      ink(mesh(new T.SphereGeometry(HEAD * 0.09, 18, 12), toon({ color: shade(member.hairColor, -0.3) }), hat, [0, HEAD * 1.18, 0]));
      const brim = new T.SphereGeometry(HEAD * 0.84, 48, 20);
      brim.scale(1, 0.09, 0.78);
      const peak = ink(mesh(brim, toon({ color: shade(member.hairColor, -0.12), rim: 0.6 }), hat, [0, HEAD * 0.3, HEAD * 0.92]));
      peak.rotation.x = 0.42;
    }
    if (member.glasses) {
      const rim = toon({ color: '#2b1c2e', rim: 1 });
      for (const s of [-1, 1]) {
        const ring = mesh(new T.TorusGeometry(0.088, 0.012, 10, 36), rim, this.head, [s * 0.125, -0.002, HEAD * 0.95]);
        ring.rotation.y = s * 0.36;
      }
      mesh(new T.CapsuleGeometry(0.01, 0.045, 4, 8), rim, this.head, [0, 0.01, HEAD * 1.03]).rotation.z = Math.PI / 2;
    }

    this.arms = [new Limb(this.body, ARM, 0.033, 0.028), new Limb(this.body, ARM, 0.033, 0.028)];
    this.legs = [new Limb(this.body, LEG, 0.041, 0.034), new Limb(this.body, LEG, 0.041, 0.034)];
    [this.handL, this.handR].forEach((hand, i) => {
      const s = i ? -1 : 1;
      const glove = toon({ color: LIMB, rim: 1 });
      const palm = mesh(new T.SphereGeometry(0.054, 20, 14), glove, hand);
      palm.scale.set(0.82, 1.08, 0.95);
      const thumb = mesh(new T.CapsuleGeometry(0.017, 0.034, 4, 10), glove, hand, [-s * 0.034, 0.012, 0.036]);
      thumb.rotation.set(0.7, 0, s * 0.55);
      this.body.add(hand);
    });
    const shoe = toon({ color: member.shoes, rim: 0.8 });
    const sole = toon({ color: '#fff3df', rim: 0.3 });
    this.feet = [0, 1].map(() => {
      const foot = new T.Group();
      const upper = new T.SphereGeometry(0.075, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
      upper.scale(0.88, 1.0, 1.5);
      ink(mesh(upper, shoe, foot, [0, 0.035, 0.045]), 0.0036);
      const base = new T.CylinderGeometry(0.075, 0.078, 0.034, 30);
      base.scale(0.93, 1, 1.52);
      ink(mesh(base, sole, foot, [0, 0.017, 0.045]), 0.0036);
      for (const z of [0.058, 0.082]) {
        const lace = mesh(new T.TorusGeometry(0.052, 0.0065, 8, 18, Math.PI), sole, foot, [0, 0.055 - (z - 0.058) * 0.5, z]);
        lace.rotation.x = -0.35;
      }
      this.body.add(foot);
      return foot;
    }) as [T.Group, T.Group];

    if (member.scarf) {
      const cloth = toon({ color: member.scarf, rim: 0.8 });
      const wrap = new T.TorusGeometry(0.115, 0.048, 14, 36);
      wrap.rotateX(Math.PI / 2);
      wrap.scale(1.12, 1.1, 1);
      const ring = ink(mesh(wrap, cloth, this.chest, [0, 0.165, 0.005]), 0.0036);
      ring.rotation.set(0.1, 0, 0.08);
      const second = ink(mesh(wrap, cloth, this.chest, [0, 0.125, 0.012]), 0.0036);
      second.rotation.set(0.16, 0, -0.1);
      second.scale.setScalar(1.1);
      const n = 11;
      this.tail = new Strand(n, (t) => 0.052 + 0.02 * t, () => 0.013, 10);
      const tailMesh = mesh(this.tail.geometry, toon({ rim: 0.7, map: canvasTexture(256, 64, (g, w, h) => {
        brush(g, w, h, member.scarf!, 3);
        g.fillStyle = member.trim;
        for (const x of [0.62, 0.74, 0.86]) g.fillRect(w * x, 0, w * 0.055, h);
      }) }));
      tailMesh.frustumCulled = false;
      ink(tailMesh, 0.0034);
      this.cloth = new Chain(Array.from({ length: n }, () => v3()), 0.052, 5, 0.06);
      this.cloth.pinned.add(0);
      this.cloth.pinned.add(1);
      // The tail hangs in the scene, not on the body, so it trails behind.
      this.extras.push(tailMesh);
    }

    this.blob = new T.Mesh(new T.CircleGeometry(0.3, 32), new T.MeshBasicMaterial({ color: 0x1b0d22, transparent: true, opacity: 0.34, depthWrite: false, map: canvasTexture(64, 64, (g) => {
      const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      fill.addColorStop(0, '#fff');
      fill.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fill;
      g.fillRect(0, 0, 64, 64);
    }) }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = 1;
    this.extras.push(this.blob);
  }
  /** The pose a gesture started from, while it winds up. */
  private windUp: Body | null = null;
  /** Things that live in the scene beside the body. */
  readonly extras: T.Object3D[] = [];

  /** Puts the character at the start of a scene. */
  reset(x: number, z: number, heading: number, move: MoveName, mood: Mood, ground: (x: number, z: number) => number): void {
    this.time = 0;
    this.move = move;
    this.mood = mood;
    this.moveAt = -3;
    this.windUp = null;
    this.distance = this.seed * 0.37;
    this.speed = 0;
    this.lift = 0;
    this.heading = this.turnTo = heading;
    this.walk = null;
    this.looking = null;
    this.talk = 0;
    this.root.position.set(x, ground(x, z), z);
    this.lastX = x;
    this.lastZ = z;
    Object.assign(this.now, poseFor(move, this.context()));
    for (const k of BODY_KEYS) this.vel[k] = 0;
    Object.assign(this.face, FACE, MOODS[mood]);
    for (const k of FACE_KEYS) this.faceVel[k] = 0;
    this.eyes[0] = this.eyes[1] = 0;
    this.solve();
    if (this.cloth) {
      const start = this.collar();
      const back = tmp2.set(0, 0, -1).applyQuaternion(this.root.quaternion);
      this.cloth.place(this.cloth.points.map((_, i) => start.clone().addScaledVector(back, 0.03 * i).add(v3(0, -0.042 * i, 0))));
    }
  }
  private context(): Parameters<typeof poseFor>[1] {
    return { t: this.time - this.moveAt, time: this.time, distance: this.distance, speed: this.speed, talk: this.talk, seed: this.seed };
  }
  play(cue: Cue): void {
    if (cue.move && cue.move !== this.move) {
      this.windUp = SUDDEN.has(cue.move) || TRAVEL.has(cue.move) || TRAVEL.has(this.move) ? null : { ...this.now };
      this.move = cue.move;
      this.moveAt = this.time;
    }
    if (cue.mood) this.mood = cue.mood;
    if (cue.turn !== undefined) this.turnTo = cue.turn;
    if (cue.look !== undefined) this.looking = cue.look;
    if (cue.to) {
      this.walk = { from: [this.root.position.x, this.root.position.z], to: cue.to, start: this.time, end: Math.max(this.time + 0.1, cue.until ?? this.time + 1.5) };
      const dx = cue.to[0] - this.root.position.x;
      const dz = cue.to[1] - this.root.position.z;
      if (cue.turn === undefined && Math.hypot(dx, dz) > 0.05) this.turnTo = Math.atan2(dx, dz);
    }
  }
  private collar(): T.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.chest.localToWorld(v3(-0.07, 0.13, -0.125));
  }

  step(dt: number, ground: (x: number, z: number) => number, camera: T.Vector3, words: readonly Word[] | null, wind: readonly [number, number, number], still = false): void {
    if (still) this.time -= dt;
    this.time += dt;
    const at = this.root.position;
    if (this.walk) {
      const { from, to, start, end } = this.walk;
      const k = clamp((this.time - start) / (end - start));
      // Moves at an even pace so planted feet do not slide.
      at.x = mix(from[0], to[0], k);
      at.z = mix(from[1], to[1], k);
      if (k >= 1) this.walk = null;
    }
    const moved = Math.hypot(at.x - this.lastX, at.z - this.lastZ);
    this.distance += moved;
    this.speed = mix(this.speed, moved / dt, 0.2);
    this.lastX = at.x;
    this.lastZ = at.z;
    at.y = ground(at.x, at.z) + this.lift;
    let turn = this.turnTo - this.heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.heading += turn * (1 - Math.exp(-dt * 9));
    this.root.rotation.y = this.heading;

    const speech = words ? speechAt(words, this.time) : null;
    this.talk = mix(this.talk, speech ? 0.5 + speech.open * 0.6 : 0, 1 - Math.exp(-dt * 9));
    const want = poseFor(this.move, this.context());
    // A small move the other way first, then the gesture, then the springs settle.
    if (this.windUp && this.time - this.moveAt < 0.11) {
      for (const k of BODY_KEYS) if (k[0] !== 'f' && k !== 'up') want[k] = this.windUp[k] - (want[k] - this.windUp[k]) * 0.24;
    } else this.windUp = null;
    const travel = TRAVEL.has(this.move);
    const since = this.time - this.moveAt;
    const substeps = 2;
    const h = dt / substeps;
    for (let n = 0; n < substeps; n += 1) {
      for (const k of BODY_KEYS) {
        const foot = k[0] === 'f' || k === 'up';
        if (travel && (foot || k === 'hy')) {
          // Catches the walk cycle quickly, then follows it exactly.
          this.now[k] = mix(this.now[k], want[k], since > 0.22 ? 1 : 1 - Math.exp(-h * 22));
          this.vel[k] = 0;
          continue;
        }
        const hand = k[0] === 'l' || k[0] === 'r' || k[0] === 'e';
        const w = foot ? 19 : hand ? 15.5 : k[0] === 'n' ? 11.5 : 13;
        const damp = foot ? 0.95 : hand ? 0.58 : 0.66;
        this.vel[k] += (w * w * (want[k] - this.now[k]) - 2 * damp * w * this.vel[k]) * h;
        this.now[k] += this.vel[k] * h;
      }
    }

    // Face.
    const goal: Face = { ...FACE, ...MOODS[this.mood] };
    if (speech) {
      const energy = 0.75 + Math.min(0.45, goal.mouthOpen * 0.5);
      goal.mouthOpen = speech.open * energy;
      goal.mouthWide = mix(goal.mouthWide, speech.wide, 0.7);
      goal.round = speech.round;
      goal.browY += speech.open > 0.7 ? 0.22 : 0;
    }
    for (const k of FACE_KEYS) {
      const mouth = k === 'mouthOpen' || k === 'mouthWide' || k === 'round';
      const w = mouth && speech ? 46 : 21;
      this.faceVel[k] += (w * w * (goal[k] - this.face[k]) - 2 * 0.8 * w * this.faceVel[k]) * dt;
      this.face[k] += this.faceVel[k] * dt;
    }

    if (this.looking) this.gaze.lerp(tmp.set(...this.looking), 1 - Math.exp(-dt * 14));
    else this.gaze.lerp(camera, 1 - Math.exp(-dt * 14));
    this.solve();

    if (this.cloth && this.tail) {
      const start = this.collar();
      const back = tmp2.set(-0.25, -0.35, -1).applyQuaternion(this.chest.getWorldQuaternion(new T.Quaternion()));
      const points = this.cloth.points;
      points[0]!.copy(start);
      points[1]!.copy(start).addScaledVector(back.normalize(), 0.052);
      const gust = 0.6 + 0.6 * wobble(this.time * 1.7, 8);
      this.cloth.step(dt, (i) => [wind[0] * gust + wobble(this.time * 3 + i * 0.35, 4) * 1.6, wind[1] * gust + wobble(this.time * 2.6 + i * 0.4, 5) * 1.4, wind[2] * gust]);
      // Keeps the cloth outside the body.
      this.chest.getWorldPosition(tmp);
      for (let i = 2; i < points.length; i += 1) {
        const p = points[i]!;
        const dx = p.x - tmp.x;
        const dz = p.z - tmp.z;
        const d = Math.hypot(dx, dz);
        if (p.y > tmp.y - 0.45 && p.y < tmp.y + 0.12 && d < 0.23) {
          p.x = tmp.x + (dx / (d || 1)) * 0.23;
          p.z = tmp.z + (dz / (d || 1)) * 0.23;
        }
      }
    }
    this.blob.position.set(at.x, ground(at.x, at.z) + 0.012, at.z);
  }

  /** Places every bone from the current pose. */
  private solve(): void {
    const b = this.now;
    this.body.scale.set(1 - b.sq * 0.6, 1 + b.sq, 1 - b.sq * 0.6);
    this.body.position.y = b.up;
    this.hips.position.set(b.hx, HIP + b.hy, b.hz);
    this.hips.rotation.set(b.hp, b.ht, b.hr, 'YXZ');
    this.spine.rotation.set(b.sp * 0.5, b.st * 0.5, b.sr * 0.5, 'YXZ');
    this.chest.rotation.set(b.sp * 0.5, b.st * 0.5, b.sr * 0.5, 'YXZ');
    this.root.updateMatrixWorld(true);
    const toBody = this.body.worldToLocal.bind(this.body);

    // The head keeps most of its aim when the chest turns.
    this.head.rotation.set(b.np - b.sp * 0.35, b.ny - (b.st + b.ht) * 0.5, b.nr, 'YXZ');
    this.head.updateMatrixWorld(true);
    tmp.copy(this.gaze);
    this.head.worldToLocal(tmp).normalize();
    if (tmp.z < 0.15) tmp.z = 0.15;
    const ex = clamp(Math.atan2(tmp.x, tmp.z) / 0.8, -1, 1);
    const ey = clamp(-Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)) / 0.7, -1, 1);
    // Eyes jump between points instead of gliding.
    const dart = 0.12 * (hash(Math.floor(this.time * 1.3) + this.seed) - 0.5);
    this.eyes[0] = mix(this.eyes[0], ex + dart, 0.35);
    this.eyes[1] = mix(this.eyes[1], ey, 0.35);

    const target = v3();
    for (const i of [0, 1] as const) {
      const s = i ? -1 : 1;
      const shoulder = toBody(this.chest.localToWorld(v3(s * 0.168, 0.075, 0)));
      target.set(i ? b.rx : b.lx, i ? b.ry : b.ly, i ? b.rz : b.lz);
      // Hands follow half of the chest's turn, which keeps poses readable.
      const world = this.chest.localToWorld(target.clone());
      toBody(world);
      const out = i ? b.er : b.el;
      pole.set(s * (0.25 + out * 0.9), out > 1 ? (out - 1) * 0.9 : -1 + out, -0.55);
      this.arms[i].aim(shoulder, world, pole);
      const hand = i ? this.handR : this.handL;
      this.arms[i].upper.updateMatrixWorld(true);
      this.arms[i].end.getWorldPosition(hand.position);
      toBody(hand.position);
      this.arms[i].end.getWorldQuaternion(hand.quaternion);
      hand.quaternion.premultiply(this.body.getWorldQuaternion(new T.Quaternion()).invert());

      const hip = toBody(this.hips.localToWorld(v3(s * 0.078, -0.05, 0)));
      const pitch = i ? b.frp : b.flp;
      target.set(i ? b.frx : b.flx, (i ? b.fry : b.fly) + 0.075, i ? b.frz : b.flz);
      // Heel and toe roll around the ankle.
      const dir = tmp2.subVectors(target, hip);
      if (dir.length() > LEG * 2.2) target.copy(hip).addScaledVector(dir.normalize(), LEG * 2.2);
      pole.set(s * 0.06, 0.05, 1);
      this.legs[i].aim(hip, target, pole);
      const foot = this.feet[i];
      foot.position.copy(target);
      foot.position.y -= 0.075 * Math.cos(pitch);
      foot.position.z -= 0.075 * Math.sin(pitch) * 0.6;
      foot.rotation.set(pitch, s * 0.16, 0);
    }
    const high = clamp((b.up + this.lift) / 1.2);
    (this.blob.material as T.MeshBasicMaterial).opacity = 0.36 * (1 - high) * (b.hy < -0.5 ? 0.3 : 1);
  }

  /** Draws the face and cloth for the current moment. */
  finish(): void {
    const beat = Math.floor(this.time / 2.7);
    const at = beat * 2.7 + 0.5 + hash(beat + this.seed) * 1.7;
    const blink = this.face.open > 1.15 ? 0 : Math.max(0, 1 - Math.abs(this.time - at) / 0.085);
    drawFace(this.canvas.getContext('2d')!, this.face, this.eyes, blink, this.member.skin, this.cheek);
    this.skin.needsUpdate = true;
    if (this.cloth && this.tail) this.tail.update(this.cloth.points, v3(1, 0, 0.35).applyQuaternion(this.root.quaternion));
  }
  /** Forgets the time spent settling. */
  settle(): void {
    for (const k of BODY_KEYS) this.vel[k] = 0;
  }
  /** Where something held in a hand hangs from. */
  grip(side: 'L' | 'R'): T.Vector3 {
    const hand = side === 'L' ? this.handL : this.handR;
    this.root.updateMatrixWorld(true);
    return hand.localToWorld(v3(0, -0.02, 0));
  }
  dispose(): void {
    disposeAll(this.root);
    for (const extra of this.extras) disposeAll(extra);
  }
  get position(): T.Vector3 {
    return this.root.position;
  }
  /** Where the camera should aim to see the face. */
  headAt(out = v3()): T.Vector3 {
    return this.head.getWorldPosition(out);
  }
}
