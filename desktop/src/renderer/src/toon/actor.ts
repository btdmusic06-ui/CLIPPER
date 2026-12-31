import * as T from 'three';
import { cinemaMember } from './cast';
import { FACE, FACE_KEYS, MOODS, speechAt, type Face, type Mood, type Word } from './face';
import { gripFor, Hand, type GripName } from './hand';
import { brush, canvasTexture, clamp, hash, mesh, mix, shade, smooth, toon, v3, wobble } from './look';
import { BODY, BODY_KEYS, HANDLES, HOLD, SUDDEN, TRAVEL, poseFor, sipping, type Body, type MoveName } from './moves';
import { capShape, cinemaJacketShape, cinemaSeatShape, cinemaSleeve, cinemaTrouser, hairShape, hoodShape, jacketShape, seatShape, shoeShape, sleeve, stickmanLimb, stickmanTorsoShape, trouser, type HairStyle } from './parts';
import { disposeAll } from './place';
import { Chain, Strand } from './strand';
import { StickmanVisage, Visage } from './visage';

export type { HairStyle };
export type ActorStyle = 'cinema' | 'cartoon' | 'stickman';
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

interface Proportions {
  leg: number;
  arm: number;
  hip: number;
  chest: number;
  headY: number;
  headScale: readonly [number, number, number];
  shoulderX: number;
  shoulderY: number;
  hipX: number;
  footOff: number;
  handScale: number;
  shoeScale: number;
  strideScale: number;
}
const RIGS: Record<ActorStyle, Proportions> = {
  cartoon: { leg: 0.284, arm: 0.285, hip: 0.66, chest: 0.95, headY: 0.345 * 0.9 + 0.185, headScale: [1, 1, 1], shoulderX: 0.152, shoulderY: 0.075, hipX: 0.078, footOff: 0.075, handScale: 1, shoeScale: 1, strideScale: 1 },
  cinema: { leg: 0.375, arm: 0.305, hip: 0.80, chest: 1.22, headY: 0.268, headScale: [0.53, 0.58, 0.53], shoulderX: 0.172, shoulderY: 0.044, hipX: 0.084, footOff: 0.072, handScale: 0.75, shoeScale: 0.92, strideScale: 1.15 },
  stickman: { leg: 0.375, arm: 0.305, hip: 0.80, chest: 1.22, headY: 0.262, headScale: [1, 1, 1], shoulderX: 0.138, shoulderY: 0.036, hipX: 0.068, footOff: 0.068, handScale: 0.72, shoeScale: 0.84, strideScale: 1.15 },
};
/** Trousers, so that everyone keeps the same pair in every scene. */
const TROUSERS = ['#3b4a6e', '#5b4a63', '#3f5550', '#6b5644'] as const;
const CINEMA_TROUSERS = ['#242a35', '#2f2d34', '#2a3332', '#3a322b'] as const;
const UNDER_CAP = '#3b2620';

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

  /** `shape` gives the thickness along (0 to 1) and around the cloth, folds included. */
  constructor(parent: T.Object3D, private readonly length: number, shape: (t: number, a: number) => number, cloth: T.Material, until = 1) {
    const total = length * 2;
    const around = 36;
    const rings = 84;
    const geometry = new T.CylinderGeometry(1, 1, total, around, rings, true);
    const p = geometry.attributes.position!;
    const skinIndex: number[] = [];
    const skinWeight: number[] = [];
    // Round at the top, where it goes into the body, and folded in at the end.
    const top = shape(0, 0) / total;
    for (let i = 0; i < p.count; i += 1) {
      const ring = Math.floor(i / (around + 1));
      const a = ((i % (around + 1)) / around) * Math.PI * 2;
      const t = ring === rings ? until : mix(-top, until, ring / (rings - 1));
      const r = shape(clamp(t), a) * (t < 0 ? Math.sqrt(Math.max(0, 1 - (t / top) ** 2)) : 1) * (ring === rings ? 0.88 : 1);
      const d = t * total;
      p.setXYZ(i, Math.sin(a) * r, -d, Math.cos(a) * r);
      const w = smooth(length * 0.76, length * 1.24, d);
      skinIndex.push(0, 1, 0, 0);
      skinWeight.push(1 - w, w, 0, 0);
    }
    geometry.computeVertexNormals();
    const n = geometry.attributes.normal!;
    // Both sides of the seam share one slope, so the seam cannot be seen.
    for (let ring = 0; ring <= rings; ring += 1) {
      const i = ring * (around + 1);
      const j = i + around;
      tmp.set(n.getX(i) + n.getX(j), n.getY(i) + n.getY(j), n.getZ(i) + n.getZ(j)).normalize();
      n.setXYZ(i, tmp.x, tmp.y, tmp.z);
      n.setXYZ(j, tmp.x, tmp.y, tmp.z);
    }
    geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(skinWeight, 4));
    this.lower.position.y = -length;
    this.upper.add(this.lower);
    this.end.position.y = -length;
    this.lower.add(this.end);
    const skin = new T.SkinnedMesh(geometry, cloth);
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

/** Tailored matte wool/twill coat texture for Cinematic 3D characters (zero cartoon stripes or patches). */
function cinemaJacketTexture(member: CastMember): T.CanvasTexture {
  return canvasTexture(1024, 512, (g, w, h) => {
    brush(g, w, h, member.jacket, 19, { strength: 0.06, count: 320, length: 0.25 });
    const front = w * 0.5;
    const seam = shade(member.jacket, -0.35);
    const lapel = shade(member.jacket, 0.12);
    // Subtle dark inner knit shirt V-neck.
    g.fillStyle = shade(member.trim, -0.58);
    g.beginPath();
    g.moveTo(front - 64, 0);
    g.lineTo(front + 64, 0);
    g.lineTo(front, h * 0.36);
    g.closePath();
    g.fill();
    // Tailored lapels framing the shirt.
    g.fillStyle = lapel;
    g.strokeStyle = seam;
    g.lineWidth = 3;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(front + s * 54, 0);
      g.lineTo(front + s * 102, h * 0.18);
      g.lineTo(front + s * 78, h * 0.24);
      g.lineTo(front + s * 88, h * 0.29);
      g.lineTo(front + s * 4, h * 0.42);
      g.lineTo(front + s * 2, h * 0.34);
      g.closePath();
      g.fill();
      g.stroke();
    }
    // Clean center placket and matte horn buttons.
    g.strokeStyle = seam;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(front, h * 0.38);
    g.lineTo(front, h);
    g.stroke();
    g.fillStyle = shade(member.jacket, -0.45);
    for (const y of [0.46, 0.62, 0.78]) {
      g.beginPath();
      g.arc(front + 16, h * y, 6.5, 0, Math.PI * 2);
      g.fill();
    }
    // Subtle welt pockets.
    g.lineWidth = 4;
    g.strokeStyle = seam;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(front + s * 58, h * 0.72);
      g.lineTo(front + s * 124, h * 0.7);
      g.stroke();
    }
    // Subtle breast pocket trim accent.
    g.fillStyle = member.trim;
    g.fillRect(front + 58, h * 0.29, 44, 6);
    // Clean tailored hem seam.
    g.fillStyle = shade(member.jacket, -0.15);
    g.fillRect(0, h * 0.94, w, h * 0.06);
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
  readonly style: ActorStyle;
  private readonly rig: Proportions;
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
  private readonly visage: Visage | StickmanVisage;
  private readonly hands: [Hand, Hand] | null;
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

  constructor(readonly member: CastMember, index = 0, style: ActorStyle = 'cartoon') {
    this.style = style;
    this.rig = RIGS[style];
    this.seed = index * 7 + 1;
    const lookMember = style === 'cartoon' ? member : cinemaMember(member);
    const { hip, chest, leg, arm, headY, headScale, handScale, shoeScale } = this.rig;
    this.root.add(this.body);

    // Body: one torso over three bones.
    this.hips.position.y = hip;
    this.spine.position.y = style === 'cartoon' ? 0.1 : 0.16;
    this.chest.position.y = chest - hip - this.spine.position.y;
    this.hips.add(this.spine);
    this.spine.add(this.chest);
    this.body.add(this.hips);
    this.body.updateMatrixWorld(true);

    if (style === 'stickman') {
      const graphite = toon({ color: '#242934', rim: 0.72, rough: 0.38 });
      const jointMat = toon({ color: '#3b4354', rim: 0.85, rough: 0.32, metal: 0.32 });
      const accentMat = toon({ color: lookMember.jacket, rim: 0.75, rough: 0.42 });
      const torso = new T.SkinnedMesh(stickmanTorsoShape(), graphite);
      torso.frustumCulled = false;
      torso.castShadow = torso.receiveShadow = true;
      this.body.add(torso);
      torso.bind(new T.Skeleton([this.hips, this.spine, this.chest]));
      // Seamless pelvic hip bridge and shoulder caps connecting limbs cleanly.
      const pelvis = mesh(new T.CapsuleGeometry(0.042, 0.14, 8, 16), graphite, this.hips, [0, -0.042, 0]);
      pelvis.rotation.z = Math.PI / 2;
      for (const s of [-1, 1]) {
        mesh(new T.SphereGeometry(0.044, 16, 12), jointMat, this.chest, [s * 0.136, 0.034, 0]);
        mesh(new T.SphereGeometry(0.04, 16, 12), jointMat, this.hips, [s * 0.068, -0.045, 0]);
      }
      // Sleek accent collar ring distinguishing each stickman actor.
      const collar = new T.TorusGeometry(0.068, 0.017, 12, 32);
      collar.rotateX(Math.PI / 2);
      mesh(collar, accentMat, this.chest, [0, 0.078, 0.004]);
      const pin = mesh(new T.CapsuleGeometry(0.015, 0.095, 6, 12), accentMat, this.chest, [0, -0.015, 0.088]);
      pin.scale.set(1, 1, 0.45);

      this.head.position.y = headY;
      this.chest.add(this.head);
      this.visage = new StickmanVisage(lookMember.jacket);
      this.head.add(this.visage.group);

      this.arms = [new Limb(this.body, arm, stickmanLimb, graphite, 0.96), new Limb(this.body, arm, stickmanLimb, graphite, 0.96)];
      this.legs = [new Limb(this.body, leg, stickmanLimb, graphite, 0.98), new Limb(this.body, leg, stickmanLimb, graphite, 0.98)];
      for (const limb of [...this.arms, ...this.legs]) {
        mesh(new T.SphereGeometry(0.036, 16, 12), jointMat, limb.lower);
      }
      this.hands = null;
      const handMat = toon({ color: '#f3efe8', rim: 0.75, rough: 0.34 });
      for (const hand of [this.handL, this.handR]) {
        const palm = mesh(new T.SphereGeometry(0.044, 18, 14), handMat, hand, [0, -0.036, 0]);
        palm.scale.set(0.82, 1.12, 0.76);
        this.body.add(hand);
      }
      this.feet = [0, 1].map(() => {
        const foot = new T.Group();
        const pad = mesh(new T.CapsuleGeometry(0.044 * shoeScale, 0.105 * shoeScale, 8, 16), graphite, foot, [0, 0.038, 0.04]);
        pad.rotation.x = Math.PI / 2;
        pad.scale.set(1, 1, 0.72);
        const stripe = mesh(new T.TorusGeometry(0.042 * shoeScale, 0.008, 8, 20), accentMat, foot, [0, 0.042, -0.015]);
        stripe.rotation.x = Math.PI / 2;
        this.body.add(foot);
        return foot;
      }) as [T.Group, T.Group];
    } else {
      const isCinema = style === 'cinema';
      const jacketGeo = isCinema ? cinemaJacketShape() : jacketShape();
      const jacketTex = isCinema ? cinemaJacketTexture(lookMember) : jacketTexture(lookMember);
      const jacket = new T.SkinnedMesh(jacketGeo, toon({ map: jacketTex, rim: isCinema ? 0.52 : 0.6, of: 'cloth', rough: isCinema ? 0.84 : undefined }));
      jacket.frustumCulled = false;
      jacket.castShadow = jacket.receiveShadow = true;
      this.body.add(jacket);
      jacket.bind(new T.Skeleton([this.hips, this.spine, this.chest]));
      const trouserList = isCinema ? CINEMA_TROUSERS : TROUSERS;
      const denim = toon({ color: trouserList[[...lookMember.id].reduce((n, c) => n + c.charCodeAt(0), 0) % trouserList.length]!, rim: isCinema ? 0.45 : 0.55, of: 'cloth' });
      mesh(isCinema ? cinemaSeatShape() : seatShape(), denim, this.hips, [0, -hip, 0]);

      // Head.
      this.head.position.y = headY;
      this.head.scale.set(...headScale);
      this.chest.add(this.head);
      const capped = lookMember.hair === 'cap';
      const hairColor = capped ? UNDER_CAP : lookMember.hairColor;
      this.visage = new Visage(lookMember.skin, shade(hairColor, -0.25), lookMember.id, isCinema ? 'cinema' : 'cartoon');
      this.head.add(this.visage.group);
      if (lookMember.hair !== 'none') mesh(hairShape(lookMember.hair), toon({ color: hairColor, rim: isCinema ? 0.55 : 0.7, of: 'hair' }), this.head);
      if (capped) {
        const hat = new T.Group();
        hat.rotation.x = -0.1;
        hat.position.y = 0.012;
        this.head.add(hat);
        mesh(capShape('dome'), toon({ color: lookMember.hairColor, rim: 0.55, of: 'cloth' }), hat);
        mesh(capShape('band'), toon({ color: shade(lookMember.hairColor, -0.28), rim: 0.45, of: 'cloth' }), hat);
        mesh(capShape('brim'), toon({ color: shade(lookMember.hairColor, -0.12), rim: 0.5, of: 'cloth' }), hat);
      }
      if (lookMember.glasses) {
        const rim = toon({ color: isCinema ? '#231d1b' : '#2b1c2e', rim: 0.85, rough: 0.22, metal: isCinema ? 0.4 : 0 });
        for (const s of [-1, 1]) {
          const ring = mesh(new T.TorusGeometry(isCinema ? 0.082 : 0.098, isCinema ? 0.0072 : 0.0095, 12, 44), rim, this.head, [s * (isCinema ? 0.112 : 0.118), isCinema ? 0.016 : 0.002, 0.336]);
          ring.rotation.y = s * 0.24;
          mesh(new T.TubeGeometry(new T.LineCurve3(v3(s * 0.194, 0.02, 0.312), v3(s * 0.348, 0.018, -0.02)), 1, 0.0055, 8), rim, this.head);
        }
        mesh(new T.CapsuleGeometry(0.007, 0.026, 4, 8), rim, this.head, [0, isCinema ? 0.02 : 0.01, 0.36]).rotation.z = Math.PI / 2;
      }

      const cloth = toon({ color: lookMember.jacket, rim: isCinema ? 0.5 : 0.6, of: 'cloth' });
      this.arms = [
        new Limb(this.body, arm, isCinema ? cinemaSleeve : sleeve, cloth, 0.955),
        new Limb(this.body, arm, isCinema ? cinemaSleeve : sleeve, cloth, 0.955),
      ];
      this.legs = [
        new Limb(this.body, leg, isCinema ? cinemaTrouser : trouser, denim),
        new Limb(this.body, leg, isCinema ? cinemaTrouser : trouser, denim),
      ];
      const glove = toon({ color: lookMember.skin, rim: 0.45, of: 'skin' });
      this.hands = [new Hand(this.handL, 1, glove), new Hand(this.handR, -1, glove)];
      this.handL.scale.setScalar(handScale);
      this.handR.scale.setScalar(handScale);
      this.body.add(this.handL, this.handR);
      const shoe = toon({ color: lookMember.shoes, rim: isCinema ? 0.55 : 0.7, of: 'cloth', rough: isCinema ? 0.48 : 0.6 });
      const cap = toon({ color: shade(lookMember.shoes, -0.14), rim: 0.55, rough: 0.38 });
      const sole = toon({ color: isCinema ? '#221e1d' : '#fff3df', rim: 0.25, rough: 0.7 });
      this.feet = [0, 1].map(() => {
        const foot = new T.Group();
        mesh(shoeShape('upper'), shoe, foot);
        mesh(shoeShape('cap'), cap, foot);
        mesh(shoeShape('sole'), sole, foot);
        mesh(shoeShape('lace'), isCinema ? cap : sole, foot);
        foot.scale.setScalar(shoeScale);
        this.body.add(foot);
        return foot;
      }) as [T.Group, T.Group];
      if (!lookMember.scarf && !isCinema) mesh(hoodShape(), cloth, this.chest);

      if (lookMember.scarf) {
        const wool = toon({ color: lookMember.scarf, rim: isCinema ? 0.55 : 0.7, of: 'cloth' });
        const scarfScale = isCinema ? 0.8 : 1;
        const wrap = new T.TorusGeometry(0.115 * scarfScale, 0.045 * scarfScale, 14, 36);
        wrap.rotateX(Math.PI / 2);
        wrap.scale(1.12, 1.05, 1);
        const scarfY = isCinema ? 0.092 : 0.165;
        const ring = mesh(wrap, wool, this.chest, [0, scarfY, 0.005]);
        ring.rotation.set(0.1, 0, 0.08);
        const second = mesh(wrap, wool, this.chest, [0, scarfY - 0.036 * scarfScale, 0.012]);
        second.rotation.set(0.16, 0, -0.1);
        second.scale.setScalar(1.08);
        const n = 11;
        this.tail = new Strand(n, (t) => (0.046 + 0.018 * t) * scarfScale, () => 0.012 * scarfScale, 10);
        const tailMesh = mesh(this.tail.geometry, toon({ rim: 0.6, of: 'cloth', map: canvasTexture(256, 64, (g, w, h) => {
          brush(g, w, h, lookMember.scarf!, 3);
          g.fillStyle = lookMember.trim;
          for (const x of [0.66, 0.78, 0.9]) g.fillRect(w * x, 0, w * 0.04, h);
        }) }));
        tailMesh.frustumCulled = false;
        this.cloth = new Chain(Array.from({ length: n }, () => v3()), 0.048 * scarfScale, 5, 0.06);
        this.cloth.pinned.add(0);
        this.cloth.pinned.add(1);
        // The tail hangs in the scene, not on the body, so it trails behind.
        this.extras.push(tailMesh);
      }
    }

    this.blob = new T.Mesh(new T.CircleGeometry(0.32, 32), new T.MeshBasicMaterial({ color: 0x1b0d22, transparent: true, opacity: 0.34, depthWrite: false, map: canvasTexture(64, 64, (g) => {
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
  /** What each hand must keep doing whatever the body does, such as holding a cup. */
  readonly holding: [GripName | null, GripName | null] = [null, null];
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
    this.holding[0] = this.holding[1] = null;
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
    return this.chest.localToWorld(v3(-0.06, this.style === 'cinema' ? 0.075 : 0.13, -0.115));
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
    if (this.holding[1] && !HANDLES.has(this.move)) Object.assign(want, HOLD);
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

    if (this.hands) for (const i of [0, 1] as const) this.hands[i].step(dt, this.holding[i] ?? gripFor(this.move, i), this.time, this.seed + i * 5);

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
      points[1]!.copy(start).addScaledVector(back.normalize(), 0.048);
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
    const { hip, leg, arm, shoulderX, shoulderY, hipX, footOff, strideScale } = this.rig;
    const sleek = this.style !== 'cartoon';
    const armScale = sleek ? 1.06 : arm / 0.285;
    const reachX = sleek ? 1.02 : shoulderX / 0.152;
    this.body.scale.set(1 - b.sq * 0.6, 1 + b.sq, 1 - b.sq * 0.6);
    this.body.position.y = b.up;
    this.hips.position.set(b.hx, hip + b.hy, b.hz);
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
      const shoulder = toBody(this.chest.localToWorld(v3(s * shoulderX, shoulderY, 0)));
      target.set((i ? b.rx : b.lx) * reachX, (i ? b.ry : b.ly) * armScale - (sleek ? 0.06 : 0), (i ? b.rz : b.lz) * armScale);
      // Hands follow half of the chest's turn, which keeps poses readable.
      const world = this.chest.localToWorld(target.clone());
      toBody(world);
      const out = (i ? b.er : b.el) * (sleek ? 0.55 : 1);
      pole.set(s * (sleek ? 0.16 + out * 0.55 : 0.25 + out * 0.9), out > 1 ? (out - 1) * 0.9 : -1 + out, sleek ? -0.82 : -0.55);
      this.arms[i].aim(shoulder, world, pole);
      const hand = i ? this.handR : this.handL;
      this.arms[i].upper.updateMatrixWorld(true);
      this.arms[i].end.getWorldPosition(hand.position);
      toBody(hand.position);
      this.arms[i].end.getWorldQuaternion(hand.quaternion);
      hand.quaternion.premultiply(this.body.getWorldQuaternion(new T.Quaternion()).invert());

      const hipJoint = toBody(this.hips.localToWorld(v3(s * hipX, -0.05, 0)));
      const pitch = i ? b.frp : b.flp;
      target.set((i ? b.frx : b.flx) * (hipX / 0.078), (i ? b.fry : b.fly) + footOff, (i ? b.frz : b.flz) * strideScale);
      // Heel and toe roll around the ankle.
      const dir = tmp2.subVectors(target, hipJoint);
      if (dir.length() > leg * 2.15) target.copy(hipJoint).addScaledVector(dir.normalize(), leg * 2.15);
      pole.set(s * 0.06, 0.05, 1);
      this.legs[i].aim(hipJoint, target, pole);
      const foot = this.feet[i];
      foot.position.copy(target);
      foot.position.y -= footOff * Math.cos(pitch);
      foot.position.z -= footOff * Math.sin(pitch) * 0.6;
      foot.rotation.set(pitch, s * 0.14, 0);
    }
    const high = clamp((b.up + this.lift) / 1.2);
    (this.blob.material as T.MeshBasicMaterial).opacity = 0.36 * (1 - high) * (b.hy < -0.5 ? 0.3 : 1);
  }

  /** Draws the face and cloth for the current moment. */
  finish(): void {
    const beat = Math.floor(this.time / 2.7);
    const at = beat * 2.7 + 0.5 + hash(beat + this.seed) * 1.7;
    const blink = this.face.open > 1.15 ? 0 : Math.max(0, 1 - Math.abs(this.time - at) / 0.085);
    this.visage.draw(this.face, this.eyes, blink, this.time);
    this.visage.flush(this.face.blush);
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
    return hand.localToWorld(v3(side === 'L' ? -0.03 : 0.03, -0.075, 0.005));
  }
  /** Where an object in the right hand is, which way it faces and how far it tips toward the mouth. */
  held(): { at: T.Vector3; turn: number; tip: number } {
    this.root.updateMatrixWorld(true);
    return { at: this.handR.localToWorld(v3(0.062, -0.07, 0.012)), turn: this.heading, tip: this.move === 'sip' ? sipping(this.time - this.moveAt) : 0 };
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
