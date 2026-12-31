import * as T from 'three';
import { ROUGH, dress, type Surface } from './surface';

export const v3 = (x = 0, y = 0, z = 0): T.Vector3 => new T.Vector3(x, y, z);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x));
export const smooth = (low: number, high: number, x: number): number => {
  const t = clamp((x - low) / (high - low));
  return t * t * (3 - 2 * t);
};
/** 0 to 1 with a little overshoot, for things that pop into place. */
export const spring = (t: number, speed = 9, bounce = 0.55): number => (t <= 0 ? 0 : 1 - Math.exp(-speed * t) * Math.cos(speed * (1 + bounce) * t));
/** A repeatable number from 0 to 1 for any input. */
export const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth noise from -1 to 1. */
export const wobble = (t: number, seed = 0): number => {
  const i = Math.floor(t);
  const f = t - i;
  return mix(hash(i + seed * 57), hash(i + 1 + seed * 57), f * f * (3 - 2 * f)) * 2 - 1;
};
export function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Values every material reads. Set once per frame. */
export const shared = {
  uTime: { value: 0 },
  uRim: { value: new T.Color(1, 0.8, 0.6) },
  uRimDir: { value: v3(0.6, 0.5, -0.6) },
  /** Where the haze glows, and its color there. */
  uGlowDir: { value: v3(0, 0.3, -1) },
  uGlow: { value: new T.Color(1, 0.85, 0.6) },
  uSun: { value: v3(-0.6, 0.8, 0.5) },
  uInk: { value: 1 },
  /** Vertex grid for the retro look; 0 is off. */
  uSnap: { value: 0 },
  uAspect: { value: 1 },
};

export interface ToonOptions {
  color?: T.ColorRepresentation;
  map?: T.Texture | null;
  rim?: number;
  glow?: T.ColorRepresentation;
  glowMap?: T.Texture;
  glowPower?: number;
  vertexColors?: boolean;
  side?: T.Side;
  opacity?: number;
  /** What it is made of. */
  of?: Surface;
  rough?: number;
  metal?: number;
  /** How far the bright parts of `map` stand out, in metres. */
  bump?: number;
  /** How much the wind bends it. */
  sway?: number;
  flat?: boolean;
}
export function toon({ color = 0xffffff, map = null, rim = 0.6, glow, glowMap, glowPower = 1, vertexColors = false, side = T.FrontSide, opacity = 1, of = 'plain', rough, metal, bump = 0, sway = 0, flat = false }: ToonOptions = {}): T.MeshStandardMaterial {
  const material = new T.MeshStandardMaterial({ color, map, vertexColors, side, transparent: opacity < 1, opacity, roughness: rough ?? ROUGH[of], metalness: metal ?? (of === 'metal' ? 1 : 0), flatShading: flat });
  if (glow !== undefined) {
    material.emissive.set(glow);
    material.emissiveIntensity = glowPower;
    if (glowMap) material.emissiveMap = glowMap;
  }
  return dress(material, of, rim * 0.62, bump, sway);
}

/** The dark line around characters and props. */
function inkMaterial(width: number, color: T.ColorRepresentation): T.MeshBasicMaterial {
  const material = new T.MeshBasicMaterial({ color, side: T.BackSide });
  const uWidth = { value: width };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uWidth, uInk: shared.uInk, uAspect: shared.uAspect });
    shader.vertexShader = `uniform float uWidth,uInk,uAspect;\n${shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      #ifdef USE_SKINNING
        vec3 inkN=objectNormal;
      #else
        vec3 inkN=normal;
      #endif
      vec2 inkD=(projectionMatrix*vec4(normalize(normalMatrix*inkN),0.)).xy*vec2(uAspect,1.);
      float inkL=length(inkD);
      if(uInk<.01){gl_Position.z=2.*gl_Position.w;}
      else if(inkL>.0001)gl_Position.xy+=inkD/inkL/vec2(uAspect,1.)*uWidth*uInk*min(gl_Position.w,mix(4.,gl_Position.w,.35));`,
    )}`;
  };
  return material;
}
const inks = new Map<string, T.MeshBasicMaterial>();
/** Adds an ink line to a mesh. Width is a share of the picture's height. */
export function ink<M extends T.Mesh>(mesh: M, width = 0.0042, color: T.ColorRepresentation = 0x1a121c): M {
  const key = `${width}|${String(color)}`;
  let material = inks.get(key);
  if (!material) {
    material = inkMaterial(width, color);
    inks.set(key, material);
  }
  let line: T.Mesh;
  if (mesh instanceof T.SkinnedMesh) {
    const skinned = new T.SkinnedMesh(mesh.geometry, material);
    skinned.bind(mesh.skeleton, mesh.bindMatrix);
    line = skinned;
  } else line = new T.Mesh(mesh.geometry, material);
  line.frustumCulled = false;
  line.name = 'ink';
  mesh.add(line);
  return mesh;
}

export function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!, width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

export function shade(color: string, amount: number): string {
  const c = new T.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, T.SRGBColorSpace);
  // Shadows lean cool and lights lean warm, the way a painter would mix them.
  c.setHSL((hsl.h + (amount < 0 ? 0.015 : -0.01) + 1) % 1, clamp(hsl.s * (1 - amount * 0.25)), clamp(hsl.l * (1 + amount)), T.SRGBColorSpace);
  return `#${c.getHexString()}`;
}

/** Fills with visible brush strokes around one color. */
export function brush(g: CanvasRenderingContext2D, w: number, h: number, color: string, seed: number, { strength = 0.16, count = 420, angle = 0, length = 0.2 } = {}): void {
  const random = seeded(seed);
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  for (let i = 0; i < count; i += 1) {
    const x = random() * w;
    const y = random() * h;
    const a = angle + (random() - 0.5) * 0.5;
    const l = w * length * (0.3 + random());
    g.globalAlpha = 0.1 + random() * 0.25;
    g.strokeStyle = shade(color, (random() - 0.5) * 2 * strength);
    g.lineWidth = h * (0.006 + random() * 0.022);
    // Drawn three times so the texture has no seam when it repeats.
    for (const dx of [-w, 0, w]) {
      g.beginPath();
      g.moveTo(x + dx, y);
      g.quadraticCurveTo(x + dx + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + (random() - 0.5) * 6, x + dx + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}
export const painted = (color: string, seed = 1, options?: Parameters<typeof brush>[5]): T.CanvasTexture =>
  canvasTexture(512, 512, (g, w, h) => brush(g, w, h, color, seed, options), true);

export function woodTexture(color: string, seed: number, boards = 1): T.CanvasTexture {
  return canvasTexture(1024, 512, (g, w, h) => {
    brush(g, w, h, color, seed, { strength: 0.2, count: 700, length: 0.4 });
    const random = seeded(seed + 9);
    const bh = h / boards;
    for (let b = 0; b < boards; b += 1) {
      g.fillStyle = shade(color, (random() - 0.5) * 0.3);
      g.globalAlpha = 0.45;
      g.fillRect(0, b * bh, w, bh);
      g.globalAlpha = 0.5;
      g.strokeStyle = shade(color, -0.42);
      for (let i = 0; i < 7; i += 1) {
        const y = (b + random()) * bh;
        g.lineWidth = 1 + random() * 2.5;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 5 * random());
        g.stroke();
      }
      const kx = random() * w;
      for (let r = 4; r > 0; r -= 1) {
        g.beginPath();
        g.ellipse(kx, (b + 0.5) * bh, r * 11, r * 4.5, 0, 0, 7);
        g.stroke();
      }
      g.globalAlpha = 0.85;
      g.fillStyle = shade(color, -0.65);
      g.fillRect(0, b * bh, w, 5);
      for (const x of [18, w - 18]) {
        g.beginPath();
        g.arc(x, (b + 0.5) * bh, 7, 0, 7);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }, true);
}

/** A surface of flat facets, each with its own color. `at` gives the point for (u, v), both 0-1. */
export function facets(nu: number, nv: number, at: (u: number, v: number, i: number, j: number) => T.Vector3, color: (centre: T.Vector3, normal: T.Vector3, seed: number) => T.Color): T.BufferGeometry {
  const points: T.Vector3[] = [];
  for (let j = 0; j <= nv; j += 1) for (let i = 0; i <= nu; i += 1) points.push(at(i / nu, j / nv, i, j));
  const position: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const centre = v3();
  const normal = v3();
  const ab = v3();
  const ac = v3();
  let seed = 0;
  const face = (ia: number, ib: number, ic: number): void => {
    const a = points[ia]!;
    const b = points[ib]!;
    const c = points[ic]!;
    normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    if (normal.lengthSq() < 1e-12) return;
    normal.normalize();
    centre.copy(a).add(b).add(c).divideScalar(3);
    const k = color(centre, normal, (seed += 1));
    for (const p of [a, b, c]) {
      position.push(p.x, p.y, p.z);
      normals.push(normal.x, normal.y, normal.z);
      colors.push(k.r, k.g, k.b);
      uvs.push((p.x + p.z) * 0.22, p.y * 0.22);
    }
  };
  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      if ((i + j) % 2) {
        face(a, b, d);
        face(a, d, c);
      } else {
        face(a, b, c);
        face(b, d, c);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  return geometry;
}

/** A rounded lump for boulders and treetops. */
export function lump(seed: number, palette: readonly string[], rough = 0.28, flat = 1): T.BufferGeometry {
  const tones = palette.map((c) => new T.Color(c));
  return facets(9, 7, (u, v, i) => {
    const a = (u === 1 ? 0 : u) * Math.PI * 2;
    const b = v * Math.PI;
    const k = 1 + (hash((i % 9) * 13 + Math.round(v * 7) * 71 + seed * 17) - 0.5) * rough * (v === 0 || v === 1 ? 0 : 2);
    return v3(-Math.cos(a) * Math.sin(b) * k, Math.cos(b) * flat * k, Math.sin(a) * Math.sin(b) * k);
  }, (centre, normal, n) => {
    const x = clamp(normal.y * 0.5 + 0.5 + (hash(n + seed) - 0.5) * 0.35) * (tones.length - 1);
    const i = Math.min(tones.length - 2, Math.floor(x));
    return tones[Math.max(0, i)]!.clone().lerp(tones[Math.max(0, i) + 1] ?? tones[0]!, x - i);
  });
}

export function mesh(geometry: T.BufferGeometry, material: T.Material, parent?: T.Object3D, at?: readonly [number, number, number]): T.Mesh {
  const out = new T.Mesh(geometry, material);
  out.castShadow = out.receiveShadow = true;
  if (at) out.position.set(...at);
  parent?.add(out);
  return out;
}
export const box = (w: number, h: number, d: number): T.BoxGeometry => new T.BoxGeometry(w, h, d);
/** Spins an outline into a solid. The outline must run upwards for its outside to face out, so it is turned if needed. */
export const lathe = (points: ReadonlyArray<readonly [number, number]>, around = 40): T.LatheGeometry => {
  const line = points.map(([x, y]) => new T.Vector2(x, y));
  if (points[0]![1] > points[points.length - 1]![1]) line.reverse();
  return new T.LatheGeometry(line, around);
};

/** A soft round light: glows, dust and smoke. */
let softTexture: T.DataTexture | null = null;
export function soft(): T.DataTexture {
  if (softTexture) return softTexture;
  const n = 128;
  const data = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < n * n; i += 1) {
    const r = clamp(Math.hypot((i % n) - 63.5, Math.floor(i / n) - 63.5) / 63);
    data[i * 4 + 3] = Math.round(255 * (1 - r) ** 2.4 * (1 - r * r));
  }
  softTexture = new T.DataTexture(data, n, n);
  softTexture.minFilter = softTexture.magFilter = T.LinearFilter;
  softTexture.needsUpdate = true;
  return softTexture;
}
export function glow(color: T.ColorRepresentation, size: number, power = 1): T.Sprite {
  const material = new T.SpriteMaterial({ map: soft(), color: new T.Color(color).multiplyScalar(power), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const sprite = new T.Sprite(material);
  sprite.scale.setScalar(size);
  return sprite;
}
