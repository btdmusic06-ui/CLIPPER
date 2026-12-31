import * as T from 'three';
import { clamp } from '../effects/types';
import { Jet, seeded, WINGTIPS } from './jet';
import { shotLength, switchOnTime, TECHNIQUES, type SceneCamera, type SceneSettings, type Technique } from './settings';
import * as glsl from './shaders';

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const v3 = (x = 0, y = 0, z = 0): T.Vector3 => new T.Vector3(x, y, z);

// The canyon's shape. shaders.ts repeats these three formulas, so change both together.
const middle = (z: number): number => 60 * Math.sin(z * 0.0035) + 26 * Math.sin(z * 0.0091 + 1.3);
const halfWidth = (z: number): number => 43 + 6 * Math.sin(z * 0.006 + 2);
const rim = (z: number): number => 80 + 18 * Math.sin(z * 0.004 + 0.5) + 9 * Math.sin(z * 0.013);
const flightPath = (z: number): number => middle(z) + 7 * Math.sin(z * 0.0047 + 0.8);

/** Metres per second. */
const SPEED = 92;
/** Seconds flown before the first frame, so trails and spray are already there. */
const WARM_UP = 1.5;
const PLACE_LENGTH = 520;
const ROCK_STEP = 3;
const PARTICLES = 2200;

/** Camera position and the point it looks at, relative to the jet. */
const SHOTS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [3.4, 3, 21.5, 0, 1.3, -16],
  [-18, 2, 5, 0, 0.2, 0.4],
  [9, -0.4, -20, 0, 0.4, 2],
  [6, 12, 20, 0, -0.5, -4],
];
const FIXED: Record<SceneCamera, number | null> = { Auto: null, Chase: 0, Wing: 1, Nose: 2, High: 3 };
const NOSE = 2;

function noiseTexture(): T.DataTexture {
  const n = 256;
  const random = seeded(7);
  const data = new Uint8Array(n * n * 4);
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  for (let channel = 0; channel < 4; channel += 1) {
    const field = new Float32Array(n * n);
    let amplitude = 0.5;
    for (let f = 8; f <= 128; f *= 2, amplitude *= 0.55) {
      const grid = Float32Array.from({ length: f * f }, random);
      const at = (x: number, y: number): number => grid[(y % f) * f + (x % f)]!;
      for (let y = 0; y < n; y += 1) {
        for (let x = 0; x < n; x += 1) {
          const u = (x * f) / n;
          const v = (y * f) / n;
          const i = Math.floor(u);
          const j = Math.floor(v);
          const a = smooth(u - i);
          field[y * n + x]! += amplitude * mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), smooth(v - j));
        }
      }
    }
    let low = Infinity;
    let high = -Infinity;
    for (const value of field) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    for (let i = 0; i < n * n; i += 1) data[i * 4 + channel] = (255 * (field[i]! - low)) / (high - low);
  }
  const texture = new T.DataTexture(data, n, n);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** A sheet of points; the rock shader bends it into shape. */
function sheet(rows: number, columns: number, sides: readonly number[], along: (row: number) => number): T.BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (const side of sides) {
    const start = positions.length / 3;
    for (let i = 0; i <= rows; i += 1) for (let j = 0; j <= columns; j += 1) positions.push(along(i), j / columns, side);
    for (let i = 0; i < rows; i += 1) {
      for (let j = 0; j < columns; j += 1) {
        const a = start + i * (columns + 1) + j;
        const b = a + columns + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

/**
 * A jet flying through a river canyon. reset() then advance() by a fixed step always gives the same
 * flight, so a video can be rendered slower than real time.
 */
export class JetCanyon {
  readonly canvas = document.createElement('canvas');
  /** Seconds since the first frame. */
  time = 0;
  private readonly renderer: T.WebGLRenderer;
  private readonly scene = new T.Scene();
  private readonly shared = {
    uL: { value: v3(0, 1, 0) }, uSun: { value: v3() }, uSky: { value: v3() }, uBounce: { value: v3() }, uCam: { value: v3() },
    uT: { value: 0 }, uClip: { value: 0 }, uD: { value: 1 }, uG: { value: 1 }, uH: { value: 1 }, uR: { value: 1 },
    uNoise: { value: noiseTexture() }, uDisk: { value: 1 },
  };
  private readonly river = {
    uRef: { value: null as T.Texture | null }, uTM: { value: new T.Matrix4() }, uJ: { value: v3() }, uJd: { value: 0 }, uSp: { value: 1 },
  };
  private readonly rockStart = { value: 0 };
  private readonly spires: Array<{ value: T.Vector4 }> = [];
  private readonly water: T.Mesh;
  private readonly jet: Jet;
  private readonly sun = new T.DirectionalLight(0xffffff, 3);
  private readonly fill = new T.HemisphereLight(0xffffff, 0xffffff, 1.5);
  private readonly environments: [T.Texture, T.Texture];

  private readonly position = new Float32Array(PARTICLES * 3);
  private readonly velocity = new Float32Array(PARTICLES * 3);
  /** Seconds left, seconds in total, size, growth. */
  private readonly life = new Float32Array(PARTICLES * 4);
  /** Size and opacity now. */
  private readonly look = new Float32Array(PARTICLES * 2);
  private readonly opacity = new Float32Array(PARTICLES);
  private readonly points: T.Points;
  private readonly pointScale = { value: 1 };
  private nextParticle = 0;
  private random = seeded(1);

  private readonly main: T.WebGLRenderTarget;
  private readonly mirror: T.WebGLRenderTarget;
  private readonly beams: T.WebGLRenderTarget;
  private readonly blurred: T.WebGLRenderTarget;
  private readonly bloom: ReadonlyArray<readonly [T.WebGLRenderTarget, T.WebGLRenderTarget]>;
  private readonly post;
  private readonly passes: Record<'beams' | 'motion' | 'blur' | 'finish', T.ShaderMaterial>;
  private readonly screen = new T.Scene();
  private readonly screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: T.Mesh;

  private readonly camera = new T.PerspectiveCamera(50, 1, 0.5, 4000);
  private readonly mirrorCamera = this.camera.clone();
  private readonly target = v3();
  private readonly up = v3();
  private readonly lastCamera = v3();
  private readonly lastView = new T.Matrix4();
  private readonly view = new T.Matrix4();
  private readonly amount = Object.fromEntries(TECHNIQUES.map(({ id }) => [id, 1])) as Record<Technique, number>;
  private settings: SceneSettings;
  private width = 0;
  private height = 0;
  private z = 0;
  private roll = 0;
  private sunlit = 1;
  private shot = 0;
  private shotTime = 0;
  private cut = true;

  constructor(settings: SceneSettings) {
    this.settings = settings;
    try {
      this.renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    } catch {
      throw new Error('This PC cannot draw 3D scenes: WebGL 2 is not available.');
    }
    this.renderer.toneMapping = T.NoToneMapping;
    this.renderer.outputColorSpace = T.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(1);
    this.scene.matrixWorldAutoUpdate = true;

    this.add(sheet(600, 84, [-1, 1], (row) => 480 - row * ROCK_STEP), this.material(glsl.ROCK_VERTEX, glsl.ROCK_FRAGMENT, { uZ0: this.rockStart }));
    const spire = sheet(40, 46, [1], (row) => row / 40);
    for (let i = 0; i < 9; i += 1) {
      const place = { value: new T.Vector4() };
      this.spires.push(place);
      const material = this.material(glsl.ROCK_VERTEX, glsl.ROCK_FRAGMENT, { uS: place });
      material.defines = { SPIRE: 1 };
      this.add(spire, material);
    }
    const skyShape = new T.SphereGeometry(1, 48, 32);
    const skyPaint = this.material(glsl.SKY_VERTEX, glsl.SKY_FRAGMENT);
    skyPaint.depthWrite = false;
    skyPaint.depthFunc = T.LessEqualDepth;
    this.add(skyShape, skyPaint).renderOrder = -5;
    this.water = this.add(new T.PlaneGeometry(420, 2200).rotateX(-Math.PI / 2), this.material(glsl.WATER_VERTEX, glsl.WATER_FRAGMENT, this.river));
    this.jet = new Jet(this.shared);
    this.scene.add(this.jet.group, this.sun, this.sun.target, this.fill);

    const cloud = new T.BufferGeometry();
    cloud.setAttribute('position', new T.BufferAttribute(this.position, 3));
    cloud.setAttribute('aA', new T.BufferAttribute(this.look, 2));
    const dust = this.material(glsl.PARTICLE_VERTEX, glsl.PARTICLE_FRAGMENT, { uPx: this.pointScale });
    dust.transparent = true;
    dust.depthWrite = false;
    this.points = new T.Points(cloud, dust);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    // What the paint and glass reflect: the sky at midday, and at golden hour.
    const pmrem = new T.PMREMGenerator(this.renderer);
    const surroundings = (golden: number): T.Texture => {
      this.light(golden);
      this.shared.uG.value = golden;
      this.shared.uH.value = 0.4;
      this.shared.uDisk.value = 0;
      const sky = new T.Scene();
      this.add(skyShape, skyPaint, sky);
      return pmrem.fromScene(sky, 0.01, 0.1, 200).texture;
    };
    this.environments = [surroundings(0), surroundings(1)];
    this.shared.uDisk.value = 1;
    pmrem.dispose();

    const target = (options: T.RenderTargetOptions = {}): T.WebGLRenderTarget =>
      new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...options });
    const depth = new T.DepthTexture(4, 4, T.UnsignedIntType);
    this.main = target({ depthBuffer: true, samples: 4, depthTexture: depth });
    this.mirror = target({ depthBuffer: true });
    this.beams = target();
    this.blurred = target();
    this.bloom = [0, 1, 2].map(() => [target(), target()] as const);
    this.river.uRef.value = this.mirror.texture;
    this.post = {
      tC: { value: null as T.Texture | null }, tD: { value: depth }, tV: { value: this.beams.texture },
      t1: { value: this.bloom[0]![0].texture }, t2: { value: this.bloom[1]![0].texture }, t3: { value: this.bloom[2]![0].texture },
      uDir: { value: new T.Vector2() }, uRes: { value: new T.Vector2() }, uF: { value: v3() }, uRt: { value: v3() }, uUp: { value: v3() },
      uTan: { value: new T.Vector2() }, uPV: { value: new T.Matrix4() }, uDc: { value: v3() }, uMB: { value: 1 }, uJr: { value: 20 },
      uNF: { value: new T.Vector2(this.camera.near, this.camera.far) }, uBr: { value: 0 }, uFlip: { value: 0 },
    };
    const pass = (fragment: string): T.ShaderMaterial => {
      const material = this.material(glsl.POST_VERTEX, glsl.POST_COMMON + fragment, this.post);
      material.depthTest = false;
      material.depthWrite = false;
      return material;
    };
    this.passes = { beams: pass(glsl.SUNBEAMS), motion: pass(glsl.MOTION_BLUR), blur: pass(glsl.BLUR), finish: pass(glsl.FINISH) };
    this.quad = this.add(new T.PlaneGeometry(2, 2), this.passes.finish, this.screen);
    this.jet.paint(settings);
    this.reset();
  }

  private material(vertex: string, fragment: string, uniforms: Record<string, T.IUniform> = {}): T.ShaderMaterial {
    return new T.ShaderMaterial({
      uniforms: { ...this.shared, ...uniforms }, vertexShader: glsl.COMMON + vertex, fragmentShader: glsl.COMMON + fragment, side: T.DoubleSide,
    });
  }

  private add(geometry: T.BufferGeometry, material: T.Material, parent: T.Object3D = this.scene): T.Mesh {
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    const part = (share: number): [number, number] => [Math.max(1, Math.floor(width * share)), Math.max(1, Math.floor(height * share))];
    this.main.setSize(width, height);
    this.blurred.setSize(width, height);
    this.mirror.setSize(...part(0.6));
    this.beams.setSize(...part(0.5));
    this.bloom.forEach((pair, i) => pair.forEach((item) => item.setSize(...part(0.25 / 2 ** i))));
    this.post.uRes.value.set(...part(0.5));
    this.aim(0);
    this.cut = true;
    this.remember(0);
  }

  update(settings: SceneSettings): void {
    const before = this.settings;
    this.settings = settings;
    this.jet.paint(settings);
    if (settings.place !== before.place || settings.buildUp !== before.buildUp || settings.duration !== before.duration) this.reset();
    else if (settings.camera !== before.camera) {
      this.shotTime = 0;
      this.cut = true;
    }
  }

  /** Back to the first frame. */
  reset(): void {
    this.random = seeded(this.settings.place);
    this.position.fill(-1e4);
    this.life.fill(0);
    this.look.fill(0);
    this.nextParticle = 0;
    this.z = -300 - (this.settings.place - 1) * PLACE_LENGTH + SPEED * WARM_UP;
    this.roll = 0;
    this.shot = 0;
    this.shotTime = 0;
    for (const { id } of TECHNIQUES) this.amount[id] = switchOnTime(this.settings, id) <= 0 ? 1 : 0;
    const steps = 45;
    for (let i = 0; i < steps; i += 1) {
      this.time = ((i - steps) / steps) * WARM_UP;
      this.advance(WARM_UP / steps);
    }
    this.time = 0;
  }

  private light(golden: number): void {
    const { uL, uSun, uSky, uBounce } = this.shared;
    const blend = (to: T.Vector3, day: readonly [number, number, number], gold: readonly [number, number, number]): T.Vector3 =>
      to.set(mix(day[0], gold[0], golden), mix(day[1], gold[1], golden), mix(day[2], gold[2], golden));
    blend(uL.value, [0.35, 0.88, -0.25], [0.56, 0.27, -0.78]).normalize();
    blend(uSun.value, [2.3, 2.2, 2.05], [5.6, 2.65, 1.05]);
    blend(uSky.value, [0.55, 0.68, 0.85], [0.44, 0.35, 0.46]);
    blend(uBounce.value, [0.38, 0.32, 0.28], [0.34, 0.165, 0.11]);
  }

  /** How much of a technique shows now, 0-1, eased. */
  private shown(technique: Technique): number {
    const x = this.amount[technique];
    return x * x * (3 - 2 * x);
  }

  /** Whether the sun reaches a point, or a canyon wall is in the way. */
  private sunAt(p: T.Vector3): number {
    const L = this.shared.uL.value;
    const step = (low: number, high: number, value: number): number => {
      const x = clamp((value - low) / (high - low));
      return x * x * (3 - 2 * x);
    };
    let hidden = 0;
    for (let i = 1; i < 9; i += 1) {
      const s = 9 * i ** 1.55;
      const y = p.y + L.y * s;
      const z = p.z + L.z * s;
      hidden = Math.max(hidden, Math.min(step(0, 9, Math.abs(p.x + L.x * s - middle(z)) - halfWidth(z) - 10 - y * 0.22), step(0, 14, rim(z) - y)));
    }
    return 1 - hidden;
  }

  private spawn(at: [number, number, number], velocity: [number, number, number], seconds: number, size: number, growth: number, opacity: number): void {
    const i = this.nextParticle;
    this.nextParticle = (i + 1) % PARTICLES;
    this.position.set(at, i * 3);
    this.velocity.set(velocity, i * 3);
    this.life.set([seconds, seconds, size, growth], i * 4);
    this.look.set([size, opacity], i * 2);
    this.opacity[i] = opacity;
  }

  private particles(dt: number, x: number, y: number, slope: number): void {
    const { life, position, velocity, look } = this;
    for (let i = 0; i < PARTICLES; i += 1) {
      const l = i * 4;
      if (life[l]! <= 0) continue;
      life[l]! -= dt;
      const left = Math.max(life[l]! / life[l + 1]!, 0);
      for (let axis = 0; axis < 3; axis += 1) position[i * 3 + axis]! += velocity[i * 3 + axis]! * dt;
      if (life[l + 3]! > 4) velocity[i * 3 + 1]! -= 7 * dt; // water falls, vapour does not
      look[i * 2] = life[l + 2]! + (1 - left) * life[l + 3]!;
      look[i * 2 + 1] = this.opacity[i]! * left * left;
      if (life[l]! <= 0) position[i * 3 + 1] = -1e4;
    }
    if (this.shown('particles') > 0.5) {
      const r = (): number => this.random() - 0.5;
      const travelled = SPEED * dt;
      const strength = clamp(0.3 + Math.abs(this.roll) * 1.1);
      const count = Math.min(12, Math.ceil(travelled / 0.26));
      const at = v3();
      for (const tip of WINGTIPS) {
        at.copy(tip).applyMatrix4(this.jet.group.matrixWorld);
        for (let i = 0; i < count; i += 1) {
          const back = (i / count) * travelled;
          this.spawn([at.x - slope * back, at.y, at.z + back], [r() * 0.5, r() * 0.4, 0], 0.6, 0.5, 1, 0.13 * strength);
        }
      }
      // Seven drops a frame at 60 frames a second, however long the step is.
      const low = clamp((17 - y) / 10);
      const drops = low * 7 * clamp(dt * 60, 0, 3);
      for (let i = 0; i < drops; i += 1) {
        const side = Math.sign(r()) || 1;
        this.spawn(
          [x - slope * 9 + side * (1.8 + this.random() * 2), 0.2, this.z + 9 + travelled * this.random()],
          [side * (2 + this.random() * 5), 3 + this.random() * 6.5, -8 * this.random()], 1.1, 0.5, 5.2, 0.17 * low,
        );
      }
    }
    for (const name of ['position', 'aA']) this.points.geometry.getAttribute(name).needsUpdate = true;
  }

  /** Moves the scene on by dt seconds. */
  advance(dt: number): void {
    this.time += dt;
    const { shared, settings, jet } = this;
    shared.uT.value = this.time;
    for (const { id } of TECHNIQUES) {
      const on = settings.techniques[id] && (!settings.buildUp || this.time >= switchOnTime(settings, id));
      this.amount[id] = clamp(this.amount[id] + (on ? dt / 0.9 : -dt / 0.5));
    }
    shared.uD.value = this.shown('displacement');
    shared.uG.value = this.shown('golden');
    shared.uH.value = this.shown('haze');
    shared.uR.value = this.shown('reflections');
    this.light(shared.uG.value);

    this.z -= SPEED * dt;
    const { z } = this;
    const reach = 4;
    const ahead = flightPath(z - reach);
    const behind = flightPath(z + reach);
    const x = flightPath(z);
    const y = 9.5 + 2.6 * Math.sin(z * 0.006);
    const slope = (ahead - behind) / (2 * reach);
    const bend = (ahead - 2 * x + behind) / (reach * reach);
    this.roll += (-Math.atan(((bend * SPEED * SPEED) / 9.8) * 0.62) - this.roll) * (1 - Math.exp(-dt * 3.2));
    jet.group.position.set(x, y, z);
    jet.group.rotation.set(0.045 + Math.abs(this.roll) * 0.05, -Math.atan(slope), this.roll + Math.sin(this.time * 2.3) * 0.012);
    jet.group.updateMatrixWorld();
    const power = this.shown('particles');
    jet.update(this.shown('model'), power, this.time);

    this.sunlit += (this.sunAt(jet.group.position) - this.sunlit) * (1 - Math.exp(-dt * 5));
    this.sun.color.setRGB(...shared.uSun.value.toArray());
    this.sun.intensity = mix(1.7, 2.05, shared.uG.value) * (0.12 + 0.88 * this.sunlit);
    this.sun.position.copy(shared.uL.value).multiplyScalar(50).add(jet.group.position);
    this.sun.target.position.copy(jet.group.position);
    this.sun.target.updateMatrixWorld();
    this.fill.color.setRGB(...shared.uSky.value.toArray());
    this.fill.groundColor.setRGB(...shared.uBounce.value.toArray());
    const environment = this.environments[shared.uG.value > 0.5 ? 1 : 0];
    if (this.scene.environment !== environment) {
      this.scene.environment = environment;
      jet.reflect(environment);
    }
    this.particles(dt, x, y, slope);
    this.river.uJ.value.copy(jet.group.position);
    this.river.uJd.value = slope;
    this.river.uSp.value = power;
    this.aim(this.time > 0 ? dt : 0);
    this.remember(dt);
  }

  private aim(dt: number): void {
    const { camera, jet, settings, target, up } = this;
    const fixed = FIXED[settings.camera];
    const length = shotLength(settings.duration);
    this.shotTime += dt;
    if (fixed === null && this.shotTime > length) {
      this.shotTime = 0;
      this.shot = (this.shot + 1) % SHOTS.length;
      this.cut = true;
    }
    const shot = fixed ?? this.shot;
    const [ox, oy, oz, lx, ly, lz] = SHOTS[shot]!;
    const aspect = this.width / this.height || 1;
    const back = aspect < 1 ? 1.45 : 1;
    const drift = fixed === null ? this.shotTime / length - 0.5 : 0;
    const heading = -jet.group.rotation.y;
    const { x, y, z } = jet.group.position;
    const place = (to: T.Vector3, a: number, b: number, c: number): T.Vector3 =>
      to.set(x + a * Math.cos(heading) - c * Math.sin(heading), y + b, z + a * Math.sin(heading) + c * Math.cos(heading));
    const eye = place(camera.position, ox * back + drift * 4 + Math.sin(this.time * 0.6) * 0.35, oy * back + drift * 1.1 + Math.sin(this.time * 0.83) * 0.22, oz * back - drift * 5);
    place(target, lx, ly, lz);
    eye.x = clamp(eye.x, middle(eye.z) - 27, middle(eye.z) + 27);
    eye.y = Math.max(eye.y, 1.6);
    up.set(-Math.sin(this.roll) * 0.22 * (shot === NOSE ? -1 : 1), 1, 0).normalize();
    camera.fov = (shot === NOSE ? 42 : 52) * (aspect < 1 ? 1.12 : 1);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.up.copy(up);
    camera.lookAt(target);
    camera.updateMatrixWorld();

    this.shared.uCam.value.copy(eye);
    this.rockStart.value = Math.floor(eye.z / ROCK_STEP) * ROCK_STEP;
    const chance = (i: number): number => {
      const s = Math.sin(i * 127.1 + 3.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const first = Math.floor(-(eye.z + 300) / 230);
    this.spires.forEach((spire, i) => {
      const n = first + i;
      const at = -n * 230 - chance(n) * 90;
      const side = chance(n + 0.5) > 0.5 ? 1 : -1;
      spire.value.set(at, middle(at) + side * (halfWidth(at) - 2), 5 + chance(n + 9) * 4, 30 + chance(n + 4) * 38);
    });
    this.water.position.set(eye.x, 0, eye.z - 600);
    this.pointScale.value = this.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }

  /** Works out how far each pixel moved since the last step, for motion blur. */
  private remember(dt: number): void {
    const { camera, post, view } = this;
    const e = camera.matrixWorld.elements as unknown as number[] & { [index: number]: number };
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    post.uRt.value.set(e[0]!, e[1]!, e[2]!);
    post.uUp.value.set(e[4]!, e[5]!, e[6]!);
    post.uF.value.set(-e[8]!, -e[9]!, -e[10]!);
    post.uTan.value.set(tan * camera.aspect, tan);
    view.copy(camera.matrixWorldInverse).setPosition(0, 0, 0).premultiply(camera.projectionMatrix);
    if (this.cut) {
      this.lastCamera.copy(camera.position);
      this.lastView.copy(view);
      this.cut = false;
    }
    post.uDc.value.subVectors(camera.position, this.lastCamera);
    post.uPV.value.copy(this.lastView);
    // A shutter open for 1/74 of a second, whatever the frame rate.
    post.uMB.value = dt ? this.shown('motionBlur') * clamp(0.0135 / dt, 0.2, 1.6) : 0;
    post.uJr.value = camera.position.distanceTo(this.jet.group.position) + 11;
    this.lastCamera.copy(camera.position);
    this.lastView.copy(view);
  }

  private pass(material: T.ShaderMaterial, source: T.Texture | null, target: T.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.post.tC.value = source;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.screen, this.screenCamera);
  }

  /** Draws the current moment to the canvas. */
  draw(topRowFirst = false): void {
    const { renderer, shared, camera, mirrorCamera, target, up, post, passes } = this;
    if (shared.uR.value > 0.01) {
      // The river: draw everything again from under the water, then sample it from the surface.
      mirrorCamera.fov = camera.fov;
      mirrorCamera.aspect = camera.aspect;
      mirrorCamera.updateProjectionMatrix();
      mirrorCamera.position.set(camera.position.x, -camera.position.y, camera.position.z);
      mirrorCamera.up.set(up.x, -up.y, up.z);
      mirrorCamera.lookAt(target.x, -target.y, target.z);
      mirrorCamera.updateMatrixWorld();
      this.river.uTM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
      this.water.visible = this.points.visible = false;
      shared.uClip.value = 1;
      shared.uCam.value.copy(mirrorCamera.position);
      renderer.setRenderTarget(this.mirror);
      renderer.render(this.scene, mirrorCamera);
      this.water.visible = this.points.visible = true;
      shared.uClip.value = 0;
      shared.uCam.value.copy(camera.position);
    }
    renderer.setRenderTarget(this.main);
    renderer.render(this.scene, camera);
    this.pass(passes.beams, null, this.beams);
    this.pass(passes.motion, this.main.texture, this.blurred);
    let source = this.blurred.texture;
    this.bloom.forEach(([whole, half], i) => {
      post.uBr.value = i ? 0 : 1; // only the first pass keeps just the bright parts
      post.uDir.value.set(1.4 / whole.width, 0);
      this.pass(passes.blur, source, half);
      post.uBr.value = 0;
      post.uDir.value.set(0, 1.4 / whole.height);
      this.pass(passes.blur, half.texture, whole);
      source = whole.texture;
    });
    post.uFlip.value = topRowFirst ? 1 : 0;
    this.pass(passes.finish, this.blurred.texture, null);
  }

  /** The current moment as RGBA bytes, top row first. */
  pixels(): Uint8Array<ArrayBuffer> {
    const gl = this.renderer.getContext();
    // A lost graphics context reads back as blank frames, which must never reach a file.
    if (gl.isContextLost()) throw new Error('The graphics card reset. Try again.');
    this.draw(true);
    const out = new Uint8Array(this.width * this.height * 4);
    gl.readPixels(0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('The graphics card could not draw this size. Try 1080p.');
    return out;
  }

  dispose(): void {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
