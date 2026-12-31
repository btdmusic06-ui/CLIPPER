import * as T from 'three';
import { clamp, hash, mix, seeded, soft, v3, wobble } from './look';

export interface PlaceContext {
  time: number;
  dt: number;
  /** World position of the first character. */
  lead: T.Vector3;
  camera: T.PerspectiveCamera;
}
/** Somewhere a scene happens. Everything in it moves only through `step`. */
export interface Place {
  readonly group: T.Group;
  ground(x: number, z: number): number;
  reset(): void;
  /** Starts something, such as a bridge falling. */
  event(type: string, value: number, at: readonly [number, number, number] | null): void;
  step(context: PlaceContext): void;
  draw(time: number, camera: T.PerspectiveCamera): void;
  /** Named points that labels can follow. */
  anchor?(name: string): T.Vector3 | null;
  /** Wind on scarves and ropes. */
  readonly wind: readonly [number, number, number];
  /** Half the width that the shadow must cover. */
  readonly reach: number;
  dispose(): void;
}

export function disposeAll(root: T.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof T.Mesh || o instanceof T.Points)) return;
    o.geometry.dispose();
    for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const value of Object.values(material)) if (value instanceof T.Texture) value.dispose();
      material.dispose();
    }
  });
}

/** Soft puffs and flecks: dust, sparks, smoke. */
export class Puffs {
  readonly mesh: T.Points;
  private readonly items: Array<{ p: T.Vector3; v: T.Vector3; age: number; life: number; size: number; grow: number; gravity: number; shade: number; alpha: number }> = [];
  private readonly random = seeded(77);

  constructor(private readonly max: number, color: T.ColorRepresentation, additive = false) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(max * 3), 3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('aInfo', new T.BufferAttribute(new Float32Array(max * 3), 3).setUsage(T.DynamicDrawUsage));
    const material = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending,
      uniforms: { tMap: { value: soft() }, uColor: { value: new T.Color(color) }, uHeight: { value: 1920 } },
      vertexShader: `attribute vec3 aInfo;varying vec2 vI;uniform float uHeight;void main(){vI=aInfo.yz;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(900.,aInfo.x*uHeight*projectionMatrix[1][1]*.5/max(.2,-m.z));}`,
      fragmentShader: `varying vec2 vI;uniform sampler2D tMap;uniform vec3 uColor;void main(){float a=texture2D(tMap,gl_PointCoord).a*vI.x;if(a<.003)discard;gl_FragColor=vec4(uColor*vI.y,a);}`,
    });
    this.mesh = new T.Points(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  set color(value: T.ColorRepresentation) {
    (this.mesh.material as T.ShaderMaterial).uniforms.uColor!.value.set(value);
  }
  clear(): void {
    this.items.length = 0;
  }
  burst(at: T.Vector3, count: number, { speed = 1, size = 0.5, life = 1.4, up = 0.6, gravity = -0.3, spread = 0.3, alpha = 0.5, grow = 1.6 } = {}): void {
    const r = this.random;
    for (let i = 0; i < count && this.items.length < this.max; i += 1) {
      this.items.push({
        p: at.clone().add(v3((r() - 0.5) * spread, (r() - 0.5) * spread, (r() - 0.5) * spread)),
        v: v3((r() - 0.5) * 2 * speed, up * (0.4 + r()) * speed, (r() - 0.5) * 2 * speed),
        age: 0, life: life * (0.6 + r() * 0.8), size: size * (0.5 + r()), grow, gravity, shade: 0.8 + r() * 0.4, alpha,
      });
    }
  }
  step(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const q = this.items[i]!;
      q.age += dt;
      if (q.age > q.life) {
        this.items.splice(i, 1);
        continue;
      }
      q.v.y += q.gravity * dt;
      q.v.multiplyScalar(1 - dt * 1.1);
      q.p.addScaledVector(q.v, dt);
    }
  }
  draw(height: number): void {
    const { position, aInfo } = this.mesh.geometry.attributes as Record<string, T.BufferAttribute>;
    this.items.forEach((q, i) => {
      const k = q.age / q.life;
      position!.setXYZ(i, q.p.x, q.p.y, q.p.z);
      aInfo!.setXYZ(i, q.size * (1 + k * q.grow), q.alpha * Math.min(1, k * 9) * (1 - k) ** 1.3, q.shade);
    });
    position!.needsUpdate = aInfo!.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.items.length);
    (this.mesh.material as T.ShaderMaterial).uniforms.uHeight!.value = height;
  }
}

/** Fireflies wander, then gather wherever they are called. */
export class Fireflies {
  readonly mesh: T.Points;
  /** How many are awake, 0 to 1. */
  awake = 0;
  /** How strongly they fly to `goal`, 0 to 1. */
  pull = 0;
  readonly goal = v3();
  /** How tightly they gather. */
  radius = 0.16;
  private readonly at: T.Vector3[];
  private readonly home: T.Vector3[];

  constructor(private readonly count: number, centre: T.Vector3, size: T.Vector3) {
    const random = seeded(31);
    this.home = Array.from({ length: count }, () => v3((random() - 0.5) * size.x, random() ** 1.4 * size.y, (random() - 0.5) * size.z).add(centre));
    this.at = this.home.map((p) => p.clone());
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('aGlow', new T.BufferAttribute(new Float32Array(count), 1).setUsage(T.DynamicDrawUsage));
    this.mesh = new T.Points(geometry, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { tMap: { value: soft() }, uHeight: { value: 1920 } },
      vertexShader: `attribute float aGlow;varying float vG;uniform float uHeight;void main(){vG=aGlow;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(.17*uHeight*projectionMatrix[1][1]*.5/max(.3,-m.z),3.,220.);}`,
      fragmentShader: `varying float vG;uniform sampler2D tMap;void main(){float a=texture2D(tMap,gl_PointCoord).a;float core=smoothstep(.72,.95,a);gl_FragColor=vec4((vec3(1.,.72,.22)*a*a+vec3(1.4,1.25,.8)*core)*vG*1.7,1.);}`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  reset(): void {
    this.awake = this.pull = 0;
    this.radius = 0.16;
    this.at.forEach((p, i) => p.copy(this.home[i]!));
  }
  step(dt: number, time: number): void {
    this.at.forEach((p, i) => {
      const h = this.home[i]!;
      const s = i * 3;
      const wx = h.x + wobble(time * 0.4 + i, s) * 0.9;
      const wy = h.y + wobble(time * 0.5 + i, s + 1) * 0.5;
      const wz = h.z + wobble(time * 0.4 + i, s + 2) * 0.9;
      // Each one answers the call in its own time and spirals in.
      const k = clamp(this.pull * 1.7 - hash(i) * 0.7);
      const a = time * (1.6 + hash(i + 5) * 2) + i;
      const r = this.radius * (0.35 + hash(i + 9)) * (1 + (1 - k) * 5);
      const gx = this.goal.x + Math.cos(a) * r;
      const gy = this.goal.y + Math.sin(a * 1.3 + i) * r * 0.8;
      const gz = this.goal.z + Math.sin(a) * r;
      const e = 1 - Math.exp(-dt * mix(1.8, 4.5, k));
      p.x = mix(p.x, mix(wx, gx, k), e);
      p.y = mix(p.y, mix(wy, gy, k), e);
      p.z = mix(p.z, mix(wz, gz, k), e);
    });
  }
  draw(time: number, height: number): void {
    const { position, aGlow } = this.mesh.geometry.attributes as Record<string, T.BufferAttribute>;
    this.at.forEach((p, i) => {
      position!.setXYZ(i, p.x, p.y, p.z);
      const on = clamp(this.awake * 1.25 * this.count - i);
      aGlow!.setX(i, on * (0.45 + 0.55 * Math.max(0, Math.sin(time * (1.4 + hash(i) * 1.6) + i * 2.1))));
    });
    position!.needsUpdate = aGlow!.needsUpdate = true;
    (this.mesh.material as T.ShaderMaterial).uniforms.uHeight!.value = height;
  }
}
