import * as T from 'three';
import { box, canvasTexture, clamp, facets, hash, ink, lathe, lump, mesh, mix, painted, seeded, shade, smooth, toon, v3, wobble, woodTexture } from './look';
import { Fireflies, Puffs, disposeAll, type Place, type PlaceContext } from './place';

const GRASS = ['#6fae3f', '#8cc34d', '#a8d65c', '#5b9a38'].map((c) => new T.Color(c));
const GREENS = ['#2f7a3c', '#4f9d3f', '#84c24b', '#c6e172'];
const PINKS = ['#b8487a', '#e2789b', '#f6a8bd', '#ffd6df'];

/** A tree with a painted trunk and a crown of leafy lumps. */
function tree(parent: T.Object3D, x: number, z: number, height: number, palette: readonly string[], seed: number, bark: T.Material, leaf: T.Material, y = 0): void {
  const trunk = ink(mesh(new T.CylinderGeometry(0.1, 0.2, height, 9), bark, parent, [x, y + height / 2, z]), 0.0024);
  trunk.rotation.z = (hash(seed) - 0.5) * 0.12;
  for (let i = 0; i < 6; i += 1) {
    const crown = mesh(lump(seed + i, palette, 0.18, 0.88), leaf, parent, [x + (hash(i + seed) - 0.5) * 1.7, y + height + (hash(i * 3 + seed) - 0.3) * 1.3, z + (hash(i * 7 + seed) - 0.5) * 1.6]);
    crown.scale.setScalar(0.75 + hash(i + seed * 2) * 0.6);
  }
}

/** Rolling hills with a cottage, a turning windmill and flowers. */
export class Meadow implements Place {
  readonly group = new T.Group();
  readonly wind = [0.8, 0, -0.5] as const;
  readonly reach = 8;
  private readonly sails = new T.Group();
  private readonly smoke = new Puffs(90, '#fff4e6');
  private readonly flies = new Fireflies(140, v3(0, 0.3, -5), v3(14, 2.6, 11));
  private readonly wings: Array<{ body: T.Group; left: T.Mesh; right: T.Mesh; seed: number }> = [];
  private readonly random = seeded(12);
  private puff = 0;

  constructor() {
    const land = toon({ vertexColors: true, map: painted('#f6f6f6', 31, { strength: 0.2 }), rim: 0.2 });
    mesh(facets(64, 64, (u, v, i, j) => {
      const x = (u - 0.5) * 130 * (0.25 + Math.abs(u - 0.5) * 1.5);
      const z = -(v - 0.5) * 130 * (0.25 + Math.abs(v - 0.5) * 1.5);
      return v3(x + (hash(i + j * 9) - 0.5) * 0.2, this.ground(x, z), z);
    }, (c, n, k) => {
      const path = smooth(1.05, 0.6, Math.abs(c.x - Math.sin(c.z * 0.22) * 1.1)) * smooth(34, 16, Math.abs(c.z));
      return GRASS[Math.floor(hash(k) * 4)]!.clone().lerp(new T.Color('#e6c48a'), path * 0.9).multiplyScalar(0.92 + hash(k + 1) * 0.14 + n.y * 0.02);
    }), land, this.group);

    const bark = toon({ map: woodTexture('#80513a', 6), rim: 0.5 });
    const leaf = toon({ vertexColors: true, rim: 0.7 });
    for (const [x, z, h, pink] of [[-4.6, -6.5, 2.8, 0], [5.4, -8.5, 3.3, 1], [-9.5, -12, 3.8, 1], [11, -14, 4, 0], [-14, -6, 3.6, 0], [7.4, 9, 3.2, 0], [-7, 10, 3.4, 1], [15, 3, 3.8, 0]] as const) tree(this.group, x, z, h, pink ? PINKS : GREENS, x * 3 + z, bark, leaf, this.ground(x, z));
    for (const [x, z, r] of [[-2.9, -4.4, 0.5], [3.4, -5.2, 0.62], [-6.6, -4.4, 0.7], [7.2, -5.4, 0.7], [3.9, 5.4, 0.5], [-4.4, 6, 0.6]] as const) mesh(lump(x * 7, GREENS, 0.18, 0.82), leaf, this.group, [x, this.ground(x, z) + r * 0.5, z]).scale.setScalar(r);

    // Grass and flowers.
    const m = new T.Matrix4();
    const q = new T.Quaternion();
    const scatter = (geometry: T.BufferGeometry, material: T.Material, count: number, colors: readonly T.Color[], size: number, lift: number, seed: number): void => {
      const many = new T.InstancedMesh(geometry, material, count);
      const r = seeded(seed);
      for (let i = 0; i < count; i += 1) {
        let x = (r() - 0.5) * 26;
        const z = (r() - 0.6) * 22;
        const path = Math.sin(z * 0.22) * 1.1;
        if (Math.abs(x - path) < 1.25) x = path + Math.sign(x - path || 1) * (1.25 + r() * 2);
        q.setFromEuler(new T.Euler((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5));
        m.compose(v3(x, this.ground(x, z) + lift, z), q, v3(1, 1, 1).multiplyScalar(size * (0.7 + r() * 0.7)));
        many.setMatrixAt(i, m);
        many.setColorAt(i, colors[Math.floor(r() * colors.length)]!);
      }
      many.receiveShadow = true;
      this.group.add(many);
    };
    scatter(new T.ConeGeometry(0.035, 0.26, 4), toon({ rim: 0.4 }), 900, GRASS, 1, 0.1, 3);
    scatter(new T.SphereGeometry(0.05, 8, 6), toon({ rim: 0.8 }), 260, ['#ffffff', '#ffd23e', '#ff7f9f', '#b48cff', '#ff8a4c'].map((c) => new T.Color(c)), 1, 0.27, 4);

    // Cottage.
    const home = new T.Group();
    home.position.set(4.6, this.ground(4.6, -12.5), -12.5);
    home.rotation.y = -0.35;
    this.group.add(home);
    const plaster = toon({ map: painted('#fff1d9', 41, { strength: 0.14 }), rim: 0.5 });
    const roof = toon({ map: painted('#d5533f', 42), rim: 0.6 });
    ink(mesh(box(3.2, 1.9, 2.4), plaster, home, [0, 0.95, 0]), 0.0026);
    const gable = new T.Shape([new T.Vector2(-1.95, 0), new T.Vector2(1.95, 0), new T.Vector2(0, 1.5)]);
    const top = new T.ExtrudeGeometry(gable, { depth: 2.9, bevelEnabled: false });
    top.translate(0, 0, -1.45);
    ink(mesh(top, roof, home, [0, 1.85, 0]), 0.0026);
    ink(mesh(box(0.42, 1.1, 0.42), toon({ map: painted('#a8685a', 43), rim: 0.5 }), home, [0.95, 3.0, -0.4]), 0.0026);
    ink(mesh(box(0.72, 1.25, 0.08), bark, home, [0, 0.62, 1.22]), 0.0026);
    const pane = new T.MeshBasicMaterial({ color: new T.Color('#ffe09a').multiplyScalar(1.15) });
    for (const x of [-1.05, 1.05]) {
      mesh(box(0.56, 0.56, 0.06), pane, home, [x, 1.08, 1.22]);
      for (const [w, h, ox, oy] of [[0.7, 0.07, 0, 0.3], [0.7, 0.07, 0, -0.3], [0.07, 0.6, 0.3, 0], [0.07, 0.6, -0.3, 0], [0.04, 0.6, 0, 0], [0.6, 0.04, 0, 0]] as const) mesh(box(w, h, 0.1), bark, home, [x + ox, 1.08 + oy, 1.24]);
    }

    // Windmill.
    const mill = new T.Group();
    mill.position.set(-6.2, this.ground(-6.2, -17), -17);
    mill.rotation.y = 0.25;
    this.group.add(mill);
    ink(mesh(new T.CylinderGeometry(0.95, 1.5, 5, 18), plaster, mill, [0, 2.5, 0]), 0.0024);
    ink(mesh(new T.ConeGeometry(1.2, 1.3, 18), roof, mill, [0, 5.6, 0]), 0.0024);
    ink(mesh(new T.CapsuleGeometry(0.34, 0.7, 5, 14), bark, mill, [0, 0.7, 1.32]), 0.0024).scale.z = 0.4;
    this.sails.position.set(0, 4.7, 1.25);
    mill.add(this.sails);
    const cloth = toon({ color: '#fffaf0', rim: 0.5, side: T.DoubleSide });
    for (let i = 0; i < 4; i += 1) {
      const arm = new T.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      ink(mesh(box(0.1, 2.9, 0.08), bark, arm, [0, 1.45, 0]), 0.0022);
      ink(mesh(box(0.62, 2.1, 0.03), cloth, arm, [0.34, 1.75, 0]), 0.0022);
      for (let k = 0; k < 5; k += 1) mesh(box(0.64, 0.04, 0.05), bark, arm, [0.34, 0.8 + k * 0.48, 0.02]);
      this.sails.add(arm);
    }
    ink(mesh(new T.SphereGeometry(0.2, 16, 12), roof, this.sails), 0.0022);

    // Fence along the path.
    const rail = toon({ map: woodTexture('#f0dfc4', 9), rim: 0.5 });
    for (let i = 0; i < 9; i += 1) {
      const x = -6.6 + i * 0.62;
      const z = -5.6 + Math.sin(i * 0.4) * 0.12;
      if (Math.abs(x) < 1.2) continue;
      ink(mesh(new T.CylinderGeometry(0.045, 0.05, 0.72, 7), rail, this.group, [x, this.ground(x, z) + 0.36, z]), 0.002);
      if (i < 8 && Math.abs(x + 0.31) > 1.2) for (const y of [0.28, 0.52]) mesh(box(0.66, 0.06, 0.03), rail, this.group, [x + 0.31, this.ground(x, z) + y, z]);
    }
    for (let i = 0; i < 5; i += 1) {
      const body = new T.Group();
      const color = toon({ color: ['#ffb23e', '#ff7fa8', '#7fb7ff', '#fff3a0', '#c79bff'][i]!, rim: 0.6, side: T.DoubleSide });
      const wing = new T.CircleGeometry(0.075, 14);
      wing.translate(0.07, 0, 0);
      const left = mesh(wing, color, body);
      const right = mesh(wing, color, body);
      this.wings.push({ body, left, right, seed: i * 11 + 3 });
      this.group.add(body);
    }
    this.group.add(this.smoke.mesh, this.flies.mesh);
  }
  ground(x: number, z: number): number {
    const far = smooth(3.2, 16, Math.hypot(x, z));
    return far * (Math.sin(x * 0.16 + 1) * 1.1 + Math.sin(z * 0.19 + x * 0.05) * 1.3 + 0.6) + smooth(20, 62, Math.hypot(x, z)) * (6 + Math.sin(x * 0.1) * 4 + Math.sin(z * 0.08 + 2) * 3);
  }
  reset(): void {
    this.smoke.clear();
    this.flies.reset();
    this.puff = 0;
  }
  event(type: string, value: number, at: readonly [number, number, number] | null): void {
    if (type === 'fireflies') this.flies.awake = value;
    if (type === 'gather') {
      this.flies.pull = value;
      if (at) this.flies.goal.set(...at);
    }
  }
  step({ dt, time }: PlaceContext): void {
    this.puff += dt;
    if (this.puff > 0.22) {
      this.puff = 0;
      this.smoke.burst(v3(5.6, this.ground(4.6, -12.5) + 3.7, -12.6), 1, { speed: 0.16, size: 0.42, up: 2.6, life: 3.2, alpha: 0.5, spread: 0.12, gravity: 0.05 + this.random() * 0.02 });
    }
    this.smoke.step(dt);
    this.flies.step(dt, time);
  }
  draw(time: number, camera: T.PerspectiveCamera): void {
    this.sails.rotation.z = -time * 0.75;
    for (const { body, left, right, seed } of this.wings) {
      const t = time * 0.5 + seed;
      body.position.set(wobble(t, seed) * 3.2, 1.0 + wobble(t * 1.4, seed + 1) * 0.6, -2.2 + wobble(t, seed + 2) * 1.8);
      body.rotation.set(-0.9, t * 0.9, 0);
      left.rotation.y = 0.35 + Math.sin(time * 22 + seed) * 0.9;
      right.rotation.y = Math.PI - 0.35 - Math.sin(time * 22 + seed) * 0.9;
    }
    const height = camera.userData.height ?? 1920;
    this.smoke.draw(height);
    this.flies.draw(time, height);
  }
  dispose(): void {
    disposeAll(this.group);
  }
}

const WALLS = ['#e8795a', '#f0b45c', '#7fb0a8', '#e9d3b0', '#c46a78', '#8f9fd0', '#d99a6c'];
/** A house front: bricks, window frames, and which windows are lit. */
function facade(color: string, floors: number, columns: number, seed: number): { map: T.CanvasTexture; glow: T.CanvasTexture } {
  const W = 512;
  const H = 1024;
  const random = seeded(seed);
  const cells = Array.from({ length: floors * columns }, () => random());
  const cell = (draw: (x: number, y: number, w: number, h: number, on: number) => void): void => {
    const cw = W / columns;
    const ch = (H * 0.74) / floors;
    cells.forEach((on, i) => draw((i % columns) * cw + cw * 0.24, H * 0.04 + Math.floor(i / columns) * ch + ch * 0.18, cw * 0.52, ch * 0.62, on));
  };
  const map = canvasTexture(W, H, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 16) for (let x = (y / 16) % 2 ? -20 : 0; x < W; x += 40) {
      g.fillStyle = shade(color, (random() - 0.5) * 0.22);
      g.fillRect(x + 1, y + 1, 38, 14);
    }
    cell((x, y, w, h, on) => {
      g.fillStyle = shade(color, -0.45);
      g.fillRect(x - 9, y - 9, w + 18, h + 18);
      g.fillStyle = '#fff6e6';
      g.fillRect(x - 6, y - 6, w + 12, h + 12);
      const sky = g.createLinearGradient(0, y, 0, y + h);
      sky.addColorStop(0, on > 0.5 ? '#9fd3ee' : '#6fa8cf');
      sky.addColorStop(1, '#dff3fb');
      g.fillStyle = sky;
      g.fillRect(x, y, w, h);
      g.fillStyle = on > 0.7 ? '#f4a8a0' : on > 0.4 ? '#fff' : '#f3d58a';
      g.fillRect(x, y, w * 0.2, h);
      g.fillRect(x + w * 0.8, y, w * 0.2, h);
      g.fillStyle = '#fff6e6';
      g.fillRect(x + w / 2 - 3, y, 6, h);
      g.fillRect(x, y + h * 0.42, w, 6);
      g.fillStyle = shade(color, -0.3);
      g.fillRect(x - 14, y + h + 9, w + 28, 9);
    });
  });
  const lit = canvasTexture(W, H, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    cell((x, y, w, h, on) => {
      if (on < 0.42) return;
      g.fillStyle = on > 0.75 ? '#ffcf73' : '#ffb24a';
      g.fillRect(x, y, w, h);
      g.fillStyle = '#7a4a1c';
      g.fillRect(x + w / 2 - 3, y, 6, h);
      g.fillRect(x, y + h * 0.42, w, 6);
    });
  });
  return { map, glow: lit };
}

/** A city street with shops, street lamps and passing cars. */
export class City implements Place {
  readonly group = new T.Group();
  readonly wind = [0.6, 0, -0.3] as const;
  readonly reach = 8;
  private readonly fronts: T.MeshStandardMaterial[] = [];
  private readonly shops: T.MeshBasicMaterial[] = [];
  private readonly bulbs: T.MeshBasicMaterial;
  private readonly lamps: T.PointLight[] = [];
  private readonly cars: Array<{ body: T.Group; wheels: T.Object3D[]; speed: number; offset: number; lights: T.MeshBasicMaterial }> = [];
  private readonly leaves = new Puffs(40, '#ffd08a');

  constructor() {
    const paving = canvasTexture(512, 512, (g, w, h) => {
      const r = seeded(8);
      for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) {
        g.fillStyle = shade('#d9cbb8', (r() - 0.5) * 0.16);
        g.fillRect((x * w) / 4, (y * h) / 4, w / 4, h / 4);
        g.strokeStyle = '#a8977f';
        g.lineWidth = 5;
        g.strokeRect((x * w) / 4, (y * h) / 4, w / 4, h / 4);
      }
    }, true);
    paving.repeat.set(20, 2.6);
    const walk = toon({ map: paving, rim: 0.1 });
    const asphalt = painted('#5d6270', 51, { strength: 0.12 });
    asphalt.repeat.set(16, 2);
    const curb = toon({ color: '#efe4d2', rim: 0.4 });
    for (const [z, d] of [[1.6, 6.4], [-9.6, 4]] as const) {
      mesh(box(80, 0.3, d), walk, this.group, [0, -0.15, z]);
      mesh(box(80, 0.34, 0.22), curb, this.group, [0, -0.14, z > 0 ? z - d / 2 : z + d / 2]);
    }
    mesh(box(80, 0.2, 6.2), toon({ map: asphalt, rim: 0.05 }), this.group, [0, -0.32, -4.6]);
    const stripe = toon({ color: '#fff2c4', rim: 0 });
    for (let i = -13; i <= 13; i += 1) mesh(box(1.3, 0.02, 0.13), stripe, this.group, [i * 2.8, -0.21, -4.6]).castShadow = false;
    for (let i = 0; i < 6; i += 1) mesh(box(0.42, 0.02, 5.2), stripe, this.group, [5 + i * 0.8, -0.205, -4.6]).castShadow = false;
    mesh(box(90, 0.2, 60), toon({ color: '#c9bba5', rim: 0 }), this.group, [0, -0.36, 30]);

    // Two rows of houses.
    const trim = toon({ color: '#fff4e2', rim: 0.5 });
    const dark = toon({ color: '#3a3340', rim: 0.7 });
    const r = seeded(22);
    for (const [row, z, turn] of [[0, -14, 0], [1, 14, Math.PI]] as const) {
      let x = -28;
      for (let i = 0; x < 28; i += 1) {
        const w = 3.6 + r() * 1.7;
        const h = 6.5 + r() * 6.5;
        const color = WALLS[(i * 3 + row) % WALLS.length]!;
        const { map, glow } = facade(color, Math.max(2, Math.round(h / 2.4)), w > 4.4 ? 4 : 3, i + row * 40 + 3);
        const wall = toon({ map, rim: 0.2, glow: '#ffffff', glowMap: glow, glowPower: 0 });
        this.fronts.push(wall);
        const house = new T.Group();
        house.position.set(x + w / 2, 0, z);
        house.rotation.y = turn;
        this.group.add(house);
        ink(mesh(box(w, h, 5), [0, 1, 2, 3, 4, 5].map((n) => (n === 4 ? wall : toon({ color: shade(color, -0.12), rim: 0.2 }))) as unknown as T.Material, house, [0, h / 2, 0]), 0.0022);
        ink(mesh(box(w + 0.3, 0.32, 5.3), trim, house, [0, h + 0.1, 0]), 0.0022);
        mesh(box(w, 0.2, 0.25), trim, house, [0, 2.75, 2.55]);
        // Shop window with a striped awning.
        const glass = new T.MeshBasicMaterial({ color: '#bfe2ea' });
        this.shops.push(glass);
        ink(mesh(box(w * 0.86, 2.15, 0.12), dark, house, [0, 1.12, 2.5]), 0.0022);
        mesh(box(w * 0.46, 1.5, 0.1), glass, house, [-w * 0.16, 1.2, 2.54]);
        mesh(box(w * 0.2, 1.9, 0.1), toon({ color: WALLS[(i + 4) % WALLS.length]!, rim: 0.6 }), house, [w * 0.27, 0.98, 2.55]);
        const stripes = canvasTexture(256, 32, (g) => {
          for (let k = 0; k < 10; k += 1) {
            g.fillStyle = k % 2 ? '#fff6e6' : shade(WALLS[(i + 2) % WALLS.length]!, -0.1);
            g.fillRect(k * 25.6, 0, 26, 32);
          }
        });
        const awning = ink(mesh(box(w * 0.9, 0.06, 0.95), toon({ map: stripes, rim: 0.5 }), house, [0, 2.42, 2.95]), 0.0022);
        awning.rotation.x = 0.42;
        x += w + 0.04;
      }
    }

    // Lamps, trees and small things on the pavement.
    this.bulbs = new T.MeshBasicMaterial({ color: '#fff6dd' });
    for (const x of [-7.2, -2.3, 3.4, 9]) {
      const lamp = new T.Group();
      lamp.position.set(x, 0, -1.25);
      this.group.add(lamp);
      ink(mesh(lathe([[0.16, 0], [0.16, 0.14], [0.07, 0.3], [0.05, 0.5], [0.04, 3], [0.07, 3.04], [0.001, 3.06]], 14), dark, lamp), 0.0024);
      ink(mesh(new T.SphereGeometry(0.2, 20, 14), this.bulbs, lamp, [0, 3.24, 0]), 0.0024);
      ink(mesh(new T.ConeGeometry(0.17, 0.14, 14), dark, lamp, [0, 3.46, 0]), 0.0024);
    }
    for (const x of [-2.3, 3.4]) {
      const light = new T.PointLight(0xffc67a, 0, 9, 1.5);
      light.position.set(x, 3.0, -0.7);
      this.lamps.push(light);
      this.group.add(light);
    }
    const bark = toon({ map: woodTexture('#7a4e39', 6), rim: 0.5 });
    const leaf = toon({ vertexColors: true, rim: 0.25 });
    for (const [x, z] of [[-6.6, -1.2], [6.1, -1.2], [-9.4, -1.2], [-6, -8.6], [1.4, -8.6], [8.5, -8.6]] as const) {
      ink(mesh(box(0.9, 0.16, 0.9), trim, this.group, [x, 0.06, z]), 0.0022);
      tree(this.group, x, z, 2.2, GREENS, x * 5, bark, leaf);
    }
    const hydrant = ink(mesh(lathe([[0.17, 0], [0.17, 0.08], [0.12, 0.1], [0.12, 0.42], [0.15, 0.44], [0.12, 0.54], [0.05, 0.62], [0.001, 0.63]], 18), toon({ color: '#e2422e', rim: 0.8 }), this.group, [1.75, 0, -1.1]), 0.003);
    ink(mesh(new T.CylinderGeometry(0.05, 0.05, 0.4, 10), toon({ color: '#f5c33b' }), hydrant, [0, 0.33, 0]), 0.003).rotation.z = Math.PI / 2;
    for (const y of [0.46, 0.66, 0.82]) ink(mesh(box(1.5, 0.09, y < 0.5 ? 0.4 : 0.05), toon({ map: woodTexture('#c98a52', 4), rim: 0.4 }), this.group, [-3.6, y, y < 0.5 ? -0.95 : -1.16]), 0.0024);
    for (const x of [-4.2, -3.0]) mesh(box(0.06, 0.46, 0.4), dark, this.group, [x, 0.23, -0.95]);

    // Cars drive past on the far lanes.
    for (const [i, color] of ['#e8503a', '#3f8fd6', '#f4b63a', '#54b08a', '#f3f0ea'].entries()) this.cars.push(this.car(color, i));
    this.group.add(this.leaves.mesh);
  }
  private car(color: string, i: number): (typeof this.cars)[number] {
    const body = new T.Group();
    const paint = toon({ color, rim: 1 });
    const shape = new T.Shape();
    shape.moveTo(-1.25, 0);
    shape.lineTo(1.25, 0);
    shape.quadraticCurveTo(1.34, 0.4, 1.12, 0.47);
    shape.lineTo(0.7, 0.52);
    shape.quadraticCurveTo(0.5, 0.98, 0.25, 1.0);
    shape.lineTo(-0.55, 1.0);
    shape.quadraticCurveTo(-0.85, 0.96, -0.95, 0.54);
    shape.quadraticCurveTo(-1.36, 0.5, -1.25, 0);
    const side = new T.ExtrudeGeometry(shape, { depth: 1.0, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 10 });
    side.translate(0, 0.22, -0.5);
    ink(mesh(side, paint, body), 0.0026);
    const glass = toon({ color: '#bfe6f2', rim: 1 });
    for (const z of [0.6, -0.6]) for (const [x, w] of [[0.2, 0.5], [-0.42, 0.52]] as const) mesh(box(w, 0.3, 0.02), glass, body, [x, 0.98, z]);
    const wheels = [-0.78, 0.78].map((x) => {
      const wheel = new T.Group();
      wheel.position.set(x, 0.24, 0);
      for (const z of [0.5, -0.5]) {
        ink(mesh(new T.CylinderGeometry(0.26, 0.26, 0.2, 22), toon({ color: '#2b2730', rim: 0.6 }), wheel, [0, 0, z]), 0.0024).rotation.x = Math.PI / 2;
        mesh(new T.CylinderGeometry(0.13, 0.13, 0.23, 5), toon({ color: '#e8e4da' }), wheel, [0, 0, z]).rotation.x = Math.PI / 2;
      }
      body.add(wheel);
      return wheel;
    });
    const lights = new T.MeshBasicMaterial({ color: '#fff3c9' });
    for (const z of [0.36, -0.36]) mesh(new T.SphereGeometry(0.09, 12, 8), lights, body, [1.27, 0.5, z]);
    this.group.add(body);
    return { body, wheels, lights, speed: 3.2 + hash(i + 2) * 2, offset: i * 13 + hash(i) * 5 };
  }
  ground(_x: number, z: number): number {
    return z < -1.6 && z > -7.6 ? -0.22 : 0;
  }
  reset(): void {
    this.leaves.clear();
  }
  event(): void {}
  step({ dt }: PlaceContext): void {
    this.leaves.step(dt);
  }
  draw(time: number, camera: T.PerspectiveCamera): void {
    const night = clamp(camera.userData.night ?? 0);
    for (const m of this.fronts) m.emissiveIntensity = night * 1.15;
    for (const m of this.shops) m.color.set('#bfe2ea').lerp(new T.Color('#ffd58a').multiplyScalar(1.5), night);
    this.bulbs.color.set('#fff6dd').lerp(new T.Color('#ffd890').multiplyScalar(2.6), night);
    for (const l of this.lamps) l.intensity = night * 9;
    this.cars.forEach(({ body, wheels, speed, offset, lights }, i) => {
      const lane = i % 2;
      const x = ((((time + 20) * speed + offset * 4) % 64) + 64) % 64 - 32;
      body.position.set(lane ? -x : x, -0.22 + Math.abs(Math.sin(time * 9 + i)) * 0.012, lane ? -6.0 : -3.2);
      body.rotation.y = lane ? Math.PI : 0;
      for (const w of wheels) w.rotation.z = -(x / 0.26);
      lights.color.set('#fff3c9').multiplyScalar(1 + night * 2.4);
    });
    this.leaves.draw(camera.userData.height ?? 1920);
  }
  dispose(): void {
    disposeAll(this.group);
  }
}

/** An architectural cinema cyclorama soundstage with soft-box light panels and a layered plinth. */
export class StudioSet implements Place {
  readonly group = new T.Group();
  readonly wind = [0, 0, -0.35] as const;
  readonly reach = 5.5;
  tint = '#344154';
  private readonly paper = toon({ color: '#ffffff', rim: 0.12, of: 'plaster', rough: 0.86, side: T.DoubleSide });
  private readonly low = toon({ color: '#ffffff', rim: 0.42, of: 'plaster', rough: 0.62 });
  private readonly trim = toon({ color: '#d7c4a5', rim: 0.75, of: 'metal', rough: 0.34, metal: 0.55 });
  private readonly glowBar = toon({ color: '#fff2dc', glow: '#ffd69e', glowPower: 0.9, rim: 0.2, rough: 0.3 });
  private readonly panels: T.Mesh[] = [];

  constructor() {
    const curve = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 23) * (Math.PI / 2);
      return new T.Vector2(6.5 + Math.sin(a) * 3.8, 3.8 - Math.cos(a) * 3.8);
    });
    mesh(new T.LatheGeometry([new T.Vector2(0.01, 0), ...curve, new T.Vector2(10.3, 18)], 64, Math.PI * 0.32, Math.PI * 1.36), this.paper, this.group).castShadow = false;
    const floor = mesh(new T.CircleGeometry(30, 48), this.paper, this.group, [0, -0.004, 0]);
    floor.rotation.x = -Math.PI / 2;
    floor.castShadow = false;
    // Layered architectural studio stage deck with warm brass/champagne rim accent.
    mesh(new T.CylinderGeometry(2.15, 2.26, 0.06, 64), this.low, this.group, [0.18, 0.01, -0.1]);
    mesh(new T.CylinderGeometry(1.78, 1.84, 0.08, 64), this.low, this.group, [0.18, 0.04, -0.1]);
    const rim = mesh(new T.TorusGeometry(1.81, 0.016, 12, 72), this.trim, this.group, [0.18, 0.082, -0.1]);
    rim.rotation.x = Math.PI / 2;
    // Architectural fluted backdrop columns and cinema softbox light strips for rich depth bokeh.
    for (const [x, z, h, r] of [[-4.8, -5.2, 6.2, 0.56], [-2.55, -5.8, 6.8, 0.42], [2.75, -5.8, 6.8, 0.42], [4.95, -5.1, 6.2, 0.56]] as const) {
      mesh(new T.CylinderGeometry(r, r * 1.04, h, 24), this.low, this.group, [x, h / 2, z]);
    }
    // Diffused vertical cinema key-rim light tubes behind the columns.
    for (const [x, z, y, h] of [[-3.65, -5.55, 2.5, 4.2], [3.85, -5.55, 2.5, 4.2], [0, -6.15, 3.85, 0.14]] as const) {
      const bar = mesh(h < 0.5 ? box(4.6, 0.14, 0.08) : box(0.14, h, 0.08), this.glowBar, this.group, [x, y, z]);
      bar.castShadow = false;
      this.panels.push(bar);
    }
    // Subtle architectural horizon plinth bench in far background.
    mesh(box(9.6, 0.34, 1.1), this.low, this.group, [0, 0.17, -5.6]);
  }
  ground(x: number, z: number): number {
    return Math.hypot(x - 0.18, z + 0.1) < 1.82 ? 0.08 : Math.hypot(x - 0.18, z + 0.1) < 2.22 ? 0.04 : 0;
  }
  reset(): void {}
  event(): void {}
  step(): void {}
  draw(time: number): void {
    this.paper.color.set(this.tint);
    this.low.color.set(this.tint).lerp(new T.Color('#ffffff'), 0.18);
    this.panels.forEach((m, i) => {
      const mat = m.material as T.MeshStandardMaterial;
      mat.emissiveIntensity = 0.8 + Math.sin(time * 0.9 + i * 1.5) * 0.12;
    });
  }
  dispose(): void {
    disposeAll(this.group);
  }
}
