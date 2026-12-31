import * as T from 'three';
import { jetParts, type JetSurface } from './hardSurface';
import { COMMON, FLAME_FRAGMENT, FLAME_VERTEX } from './shaders';
import type { SceneSettings } from './settings';

type Random = () => number;
export type Paint = Pick<SceneSettings, 'body' | 'accent' | 'trim'>;

/** Repeatable random numbers: the same settings must always make the same video. */
export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function painted(width: number, height: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This PC could not paint the model.');
  draw(context, width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = T.RepeatWrapping;
  texture.anisotropy = 8;
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function grime(c: CanvasRenderingContext2D, w: number, h: number, random: Random): void {
  for (let i = 0; i < 900; i += 1) {
    c.fillStyle = `rgba(70,55,45,${random() * 0.045})`;
    c.fillRect(random() * w, random() * h, 2 + random() * 50, 20 + random() * 90);
  }
}

/** Seams between skin panels, with a row of rivets under each cross seam. */
function panelLines(c: CanvasRenderingContext2D, w: number, h: number, across: number, along: number): void {
  c.strokeStyle = 'rgba(40,36,34,.55)';
  c.lineWidth = 2;
  const line = (x0: number, y0: number, x1: number, y1: number): void => {
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  };
  for (let i = 0; i < along; i += 1) {
    const y = ((i + 0.5 + Math.sin(i * 7) * 0.25) * h) / along;
    line(0, y, w, y);
    c.fillStyle = 'rgba(40,36,34,.35)';
    for (let x = 6; x < w; x += 12) c.fillRect(x, y + 5, 2, 2);
  }
  for (let i = 0; i < across; i += 1) {
    for (let j = 0; j < along; j += 1) {
      if ((i * 5 + j * 3) % 4) line(((i + 0.5) * w) / across, (j * h) / along, ((i + 0.5) * w) / across, ((j + 0.8) * h) / along);
    }
  }
}

const skins = {
  body: (paint: Paint): T.CanvasTexture => painted(1024, 2048, (c, w, h) => {
    c.fillStyle = paint.body;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(20,22,26,.22)'; // the belly half of the loft
    c.fillRect(w * 0.5, 0, w * 0.5, h);
    grime(c, w, h, seeded(11));
    c.fillStyle = paint.trim;
    c.fillRect(0, 0, w, h * 0.075);
    c.fillRect(w * 0.19, 0, w * 0.12, h * 0.2);
    c.fillStyle = paint.accent;
    c.fillRect(0, h * 0.69, w, h * 0.035);
    c.fillStyle = paint.trim;
    c.fillRect(0, h * 0.732, w, h * 0.008);
    panelLines(c, w, h, 14, 22);
  }),
  wing: (paint: Paint): T.CanvasTexture => painted(1024, 1024, (c, w, h) => {
    c.fillStyle = paint.body;
    c.fillRect(0, 0, w, h);
    grime(c, w, h, seeded(12));
    panelLines(c, w, h, 10, 12);
    c.fillStyle = paint.accent;
    c.fillRect(w * 0.83, 0, w * 0.17, h);
    c.fillStyle = paint.trim;
    c.fillRect(w * 0.81, 0, w * 0.012, h);
  }),
  tail: (paint: Paint): T.CanvasTexture => painted(512, 512, (c, w, h) => {
    c.fillStyle = paint.accent;
    c.fillRect(0, 0, w, h);
    grime(c, w, h, seeded(13));
    c.fillStyle = paint.trim;
    c.fillRect(w * 0.8, 0, w * 0.2, h);
    c.save();
    c.translate(w * 0.42, h * 0.5);
    c.beginPath();
    c.moveTo(-60, 34);
    c.lineTo(0, -46);
    c.lineTo(60, 34);
    c.lineTo(0, 2);
    c.closePath();
    c.fill();
    c.restore();
    panelLines(c, w, h, 4, 5);
  }),
};

export const WINGTIPS = [new T.Vector3(-7.35, 0.12, 0.4), new T.Vector3(7.35, 0.12, 0.4)] as const;

/** The jet, with the plain-box version it replaces. */
export class Jet {
  readonly group = new T.Group();
  private readonly fine = new T.Group();
  private readonly blocks = new T.Group();
  private readonly flames: Array<{ mesh: T.Mesh; power: { value: number } }> = [];
  private readonly hot = new T.MeshBasicMaterial();
  private readonly surfaces: Record<JetSurface, T.MeshStandardMaterial>;
  private readonly boxPaint: Record<keyof Paint, T.MeshStandardMaterial>;
  private paintKey = '';

  constructor(uniforms: Record<string, T.IUniform>) {
    const metal = (options: T.MeshStandardMaterialParameters): T.MeshStandardMaterial =>
      new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.62, metalness: 0.08, ...options });
    this.surfaces = {
      body: metal({}),
      wing: metal({}),
      tail: metal({}),
      dark: metal({ color: 0x17191d, roughness: 0.5, metalness: 0.6 }),
      glass: new T.MeshPhysicalMaterial({ color: 0x1a1208, roughness: 0.06, metalness: 0.7, clearcoat: 1, envMapIntensity: 1.8, side: T.DoubleSide }),
    };
    const box = (): T.MeshStandardMaterial => new T.MeshStandardMaterial({ roughness: 0.9 });
    this.boxPaint = { body: box(), accent: box(), trim: box() };
    this.group.rotation.order = 'YXZ';
    this.group.add(this.fine, this.blocks);
    for (const { surface, geometry } of jetParts()) this.add(geometry, this.surfaces[surface], this.fine);
    const nozzle = metal({ color: 0x6d6259, roughness: 0.3, metalness: 1 });
    for (const s of [-1, 1]) {
      this.add(new T.PlaneGeometry(0.6, 0.8), this.surfaces.dark, this.fine).position.set(s * 1.42, -0.14, -2.92);
      const x = s * 0.72;
      this.add(new T.CylinderGeometry(0.62, 0.7, 1.1, 36, 1, true).rotateX(Math.PI / 2), this.surfaces.dark, this.fine).position.set(x, 0.02, 6.9);
      const petals = new T.CylinderGeometry(0.47, 0.62, 0.95, 18, 1, true).rotateX(-Math.PI / 2).toNonIndexed();
      petals.computeVertexNormals();
      this.add(petals, nozzle, this.fine).position.set(x, 0.02, 7.75);
      this.add(new T.CircleGeometry(0.44, 28), this.hot, this.fine).position.set(x, 0.02, 7.35);
      const power = { value: 1 };
      const flame = this.add(
        new T.CylinderGeometry(1, 1, 1, 28, 24, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
        new T.ShaderMaterial({
          uniforms: { ...uniforms, uK: power }, vertexShader: COMMON + FLAME_VERTEX, fragmentShader: COMMON + FLAME_FRAGMENT,
          side: T.DoubleSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
        }),
        this.fine,
      );
      flame.position.set(x, 0.02, 8);
      this.flames.push({ mesh: flame, power });
    }
    const block = (size: [number, number, number], at: [number, number, number], paint: keyof Paint): void => {
      this.add(new T.BoxGeometry(...size), this.boxPaint[paint], this.blocks).position.set(...at);
    };
    block([1.9, 1.4, 13], [0, 0, -0.5], 'body');
    block([1.1, 0.8, 2], [0, 0, -8], 'trim');
    block([1, 0.7, 2.2], [0, 0.9, -3.6], 'trim');
    block([13, 0.35, 3], [0, 0, 1.2], 'body');
    block([5, 0.3, 1.6], [0, 0, 6.2], 'body');
    for (const s of [-1, 1]) {
      block([0.35, 2.6, 2], [s * 1.1, 1.6, 5.6], 'accent');
      block([0.8, 0.8, 1.2], [s * 0.6, 0, 6.6], 'trim');
    }
  }

  private add(geometry: T.BufferGeometry, material: T.Material, parent: T.Group): T.Mesh {
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  paint(paint: Paint): void {
    const key = [paint.body, paint.accent, paint.trim].join();
    if (key === this.paintKey) return;
    this.paintKey = key;
    for (const surface of ['body', 'wing', 'tail'] as const) {
      const material = this.surfaces[surface];
      material.map?.dispose();
      material.map = skins[surface](paint);
      material.needsUpdate = true;
    }
    for (const part of ['body', 'accent', 'trim'] as const) this.boxPaint[part].color.set(paint[part]);
  }

  /** What the canopy glass mirrors. */
  reflect(environment: T.Texture): void {
    this.surfaces.glass.envMap = environment;
  }

  /** detail: 0 is plain boxes, 1 the finished model. power: 0 is engines off, 1 full afterburner. */
  update(detail: number, power: number, time: number): void {
    this.fine.visible = detail > 0.02;
    this.blocks.visible = detail < 0.98;
    this.fine.scale.setScalar(Math.max(0.01, detail));
    this.blocks.scale.setScalar(Math.max(0.01, 1 - detail));
    for (const flame of this.flames) {
      flame.mesh.visible = power > 0.02;
      flame.power.value = power * (1 + 0.07 * Math.sin(time * 47));
    }
    this.hot.color.setRGB(0.15 + 6 * power, 0.08 + 2.6 * power, 0.05 + 0.9 * power);
  }
}
