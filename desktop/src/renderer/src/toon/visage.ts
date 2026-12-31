import * as T from 'three';
import type { Face } from './face';
import { canvasTexture, clamp, hash, mesh, mix, shade, toon, v3 } from './look';
import { headShape } from './parts';
import { frontOf, kept, sculpt, strand } from './sculpt';
import { Strand } from './strand';

/** Where the mouth sits below the middle of the head. */
const MOUTH_Y = -0.152;
const EYE = { x: 0.116, y: 0.004, w: 0.071, h: 0.088, d: 0.05 } as const;
const AROUND = 48;
const EYE_COLORS = ['#6b4425', '#2f7a68', '#3f68ad', '#7a5a2a'] as const;

/** The lips' outline, the same sums as in the shader below. `u` runs from -1 to 1 across the mouth. */
interface Lips { w: number; lift: number; open: number; round: number }
const middle = (l: Lips, u: number): number => l.lift * (0.95 * u * u - 0.5);
const upper = (l: Lips, u: number): number => middle(l, u) + l.open * mix(0.1, 0.45, l.round) * Math.sqrt(Math.max(0, 1 - u * u));
const lower = (l: Lips, u: number): number => middle(l, u) - l.open * mix(0.92, 0.6, l.round) * Math.sqrt(Math.max(0, 1 - u * u));
const HOLE = `if(vP.z>0.){float mu=vP.x/uMouth.x;if(abs(mu)<1.&&uMouth.z>.004){float mc=sqrt(1.-mu*mu),mm=uMouth.y*(.95*mu*mu-.5),my=vP.y-(${MOUTH_Y.toFixed(3)});
 if(my<mm+uMouth.z*mix(.1,.45,uMouth.w)*mc&&my>mm-uMouth.z*mix(.92,.6,uMouth.w)*mc)discard;}}`;

let front: ((x: number, y: number) => number) | null = null;
const browShape = (): T.BufferGeometry => kept('brow', () => sculpt({ grain: 0.0042, lumps: strand([[-0.05, 0.001, 0.002], [-0.014, 0.012, 0.004], [0.026, 0.01, 0], [0.056, -0.01, -0.014]], (t) => 0.0098 * (0.75 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.15))) * (1 - 0.45 * t), { melt: 0.008, flat: 0.6, face: [0, 0, 1] }, 8) }));
const ball = (): T.BufferGeometry => kept('eyeball', () => {
  const g = new T.SphereGeometry(1, 40, 30);
  const p = g.attributes.position!;
  const uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i += 1) {
    const flat = Math.hypot(p.getX(i), p.getY(i)) || 1;
    const r = Math.atan2(flat, p.getZ(i)) / Math.PI;
    uv.setXY(i, 0.5 + (p.getX(i) / flat) * r, 0.5 + (p.getY(i) / flat) * r);
  }
  return g;
});
const lidShape = (): T.BufferGeometry => kept('lid', () => new T.SphereGeometry(1.075, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2));
const lashShape = (): T.BufferGeometry => kept('lash', () => new T.TorusGeometry(1.08, 0.055, 8, 40, Math.PI).rotateX(Math.PI / 2) as T.BufferGeometry);

const eyeTexture = (color: string): T.CanvasTexture => canvasTexture(512, 512, (g, w) => {
  const c = w / 2;
  g.fillStyle = '#fffdf8';
  g.fillRect(0, 0, w, w);
  // One texture spans the whole ball, so the iris is a small disc in the middle.
  const r = w * 0.186;
  const fill = g.createRadialGradient(c, c + r * 0.35, r * 0.1, c, c, r);
  fill.addColorStop(0, shade(color, 0.75));
  fill.addColorStop(0.72, color);
  fill.addColorStop(1, shade(color, -0.6));
  g.fillStyle = fill;
  g.beginPath();
  g.arc(c, c, r, 0, 7);
  g.fill();
  g.strokeStyle = shade(color, 0.9);
  g.globalAlpha = 0.28;
  g.lineWidth = 1.5;
  for (let i = 0; i < 48; i += 1) {
    const a = (i / 48) * Math.PI * 2 + hash(i) * 0.1;
    g.beginPath();
    g.moveTo(c + Math.cos(a) * r * 0.55, c + Math.sin(a) * r * 0.55);
    g.lineTo(c + Math.cos(a) * r * (0.75 + hash(i + 9) * 0.18), c + Math.sin(a) * r * (0.75 + hash(i + 9) * 0.18));
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = '#120c14';
  g.beginPath();
  g.arc(c, c, r * 0.56, 0, 7);
  g.fill();
});

interface Eye { ball: T.Mesh; top: T.Mesh; low: T.Mesh; brow: T.Mesh; tear: T.Mesh }

/** A modeled face: eyes that roll, lids that close over them, and a mouth that opens into the head. */
export class Visage {
  readonly group = new T.Group();
  private readonly eyes: Eye[] = [];
  private readonly iris: T.CanvasTexture;
  private readonly mouth = { value: new T.Vector4(0.06, 0, 0, 0) };
  private readonly lip: Strand;
  private readonly points = Array.from({ length: AROUND + 1 }, () => v3());
  private readonly teeth: T.Group;
  private readonly tongue: T.Mesh;
  private readonly blush: CanvasRenderingContext2D;
  private readonly skin: T.CanvasTexture;
  private readonly drop: T.Mesh;
  private pink = -1;
  private readonly z: (x: number, y: number) => number;

  constructor(private readonly tone: string, hair: string, id: string) {
    const head = headShape();
    this.z = front ??= frontOf(head);
    const paint = document.createElement('canvas');
    paint.width = paint.height = 256;
    this.blush = paint.getContext('2d')!;
    this.skin = new T.CanvasTexture(paint);
    this.skin.colorSpace = T.SRGBColorSpace;
    const skin = toon({ map: this.skin, rim: 0.5, of: 'skin' });
    const grain = skin.onBeforeCompile.bind(skin);
    skin.onBeforeCompile = (shader, renderer) => {
      grain(shader, renderer);
      shader.uniforms.uMouth = this.mouth;
      shader.fragmentShader = `uniform vec4 uMouth;\n${shader.fragmentShader.replace('vec3 P=vP;', `vec3 P=vP;${HOLE}`)}`;
    };
    skin.customProgramCacheKey = () => 'clipex-face';
    mesh(head, skin, this.group);
    // Behind the lips: a dark hollow that fills the head.
    const hollow = new T.Mesh(new T.SphereGeometry(1, 28, 20), new T.MeshBasicMaterial({ color: '#3a0d18', side: T.BackSide, fog: false }));
    hollow.scale.set(0.27, 0.24, 0.22);
    hollow.position.set(0, -0.06, 0.02);
    this.group.add(hollow);

    let sum = 0;
    for (const c of id) sum += c.charCodeAt(0);
    this.iris = eyeTexture(EYE_COLORS[sum % EYE_COLORS.length]!);
    this.iris.wrapS = this.iris.wrapT = T.ClampToEdgeWrapping;
    const white = toon({ map: this.iris, rim: 0.1, rough: 0.13 });
    const lid = toon({ color: new T.Color(tone).multiplyScalar(0.94), rim: 0.35, of: 'skin', side: T.DoubleSide });
    const lash = toon({ color: '#20141c', rim: 0.2, rough: 0.6 });
    const glint = new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.6, 1.6), fog: false });
    const browColor = toon({ color: hair, rim: 0.4, of: 'hair', rough: 0.8 });
    const water = toon({ color: '#bfe9ff', rim: 1, rough: 0.05, opacity: 0.85 });
    for (const s of [-1, 1]) {
      const socket = new T.Group();
      socket.position.set(s * EYE.x, EYE.y, this.z(s * EYE.x, EYE.y) - 0.024);
      socket.rotation.y = s * 0.27;
      socket.scale.set(EYE.w, EYE.h, EYE.d);
      this.group.add(socket);
      const eye = mesh(ball(), white, socket);
      eye.castShadow = false;
      for (const [x, y, r] of [[0.3, 0.36, 0.115], [-0.24, -0.26, 0.055]] as const) {
        const spot = new T.Mesh(kept('glint', () => new T.SphereGeometry(1, 12, 8)), glint);
        spot.position.set(x, y, Math.sqrt(1 - x * x - y * y) * 1.005);
        spot.scale.set(r, r * 0.85, 0.04);
        socket.add(spot);
      }
      const top = mesh(lidShape(), lid, socket);
      const low = mesh(lidShape(), lid, socket);
      top.rotation.order = low.rotation.order = 'ZXY';
      top.castShadow = low.castShadow = false;
      mesh(lashShape(), lash, top).castShadow = false;
      const brow = mesh(browShape(), browColor, this.group);
      brow.scale.x = s;
      brow.rotation.order = 'YZX';
      const tear = mesh(kept('drop', () => new T.SphereGeometry(1, 16, 12)), water, this.group);
      this.eyes.push({ ball: eye, top, low, brow, tear });
    }
    this.drop = mesh(kept('drop', () => new T.SphereGeometry(1, 16, 12)), water, this.group);

    this.lip = new Strand(AROUND + 1, LIP, LIP, 8);
    const lips = mesh(this.lip.geometry, toon({ color: new T.Color(tone).lerp(new T.Color('#7a2433'), 0.6), rim: 0.35, rough: 0.42 }), this.group);
    lips.frustumCulled = false;
    lips.castShadow = false;
    this.teeth = new T.Group();
    const enamel = toon({ color: '#fffaf0', rim: 0.2, rough: 0.25, side: T.DoubleSide });
    for (const s of [1, -1]) {
      const row = mesh(kept('teeth', () => new T.CylinderGeometry(0.12, 0.115, 0.034, 32, 1, true, -0.85, 1.7)), enamel, this.teeth);
      row.name = s > 0 ? 'top' : 'low';
      row.castShadow = false;
    }
    this.group.add(this.teeth);
    this.tongue = mesh(new T.SphereGeometry(1, 24, 16), toon({ color: '#e8667a', rim: 0.3, rough: 0.35 }), this.group);
    this.tongue.castShadow = false;
  }

  /** Sets everything for one picture. `look` is where the eyes point, -1 to 1 each way. */
  draw(f: Face, look: readonly [number, number], blink: number, time: number): void {
    const open = clamp(f.open, 0, 1.5) * (1 - blink);
    // Pupils grow by zooming the painted iris.
    const zoom = 1 / mix(1, f.pupil, 0.55);
    this.iris.repeat.setScalar(zoom);
    this.iris.offset.setScalar(0.5 - zoom / 2);
    this.eyes.forEach((e, i) => {
      const s = i ? 1 : -1;
      e.ball.rotation.set(look[1] * 0.42, look[0] * 0.58 - s * 0.16, 0);
      // The lid's edge, in radians above the middle of the eye.
      const wide = clamp((open - 1) / 0.45);
      const edge = open >= 1 ? mix(0.74, 1.4, wide) : mix(-0.62, 0.74, open);
      e.top.rotation.set(-edge, 0, -s * f.slant * 0.42);
      const rise = mix(mix(1.02, 1.35, wide), 0.1, clamp(f.squint) * (open < 0.2 ? 0.2 : 0.8));
      e.low.rotation.set(Math.PI + (open < 0.12 ? 0.6 : rise), 0, s * f.squint * 0.1);
      const by = EYE.y + 0.116 + f.browY * 0.03 + (s > 0 ? f.browSplit * 0.03 : 0) - (1 - Math.min(1, open)) * 0.007;
      e.brow.position.set(s * (EYE.x + 0.004 + Math.min(0, f.browTilt) * 0.008), by, this.z(s * EYE.x, by) + 0.007);
      e.brow.rotation.set(-0.3, s * 0.3, -s * f.browTilt * 0.42);
      const wet = clamp((f.tears - 0.25) * 2);
      const run = (time * 0.45 + i * 0.37) % 1;
      const ty = EYE.y - 0.08 - run * run * 0.11;
      e.tear.visible = wet > 0.02;
      e.tear.position.set(s * (EYE.x + 0.02), ty, this.z(s * (EYE.x + 0.02), ty) + 0.004);
      e.tear.scale.set(0.011, 0.016 + run * 0.006, 0.007).multiplyScalar(wet * Math.min(1, run * 6));
    });
    const sweat = clamp((f.sweat - 0.35) * 1.7);
    const slide = (time * 0.35) % 1;
    this.drop.visible = sweat > 0.02;
    this.drop.position.set(0.235, 0.115 - slide * 0.1, this.z(0.235, 0.115 - slide * 0.1) + 0.006);
    this.drop.scale.set(0.012, 0.019, 0.009).multiplyScalar(sweat * Math.min(1, slide * 5) * Math.min(1, (1 - slide) * 5));

    const lips: Lips = { w: mix(0.036, 0.104, clamp(f.mouthWide)) * mix(1, 0.62, clamp(f.round)), lift: f.smile * 0.032, open: clamp(f.mouthOpen, 0, 1.2) * mix(0.074, 0.088, clamp(f.round)), round: clamp(f.round) };
    if (lips.open < 0.004) lips.open = 0;
    this.mouth.value.set(lips.w, lips.lift, lips.open, lips.round);
    const place = (p: T.Vector3, x: number, y: number, out: number): T.Vector3 => p.set(x, MOUTH_Y + y, this.z(x, MOUTH_Y + y) + out);
    for (let i = 0; i <= AROUND; i += 1) {
      const a = (i / AROUND) * Math.PI * 2;
      const u = Math.cos(a);
      place(this.points[i]!, u * lips.w, Math.sin(a) >= 0 ? upper(lips, u) : lower(lips, u), 0.0005);
    }
    this.lip.update(this.points, FORWARD);
    const show = lips.open > 0.012;
    this.teeth.visible = this.tongue.visible = show;
    if (!show) return;
    const k = clamp(lips.w / 0.1, 0.45, 1.05);
    this.teeth.scale.set(k, 1, k);
    this.teeth.position.set(0, MOUTH_Y, -0.12 * k);
    for (const row of this.teeth.children) {
      const top = row.name === 'top';
      row.visible = lips.round < 0.75 && (top || lips.open > 0.06);
      row.position.y = top ? upper(lips, 0) - 0.008 : lower(lips, 0) + 0.004;
      // The chin falls away, so the lower row sits further back.
      row.position.z = (this.z(0, MOUTH_Y + row.position.y - (top ? 0 : 0.02)) - (top ? 0.024 : 0.034)) / k;
    }
    this.tongue.position.set(0, MOUTH_Y + lower(lips, 0) + 0.006, this.z(0, MOUTH_Y + lower(lips, 0)) - 0.075);
    this.tongue.scale.set(lips.w * 0.62, 0.012 + lips.open * 0.2, 0.044);
  }

  /** Paints the cheeks when they change. */
  flush(amount: number): void {
    const level = Math.round(clamp(amount) * 12) / 12;
    if (level === this.pink) return;
    this.pink = level;
    const g = this.blush;
    g.globalAlpha = 1;
    g.fillStyle = this.tone;
    g.fillRect(0, 0, 256, 256);
    // Warm nose, cheeks and ears, the way blood sits under real skin.
    const spot = (x: number, y: number, r: number, alpha: number): void => {
      const fill = g.createRadialGradient(x, y, 0, x, y, r);
      fill.addColorStop(0, '#f0625c');
      fill.addColorStop(1, '#f0625c00');
      g.globalAlpha = alpha;
      g.fillStyle = fill;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (const s of [-1, 1]) {
      spot(128 + s * 54, 150, 25, 0.12 + level * 0.42);
      spot(128 + s * 122, 134, 26, 0.3);
    }
    spot(128, 139, 13, 0.22);
    g.globalAlpha = 1;
    this.skin.needsUpdate = true;
  }
}
const FORWARD = v3(0, 0, 1);
/** Lips are full in the middle and thin at the corners. */
const LIP = (t: number): number => 0.0028 + 0.0052 * Math.abs(Math.sin(t * Math.PI * 2)) ** 0.7;
