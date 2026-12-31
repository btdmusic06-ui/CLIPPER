import * as T from 'three';
import { box, clamp, facets, glow, hash, ink, lathe, lump, mesh, mix, painted, seeded, smooth, toon, v3, wobble, woodTexture } from './look';
import { Fireflies, Puffs, disposeAll, type Place, type PlaceContext } from './place';
import { Chain, Strand } from './strand';

const HALF = 9;
const SAG = 0.7;
const PLANKS = 44;
const PITCH = (HALF * 2) / PLANKS;
const NODES = 25;
const ROCK = ['#ef8d45', '#cf5b30', '#f3ab62', '#b0442c', '#e0733a', '#8f3429', '#f0984f'].map((c) => new T.Color(c));
const GRASS = ['#6f9f3a', '#8fb945', '#a9c957', '#5c8c38'].map((c) => new T.Color(c));

interface Plank {
  mesh: T.Mesh;
  home: T.Vector3;
  turn: T.Euler;
  loose: boolean;
  v: T.Vector3;
  spin: T.Vector3;
}

/** A red-rock canyon with a rope bridge and a light tower on the far side. */
export class Canyon implements Place {
  readonly group = new T.Group();
  readonly wind = [1.2, 0, -0.9] as const;
  readonly reach = 9;
  readonly flies = new Fireflies(260, v3(0, 0.15, -11.5), v3(13, 4.2, 12));
  readonly dust = new Puffs(420, '#f6cfa4');
  readonly motes = new Puffs(120, '#fff0c8', true);
  private readonly planks: Plank[] = [];
  private readonly ropes: Array<{ x: number; y: number; chain: Chain; strand: Strand; home: T.Vector3[] }> = [];
  private readonly ties: Array<{ mesh: T.Mesh; plank: number; side: number }> = [];
  private readonly chips: Array<{ mesh: T.Mesh; v: T.Vector3; spin: T.Vector3; on: boolean }> = [];
  private readonly mist: T.Mesh[] = [];
  private readonly lamp: T.MeshBasicMaterial;
  private readonly beams: T.Mesh[] = [];
  private readonly halo: T.Sprite;
  private readonly towerLight = new T.PointLight(0xffc56b, 0, 26, 1.4);
  private readonly wings: T.Mesh[] = [];
  private readonly warm = new T.PointLight(0xffb84a, 0, 9, 1.3);
  private broken: { at: number; speed: number; from: number } | null = null;
  private visitor = 0;
  private readonly guest = glow('#ffc24a', 0.42, 1.9);
  private sway = 0;
  private swayTo = 0;
  private tower = 0;
  private towerTo = 0;
  private time = 0;
  private chip = 0;
  private random = seeded(9);

  constructor() {
    const rockMap = painted('#f4f4f4', 5, { strength: 0.3, count: 520, length: 0.34 });
    const rock = toon({ vertexColors: true, map: rockMap, rim: 0.25 });
    const strata = (y: number, seed: number, n: T.Vector3): T.Color => {
      const band = Math.floor((y + Math.sin(seed * 0.7) * 0.25) / 1.15);
      const c = ROCK[Math.abs(band * 5 + (hash(seed) < 0.16 ? 1 : 0)) % ROCK.length]!.clone();
      return c.multiplyScalar(0.86 + hash(seed + 3) * 0.24 + n.y * 0.12);
    };
    for (const s of [1, -1]) {
      const cliff = facets(58, 30, (u, v, i, j) => {
        const x = s * (u * 2 - 1) * 52;
        const y = -34 * v ** 1.15;
        const band = Math.floor(j / 2);
        const near = smooth(2.4, 6, Math.abs(x));
        const ledge = (hash(band * 3 + (s > 0 ? 40 : 0)) - 0.35) * 1.7 * (j < 2 ? 0 : 1);
        const crag = (hash(i * 7 + band * 31 + s * 5) - 0.5) * 1.5 + Math.sin(x * 0.42 + s) * 1.1 + Math.sin(x * 0.13) * 1.9;
        return v3(x + (hash(i + j * 9) - 0.5) * 0.7 * near, y, s * (HALF + near * (crag * 0.75 + 0.8) + ledge * mix(0.35, 1, near) - (j < 2 ? 0 : 0.12)));
      }, (c, n, k) => strata(c.y, k, n));
      mesh(cliff, rock, this.group);
      const top = facets(46, 26, (u, v, i, j) => {
        const x = -s * (u * 2 - 1) * 52;
        const near = smooth(2.4, 6, Math.abs(x));
        const edge = Math.sin(x * 0.42 + s) * 1.1 + Math.sin(x * 0.13) * 1.9;
        const z = HALF + near * ((edge + (hash(Math.round((s * x / 52 + 1) * 29) * 7 + s * 5) - 0.5) * 1.2) * 0.75 + 0.45) * (1 - v) + v * v * 74;
        const far = smooth(6, 26, z - HALF);
        return v3(x, (hash(i * 3 + j * 17) - 0.45) * 0.16 * smooth(2, 5, Math.abs(x) + (z - HALF) * 0.2) + far * (Math.sin(x * 0.2 + s) * 0.8 + 0.5), s * z);
      }, (c, n, k) => {
        const path = smooth(2.1, 1.2, Math.abs(c.x + Math.sin(c.z * 0.3) * 0.5)) * smooth(40, 14, Math.abs(c.z));
        const grass = GRASS[Math.floor(hash(k) * 4)]!.clone();
        return grass.lerp(ROCK[k % 2 ? 0 : 2]!, clamp(path + (hash(Math.floor(c.x * 0.6) * 13 + Math.floor(c.z * 0.5)) > 0.72 ? 0.7 : 0))).multiplyScalar(0.92 + hash(k + 1) * 0.16);
      });
      mesh(top, rock, this.group);
      // A grass lip that hangs over the edge.
      const tuft = toon({ color: '#8dbb45', rim: 0.5 });
      const blades: T.BufferGeometry = new T.ConeGeometry(0.05, 0.3, 4);
      const lip = new T.InstancedMesh(blades, tuft, 420);
      const m = new T.Matrix4();
      const q = new T.Quaternion();
      const random = seeded(s + 4);
      for (let i = 0; i < lip.count; i += 1) {
        let x = (random() - 0.5) * 34;
        if (Math.abs(x) < 1.7) x += Math.sign(x) * 1.7;
        const z = s * (HALF + 0.9 + random() ** 2 * 9 + smooth(2.4, 6, Math.abs(x)) * 1.6);
        q.setFromEuler(new T.Euler((random() - 0.5) * 0.7, random() * 6, (random() - 0.5) * 0.7));
        m.compose(v3(x, 0.1, z), q, v3(1, 0.6 + random() * 1.1, 1));
        lip.setMatrixAt(i, m);
        lip.setColorAt(i, GRASS[Math.floor(random() * 4)]!);
      }
      lip.receiveShadow = true;
      this.group.add(lip);
    }

    // Flat-topped mountains all around, fading into the haze.
    const butte = (x: number, z: number, r: number, h: number, seed: number): void => {
      const g = facets(22, 13, (u, v, i, j) => {
        const a = -(u === 1 ? 0 : u) * Math.PI * 2;
        const step = 1 + (1 - Math.floor(v * 4) / 4) * 0.34;
        const k = r * step * (0.86 + hash((i % 22) * 5 + seed + Math.floor(j / 2) * 3) * 0.26);
        return v === 1 ? v3(0, h, 0) : v3(Math.cos(a) * k, h * Math.min(1, v * 1.09), Math.sin(a) * k);
      }, (c, n, k) => strata(c.y * 0.6 + seed, k, n));
      mesh(g, rock, this.group, [x, -1.5, z]).castShadow = false;
    };
    for (const [x, z, r, h, k] of [[-15, -46, 6, 17, 1], [13, -58, 8, 13, 2], [31, -44, 7, 20, 3], [-36, -62, 11, 14, 4], [2, -92, 14, 19, 5], [-17, 48, 7, 15, 6], [16, 56, 8, 18, 7], [34, 40, 7, 13, 8], [-38, 60, 10, 20, 9], [60, 6, 10, 20, 10], [-62, -4, 12, 17, 11], [72, -20, 9, 26, 12], [-70, 18, 9, 24, 13]] as const) butte(x, z, r, h, k);

    const greens = ['#3f7a35', '#5f9c3b', '#8fc04a', '#c3dc6a'];
    const golds = ['#b5622a', '#e08a2f', '#f6b545', '#ffd878'];
    const leaf = toon({ vertexColors: true, rim: 0.8 });
    const bush = (x: number, z: number, size: number, gold: boolean, seed: number): void => {
      for (let i = 0; i < 3; i += 1) {
        const b = mesh(lump(seed + i, gold ? golds : greens, 0.2, 0.86), leaf, this.group, [x + (hash(seed + i) - 0.5) * size * 1.5, size * 0.55, z + (hash(seed + i * 5) - 0.5) * size]);
        b.scale.setScalar(size * (0.65 + hash(seed + i * 3) * 0.5));
      }
    };
    [[-3.4, -11.4, 0.75, 0], [-5.4, -12.4, 1.1, 0], [-8, -13, 1.3, 1], [3.7, -11.1, 0.6, 1], [6.4, -12.6, 1.15, 0], [9.2, -13.4, 1.4, 0], [-12, -15, 1.7, 0], [12.6, -16, 1.6, 1], [-3.2, 12.6, 0.7, 1], [3.6, 12.2, 0.8, 0], [-6, 13.6, 1.2, 0], [6.6, 14.2, 1.3, 1], [10, 15, 1.5, 0], [-10.5, 15.5, 1.6, 0]].forEach(([x, z, r, g], i) => bush(x!, z!, r!, Boolean(g), i * 11 + 3));
    const bark = toon({ map: woodTexture('#7a4a34', 6), rim: 0.6 });
    for (const [x, z, h, gold] of [[-6.6, -16, 4.2, 1], [8.2, -18, 5, 0], [-11, -21, 5.4, 0], [6.8, 18, 4.8, 1], [-7.4, 18.5, 5, 0]] as const) {
      const trunk = mesh(new T.CylinderGeometry(0.13, 0.26, h, 9), bark, this.group, [x, h / 2, z]);
      trunk.rotation.z = (hash(x) - 0.5) * 0.16;
      for (let i = 0; i < 6; i += 1) mesh(lump(i + x, gold ? golds : greens, 0.2, 0.82), leaf, this.group, [x + (hash(i + x) - 0.5) * 2.3, h + (hash(i * 3 + z) - 0.35) * 1.6, z + (hash(i * 7) - 0.5) * 2]).scale.setScalar(0.9 + hash(i + z) * 0.75);
    }
    for (const [x, z, r] of [[-2.5, -10.1, 0.34], [2.6, -10.3, 0.26], [2.2, 10.4, 0.4], [-2.7, 10.7, 0.28], [4.8, 10.9, 0.5], [-4.9, -10.9, 0.46]] as const) {
      const b = mesh(lump(x * 9, ['#9a4a30', '#c9683a', '#f0a662'], 0.3, 0.75), leaf, this.group, [x, r * 0.35, z]);
      b.scale.setScalar(r);
    }

    // The bridge.
    const woods = [toon({ map: woodTexture('#d9a35f', 1), rim: 0.3 }), toon({ map: woodTexture('#c98d4c', 2), rim: 0.3 }), toon({ map: woodTexture('#e3b473', 3), rim: 0.3 })];
    for (let i = 0; i < PLANKS; i += 1) {
      const z = HALF - (i + 0.5) * PITCH;
      const m = ink(mesh(box(2 + hash(i) * 0.14, 0.075, PITCH * 0.88), woods[i % 3]!, this.group), 0.0024);
      const uv = m.geometry.attributes.uv!;
      for (let k = 0; k < uv.count; k += 1) uv.setY(k, uv.getY(k) * 0.42 + hash(i * 3) * 0.5);
      this.planks.push({ mesh: m, home: v3((hash(i + 60) - 0.5) * 0.06, -0.04, z), turn: new T.Euler(0, (hash(i + 20) - 0.5) * 0.05, (hash(i + 40) - 0.5) * 0.035), loose: false, v: v3(), spin: v3() });
    }
    const hemp = toon({ map: woodTexture('#d8b172', 14), rim: 0.5 });
    for (const x of [-1.02, 1.02]) {
      for (const y of [0.02, 0.94]) {
        const home = Array.from({ length: NODES }, (_, i) => {
          const z = HALF + 0.1 - (i / (NODES - 1)) * (HALF * 2 + 0.2);
          return v3(x, y + this.deck(z) + (y > 0.5 ? 0.16 * (z / HALF) ** 2 : 0), z);
        });
        const strand = new Strand(NODES, () => (y > 0.5 ? 0.042 : 0.034), () => (y > 0.5 ? 0.042 : 0.034), 8);
        const m = ink(mesh(strand.geometry, hemp, this.group), 0.0022);
        m.frustumCulled = false;
        this.ropes.push({ x, y, home, strand, chain: new Chain(home, home[0]!.distanceTo(home[1]!) * 1.004, 9, 0.012) });
      }
    }
    const tie = new T.CylinderGeometry(0.018, 0.018, 1, 6);
    for (let i = 0; i < PLANKS; i += 2) for (const side of [0, 1]) this.ties.push({ mesh: mesh(tie, hemp, this.group), plank: i, side });
    const post = toon({ map: woodTexture('#8f5a36', 8), rim: 0.6 });
    for (const s of [-1, 1]) {
      for (const x of [-1.1, 1.1]) {
        const p = ink(mesh(new T.CylinderGeometry(0.1, 0.13, 1.75, 10), post, this.group, [x, 0.55, s * (HALF + 0.12)]), 0.003);
        p.rotation.z = -x * 0.03;
        ink(mesh(new T.CylinderGeometry(0.15, 0.15, 0.08, 10), post, this.group, [x, 1.45, s * (HALF + 0.12)]), 0.003);
        for (const y of [1.08, 1.0]) mesh(new T.TorusGeometry(0.125, 0.035, 8, 18), hemp, this.group, [x, y, s * (HALF + 0.12)]).rotation.x = Math.PI / 2;
      }
    }
    for (let i = 0; i < 90; i += 1) {
      const chip = mesh(box(0.05 + hash(i) * 0.1, 0.03, 0.12 + hash(i + 7) * 0.3), woods[i % 3]!, this.group);
      chip.visible = false;
      this.chips.push({ mesh: chip, v: v3(), spin: v3(), on: false });
    }

    // The tower.
    const tower = new T.Group();
    tower.position.set(2.7, 0, -18.5);
    this.group.add(tower);
    const stone = toon({ map: painted('#fff0dc', 21, { strength: 0.2 }), rim: 0.6 });
    const red = toon({ map: painted('#d8432f', 22), rim: 0.6 });
    const radius = (y: number): number => mix(1.35, 0.86, y / 6.4);
    for (let i = 0; i < 5; i += 1) {
      const y0 = i * 1.28;
      ink(mesh(new T.CylinderGeometry(radius(y0 + 1.28), radius(y0), 1.28, 26), i % 2 ? red : stone, tower, [0, y0 + 0.64, 0]), 0.0024);
    }
    ink(mesh(new T.CylinderGeometry(1.24, 1.06, 0.24, 26), stone, tower, [0, 6.5, 0]), 0.0024);
    const iron = toon({ color: '#3b2a3a', rim: 1 });
    mesh(new T.TorusGeometry(1.17, 0.035, 8, 40), iron, tower, [0, 7.1, 0]).rotation.x = Math.PI / 2;
    for (let i = 0; i < 14; i += 1) mesh(new T.CylinderGeometry(0.024, 0.024, 0.5, 6), iron, tower, [Math.cos((i / 14) * 6.283) * 1.17, 6.86, Math.sin((i / 14) * 6.283) * 1.17]);
    this.lamp = new T.MeshBasicMaterial({ color: 0x3a4468 });
    mesh(new T.CylinderGeometry(0.66, 0.66, 1.1, 22), this.lamp, tower, [0, 7.18, 0]);
    for (let i = 0; i < 8; i += 1) mesh(new T.CylinderGeometry(0.03, 0.03, 1.14, 6), iron, tower, [Math.cos((i / 8) * 6.283) * 0.68, 7.18, Math.sin((i / 8) * 6.283) * 0.68]);
    ink(mesh(lathe([[0.001, 1.05], [0.1, 1.0], [0.16, 0.86], [0.5, 0.5], [0.98, 0.04], [0.96, 0], [0.001, 0]], 26), red, tower, [0, 7.72, 0]), 0.0024);
    const door = ink(mesh(new T.CapsuleGeometry(0.42, 0.75, 6, 18), post, tower, [0, 0.72, 1.22]), 0.0024);
    door.scale.z = 0.42;
    for (const [y, a] of [[2.9, 0.1], [4.6, -0.35]] as const) mesh(new T.SphereGeometry(0.2, 16, 12), new T.MeshBasicMaterial({ color: 0xffd98a }), tower, [Math.sin(a) * radius(y), y, Math.cos(a) * radius(y)]).scale.z = 0.35;
    this.halo = glow('#ffcf7a', 9, 1);
    this.halo.position.set(0, 7.2, 0);
    tower.add(this.halo);
    this.towerLight.position.set(0, 7.2, 1.4);
    tower.add(this.towerLight);
    for (const s of [0, Math.PI]) {
      const cone = new T.CylinderGeometry(0.36, 3.6, 30, 28, 1, true);
      cone.translate(0, -15, 0);
      cone.rotateX(-Math.PI / 2 + 0.03);
      const beam = new T.Mesh(cone, new T.ShaderMaterial({
        transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { uOn: { value: 0 } },
        vertexShader: `varying vec2 vUv;varying vec3 vN,vV;void main(){vUv=uv;vec4 m=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-m.xyz);gl_Position=projectionMatrix*m;}`,
        fragmentShader: `varying vec2 vUv;varying vec3 vN,vV;uniform float uOn;void main(){float e=pow(abs(dot(vN,vV)),1.6);gl_FragColor=vec4(vec3(1.,.8,.45)*max(e,0.)*pow(max(vUv.y,0.),2.2)*uOn*.85,1.);}`,
      }));
      beam.position.set(0, 7.2, 0);
      beam.rotation.y = s;
      beam.userData.start = s;
      beam.renderOrder = 4;
      tower.add(beam);
      this.beams.push(beam);
    }

    for (let i = 0; i < 6; i += 1) {
      const m = new T.Mesh(new T.PlaneGeometry(220, 220), new T.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = -7 - i * 2.6;
      m.renderOrder = 2;
      this.mist.push(m);
      this.group.add(m);
    }
    for (let i = 0; i < 5; i += 1) {
      const wing = new T.BufferGeometry();
      wing.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0.06, -0.5, 0.16, 0, 0, 0, -0.09, 0, 0, 0.06, 0.5, 0.16, 0, 0, 0, -0.09], 3));
      const bird = new T.Mesh(wing, new T.MeshBasicMaterial({ color: 0x3a2434, side: T.DoubleSide }));
      this.wings.push(bird);
      this.group.add(bird);
    }
    this.group.add(this.dust.mesh, this.flies.mesh, this.motes.mesh, this.guest, this.warm);
    this.reset();
  }

  private deck(z: number): number {
    return Math.abs(z) >= HALF ? 0 : -SAG * (1 - (z / HALF) ** 2);
  }
  private wave(z: number, time: number): number {
    if (Math.abs(z) >= HALF) return 0;
    return this.sway * (1 - (z / HALF) ** 2) * (Math.sin(time * 5.2 + z * 0.9) * 0.6 + Math.sin(time * 7.7 - z * 0.6) * 0.4);
  }
  ground(x: number, z: number): number {
    return Math.abs(z) >= HALF ? 0 : this.deck(z) + this.wave(z, this.time);
  }

  reset(): void {
    this.time = 0;
    this.broken = null;
    this.sway = this.swayTo = 0.012;
    this.tower = this.towerTo = 0;
    this.chip = 0;
    this.visitor = 0;
    this.random = seeded(9);
    this.dust.clear();
    this.motes.clear();
    this.flies.reset();
    for (const c of this.chips) c.mesh.visible = c.on = false;
    for (const p of this.planks) {
      p.loose = false;
      p.mesh.visible = true;
      p.v.set(0, 0, 0);
      p.spin.set(0, 0, 0);
      p.mesh.rotation.copy(p.turn);
    }
    for (const r of this.ropes) {
      r.chain.place(r.home);
      r.chain.pinned.clear();
      r.home.forEach((_, i) => r.chain.pinned.add(i));
    }
    this.pose();
  }
  event(type: string, value: number, at: readonly [number, number, number] | null): void {
    if (type === 'collapse') {
      const speed = value || 4;
      this.broken = { at: this.time, speed, from: at ? at[2] : HALF };
      this.swayTo = 0.09;
    } else if (type === 'fallen') {
      // The bridge is already gone when the scene opens.
      this.broken = { at: -60, speed: 6, from: HALF };
      for (const p of this.planks) p.loose = !(p.mesh.visible = false);
      for (const r of this.ropes) {
        r.chain.pinned.clear();
        r.chain.pinned.add(NODES - 1);
        r.chain.place(r.home.map((h, i) => v3(h.x + (hash(i) - 0.5) * 0.1, r.y - (NODES - 1 - i) * 0.74, -HALF - 0.1 + 0.18 + 0.1 * Math.sin(i))));
      }
    } else if (type === 'crack' && at) {
      const p = this.planks.reduce((a, b) => (Math.abs(b.home.z - at[2]) < Math.abs(a.home.z - at[2]) ? b : a));
      this.snap(p, 0.5);
      this.swayTo = Math.max(this.swayTo, 0.045);
    } else if (type === 'sway') this.swayTo = value;
    else if (type === 'tower') this.towerTo = value;
    else if (type === 'towerNow') this.tower = this.towerTo = value;
    else if (type === 'fireflies') this.flies.awake = Math.max(this.flies.awake, 0.0001) && value;
    else if (type === 'gather') {
      this.flies.pull = value;
      this.flies.radius = 0.75;
      if (at) this.flies.goal.set(...at);
    } else if (type === 'visitor') this.visitor = Math.max(this.visitor, 0.001) * value;
    else if (type === 'dust' && at) this.dust.burst(v3(...at), 16, { speed: value || 1, size: 0.4, alpha: 0.42 });
  }
  private snap(p: Plank, force: number): void {
    if (p.loose) return;
    p.loose = true;
    const r = this.random;
    p.v.set((r() - 0.5) * 2 * force, 0.7 * force * r() * 2, (r() - 0.35) * 1.8 * force);
    p.spin.set((r() - 0.5) * 7, (r() - 0.5) * 3, (r() - 0.5) * 8);
    this.dust.burst(p.mesh.position, 5, { speed: 1.1, size: 0.55, alpha: 0.36, life: 1.7 });
    for (let i = 0; i < 4; i += 1) {
      const c = this.chips[(this.chip += 1) % this.chips.length]!;
      c.on = c.mesh.visible = true;
      c.mesh.position.copy(p.mesh.position).add(v3((r() - 0.5) * 1.8, 0.05, (r() - 0.5) * 0.3));
      c.v.set((r() - 0.5) * 4, 1.5 + r() * 3, (r() - 0.5) * 4);
      c.spin.set((r() - 0.5) * 20, (r() - 0.5) * 20, (r() - 0.5) * 20);
    }
  }

  step({ dt, time, lead }: PlaceContext): void {
    this.time = time;
    this.sway += (this.swayTo - this.sway) * (1 - Math.exp(-dt * 6));
    this.tower += (this.towerTo - this.tower) * (1 - Math.exp(-dt * 2.4));
    if (this.broken && this.broken.at >= 0) {
      const front = this.broken.from - (time - this.broken.at) * this.broken.speed;
      for (const p of this.planks) if (!p.loose && p.home.z > front + (hash(p.home.z * 9) - 0.5) * 2.2) this.snap(p, 1);
      for (const r of this.ropes) {
        r.home.forEach((h, i) => {
          if (i < NODES - 1 && h.z > front - 0.5) r.chain.pinned.delete(i);
        });
      }
    }
    for (const p of this.planks) {
      if (!p.loose || !p.mesh.visible) continue;
      p.v.y -= 11 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      if (p.mesh.position.y < -30) p.mesh.visible = false;
    }
    for (const c of this.chips) {
      if (!c.on) continue;
      c.v.y -= 11 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      if (c.mesh.position.y < -24) c.on = c.mesh.visible = false;
    }
    if (this.broken) for (const r of this.ropes) r.chain.step(dt, (i) => [wobble(time * 2 + i * 0.3, 3) * 1.4, 0, -this.wind[2] * 0.4], 10);
    if (this.visitor > 0) this.visitor = Math.min(1, this.visitor + dt * 2.2);
    if (this.random() < dt * 9) this.motes.burst(v3(lead.x + (this.random() - 0.5) * 5, lead.y + this.random() * 2.6, lead.z + (this.random() - 0.5) * 5), 1, { speed: 0.14, size: 0.035, life: 4, up: 0.3, gravity: 0, grow: 0, alpha: 0.7 });
    this.dust.step(dt);
    this.motes.step(dt);
    this.flies.step(dt, time);
    this.pose();
  }
  private pose(): void {
    for (const p of this.planks) if (!p.loose) p.mesh.position.set(p.home.x, p.home.y + this.deck(p.home.z) + this.wave(p.home.z, this.time), p.home.z);
    for (const r of this.ropes) {
      r.home.forEach((h, i) => {
        if (r.chain.pinned.has(i)) r.chain.points[i]!.set(h.x + this.sway * 0.4 * Math.sin(this.time * 3 + i * 0.4), h.y + this.wave(h.z, this.time), h.z);
      });
    }
  }
  /** Mist takes the color of the air. */
  haze(color: T.ColorRepresentation): void {
    for (const m of this.mist) (m.material as T.MeshBasicMaterial).color.set(color);
    this.dust.color = new T.Color(color).lerp(new T.Color('#ffe2bf'), 0.55);
  }
  draw(time: number, camera: T.PerspectiveCamera): void {
    const across = v3(1, 0, 0);
    for (const r of this.ropes) r.strand.update(r.chain.points, across);
    for (const t of this.ties) {
      const p = this.planks[t.plank]!;
      const rope = this.ropes[t.side * 2 + 1]!.chain.points;
      const x = ((HALF + 0.1 - p.home.z) / (HALF * 2 + 0.2)) * (NODES - 1);
      const i = Math.min(NODES - 2, Math.floor(x));
      const a = v3().lerpVectors(rope[i]!, rope[i + 1]!, x - i);
      const b = v3(t.side ? 1.0 : -1.0, 0, 0).applyEuler(p.mesh.rotation).add(p.mesh.position);
      const d = b.clone().sub(a);
      const length = d.length();
      t.mesh.visible = p.mesh.visible && !p.loose && length < 1.7;
      t.mesh.position.copy(a).addScaledVector(d, 0.5);
      t.mesh.scale.set(1, length, 1);
      t.mesh.quaternion.setFromUnitVectors(v3(0, 1, 0), d.normalize());
    }
    this.lamp.color.setRGB(mix(0.05, 3.4, this.tower), mix(0.07, 2.3, this.tower), mix(0.15, 1.0, this.tower));
    this.halo.material.opacity = this.tower;
    this.towerLight.intensity = this.tower * 42;
    for (const b of this.beams) {
      (b.material as T.ShaderMaterial).uniforms.uOn!.value = this.tower;
      b.visible = this.tower > 0.01;
      b.rotation.y = b.userData.start + time * 0.55 + 0.5;
    }
    this.wings.forEach((w, i) => {
      const a = time * 0.16 + i * 0.32;
      w.position.set(Math.cos(a) * (9 + i) - 3, 10.5 + Math.sin(time * 0.5 + i) * 0.6 + i * 0.35, -32 + Math.sin(a) * 6 + i);
      w.rotation.y = -a;
      const y = w.geometry.attributes.position!;
      const flap = Math.sin(time * 6 + i * 1.7) * 0.2;
      y.setY(1, flap);
      y.setY(4, flap);
      y.needsUpdate = true;
    });
    // One firefly that comes to say hello, blinking twice first.
    const wink = this.visitor < 1 ? Math.max(0, Math.sin(this.visitor * Math.PI * 3)) : 0.75 + 0.25 * Math.sin(time * 5);
    this.guest.visible = this.visitor > 0;
    this.guest.material.opacity = wink;
    this.guest.position.set(0.56 + Math.sin(time * 1.7) * 0.06, 1.0 + Math.sin(time * 2.3) * 0.05, -8.2 + Math.cos(time * 1.3) * 0.05);
    // Fireflies light whatever they fly near.
    this.warm.intensity = Math.max(this.flies.awake * 7 * (1 - this.flies.pull * 0.8), this.visitor >= 1 ? 1.6 * wink : 0);
    this.warm.position.copy(this.flies.awake > this.visitor * 0.02 ? v3(0.9, 1.5, -7.4) : this.guest.position);
    const height = camera.userData.height ?? 1920;
    this.dust.draw(height);
    this.motes.draw(height);
    this.flies.draw(time, height);
  }
  dispose(): void {
    disposeAll(this.group);
  }
}

/** A hand lantern that swings, falls and can be filled with light. */
export class Lantern {
  readonly group = new T.Group();
  /** Light inside, 0 to 1. */
  power = 1;
  private readonly inner: T.MeshBasicMaterial;
  private readonly halo = glow('#ffb84d', 1.7, 1);
  private readonly light = new T.PointLight(0xffb45a, 0, 9, 1.5);
  private readonly velocity = v3();
  private readonly swing = v3();
  private readonly swingSpeed = v3();
  private readonly last = v3();
  private free = false;
  private tumble = 0;

  constructor() {
    const brass = toon({ color: '#c98a2b', rim: 1 });
    const base = ink(mesh(lathe([[0.001, -0.36], [0.1, -0.36], [0.105, -0.325], [0.075, -0.305], [0.001, -0.305]], 20), brass, this.group), 0.003);
    base.castShadow = true;
    ink(mesh(lathe([[0.001, -0.045], [0.022, -0.055], [0.034, -0.085], [0.1, -0.12], [0.1, -0.14], [0.001, -0.14]], 20), brass, this.group), 0.003);
    this.inner = new T.MeshBasicMaterial({ color: 0xffc860 });
    mesh(new T.SphereGeometry(0.052, 18, 14), this.inner, this.group, [0, -0.225, 0]).scale.y = 1.25;
    const glass = new T.Mesh(new T.CylinderGeometry(0.074, 0.074, 0.17, 20, 1, true), new T.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false }));
    glass.position.y = -0.222;
    this.group.add(glass);
    for (let i = 0; i < 4; i += 1) mesh(new T.CylinderGeometry(0.008, 0.008, 0.18, 6), brass, this.group, [Math.cos(i * 1.571) * 0.083, -0.222, Math.sin(i * 1.571) * 0.083]);
    mesh(new T.TorusGeometry(0.042, 0.009, 8, 20), brass, this.group, [0, -0.018, 0]);
    this.halo.position.y = -0.22;
    this.light.position.y = -0.2;
    this.group.add(this.halo, this.light);
  }
  reset(at: T.Vector3): void {
    this.group.position.copy(at);
    this.last.copy(at);
    this.group.rotation.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.swing.set(0, 0, 0);
    this.swingSpeed.set(0, 0, 0);
    this.free = false;
    this.tumble = 0;
  }
  drop(vx: number, vy: number, vz: number): void {
    this.free = true;
    this.velocity.set(vx, vy, vz);
  }
  get falling(): boolean {
    return this.free;
  }
  step(dt: number, hold: T.Vector3 | null): void {
    if (this.free) {
      this.velocity.y -= 9 * dt;
      this.group.position.addScaledVector(this.velocity, dt);
      this.tumble += dt * 5;
      this.group.rotation.set(this.tumble, 0, this.tumble * 0.6);
      return;
    }
    if (!hold) return;
    // A pendulum under the hand.
    const ax = (hold.x - this.last.x) / dt;
    const az = (hold.z - this.last.z) / dt;
    this.swingSpeed.x += (-this.swing.x * 46 - this.swingSpeed.x * 2.6 - ax * 2.2) * dt;
    this.swingSpeed.z += (-this.swing.z * 46 - this.swingSpeed.z * 2.6 - az * 2.2) * dt;
    this.swing.addScaledVector(this.swingSpeed, dt);
    this.last.copy(hold);
    this.group.position.copy(hold);
    this.group.rotation.set(-clamp(this.swing.z, -1.1, 1.1), 0, clamp(this.swing.x, -1.1, 1.1));
  }
  draw(time: number, night: number): void {
    const flicker = this.power * (0.93 + 0.07 * Math.sin(time * 13) * Math.sin(time * 7.3));
    this.inner.color.setRGB(mix(0.12, 3.2, flicker), mix(0.1, 1.9, flicker), mix(0.12, 0.65, flicker));
    this.halo.material.opacity = flicker * mix(0.45, 0.95, night);
    this.halo.scale.setScalar(mix(0.8, 1.9, night) * (0.6 + 0.4 * this.power));
    this.light.intensity = flicker * mix(1.2, 7, night);
  }
  /** Where the flame is. */
  flame(out = v3()): T.Vector3 {
    return this.group.localToWorld(out.set(0, -0.22, 0));
  }
}
