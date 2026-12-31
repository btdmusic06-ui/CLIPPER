import * as T from 'three';
import { box, clamp, glow, hash, ink, lathe, mesh, mix, painted, seeded, smooth, soft, toon, v3 } from './look';
import { Puffs, disposeAll, type Place, type PlaceContext } from './place';

const THROW = 0.42;
const ROD = 1.28;
const BORE = 0.56;
const CRANK_Y = 0.92;
/** Top of the piston when it is highest. */
const TOP = CRANK_Y + THROW + ROD + 0.3;
/** Space left above the piston: a tenth of the full cylinder. */
const GAP = (THROW * 2) / 9;
const HEAD_Y = TOP + GAP;
const LIFT = 0.17;
const COUNT = 260;
const PI = Math.PI;

/** Height of the piston's top for a crank angle, 0 at the top of the stroke. */
export const pistonTop = (angle: number): number => CRANK_Y + THROW * Math.cos(angle) + Math.sqrt(ROD * ROD - (THROW * Math.sin(angle)) ** 2) + 0.3;
/** How far a valve is open, 0 to 1. The cycle is 4 pi: intake, compression, power, exhaust. */
export function valveLift(which: 'in' | 'out', cycle: number): number {
  const centre = which === 'in' ? PI * 0.5 : PI * 3.5;
  const wide = PI * 0.62;
  let d = (((cycle - centre) % (PI * 4)) + PI * 4) % (PI * 4);
  if (d > PI * 2) d -= PI * 4;
  return Math.abs(d) < wide ? Math.cos((d / wide) * (PI / 2)) ** 1.5 : 0;
}
/** Gas temperature and color through the cycle, 0 cold to 1 burning. */
export function heatAt(cycle: number): number {
  const c = ((cycle % (PI * 4)) + PI * 4) % (PI * 4);
  if (c < PI) return 0.03;
  if (c < PI * 2) return mix(0.03, 0.22, ((c - PI) / PI) ** 2);
  if (c < PI * 3) return mix(1, 0.5, (c - PI * 2) / PI);
  return mix(0.46, 0.3, Math.min(1, ((c - PI * 3) / PI) * 2.2));
}

const spiral = (turns: number, radius: number, height: number, wire: number): T.TubeGeometry => {
  const points = Array.from({ length: turns * 16 + 1 }, (_, i) => {
    const t = i / (turns * 16);
    return v3(Math.cos(t * turns * PI * 2) * radius, t * height, Math.sin(t * turns * PI * 2) * radius);
  });
  return new T.TubeGeometry(new T.CatmullRomCurve3(points), turns * 22, wire, 8);
};

/** One cylinder of a petrol engine, cut open. Every part moves as the real one does. */
export class EngineSet implements Place {
  readonly group = new T.Group();
  readonly wind = [0, 0, -0.35] as const;
  readonly reach = 4;
  tint = '#f1ece1';
  private readonly rig = new T.Group();
  private readonly crank = new T.Group();
  private readonly rod = new T.Group();
  private readonly piston = new T.Group();
  private readonly valves: Array<{ which: 'in' | 'out'; stem: T.Group; spring: T.Mesh; cam: T.Group; tilt: number; top: T.Vector3; down: T.Vector3; port: T.Vector3 }> = [];
  private readonly gas: T.Points;
  private readonly bits: Array<{ p: T.Vector3; v: T.Vector3; kind: number; state: 'port' | 'in' | 'gone'; delay: number }> = [];
  private readonly links: T.InstancedMesh;
  private readonly flash = glow('#fff0b0', 1.8, 2);
  private readonly fire = new T.PointLight(0xff9a3a, 0, 5, 1.2);
  private readonly arc: T.Mesh;
  private readonly smoke = new Puffs(200, '#9a9298');
  private readonly room: T.Mesh;
  private readonly gears: T.Group[] = [];
  private readonly random = seeded(3);
  private cycle = 0;
  private from = 0;
  private to = 0;
  private startAt = 0;
  private endAt = 0;
  private rate = 0;
  private time = 0;
  private spark = 0;

  constructor() {
    this.group.add(this.rig);
    const steel = toon({ map: painted('#dfe5ea', 1, { strength: 0.12 }), rim: 0.8 });
    const iron = toon({ map: painted('#8d99a6', 2, { strength: 0.18 }), rim: 0.7 });
    const cut = toon({ map: painted('#e4573d', 3, { strength: 0.12 }), rim: 0.3 });
    const body = toon({ map: painted('#5b7f9e', 4, { strength: 0.16 }), rim: 0.6, side: T.DoubleSide });
    const headMetal = toon({ map: painted('#4d6f8d', 5, { strength: 0.16 }), rim: 0.6 });
    const brass = toon({ color: '#e0a53a', rim: 1 });
    const dark = toon({ color: '#2d3440', rim: 0.8 });

    // Cylinder: a half shell, so the inside faces the viewer. Red marks where it was cut.
    const low = CRANK_Y + 0.62;
    const high = HEAD_Y;
    const wall = (r: number, y0: number, y1: number, m: T.Material): T.Mesh => {
      const g = new T.CylinderGeometry(r, r, y1 - y0, 48, 1, true, PI / 2, PI);
      return mesh(g, m, this.rig, [0, (y0 + y1) / 2, 0]);
    };
    wall(BORE + 0.02, low, high, toon({ map: painted('#c9d3dc', 6, { strength: 0.1, angle: 1.57 }), rim: 0.2, side: T.DoubleSide }));
    ink(wall(BORE + 0.2, low, high, body), 0.003);
    for (const s of [-1, 1]) {
      ink(mesh(box(0.18, high - low, 0.035), cut, this.rig, [s * (BORE + 0.11), (low + high) / 2, 0.0]), 0.003);
      // Cooling water, seen in the cut.
      for (let i = 0; i < 4; i += 1) mesh(box(0.075, 0.24, 0.045), toon({ color: '#49b6e8', rim: 0.2, glow: '#1f7fb8', glowPower: 0.35 }), this.rig, [s * (BORE + 0.115), low + 0.24 + i * 0.36, 0.003]);
    }
    for (let i = 0; i < 6; i += 1) {
      const fin = mesh(new T.CylinderGeometry(BORE + 0.34, BORE + 0.34, 0.045, 48, 1, false, PI / 2, PI), body, this.rig, [0, low + 0.14 + i * 0.29, 0]);
      ink(fin, 0.0024);
    }

    // Crankcase.
    const caseShape = new T.CylinderGeometry(0.86, 0.86, 1.0, 48, 1, true, PI * 0.0, PI);
    caseShape.rotateX(PI / 2);
    caseShape.rotateZ(PI);
    const pan = mesh(caseShape, body, this.rig, [0, CRANK_Y, -0.18]);
    pan.scale.y = 0.94;
    ink(pan, 0.003);
    const back = mesh(new T.CircleGeometry(0.86, 48), toon({ map: painted('#3f5b75', 7), rim: 0.2 }), this.rig, [0, CRANK_Y, -0.66]);
    back.scale.y = 0.94;
    ink(mesh(new T.TorusGeometry(0.86, 0.055, 10, 48, PI), cut, this.rig, [0, CRANK_Y, 0.32]), 0.003).rotation.z = PI;
    for (const s of [-1, 1]) ink(mesh(box(0.2, 0.62, 0.9), body, this.rig, [s * 0.78, CRANK_Y + 0.33, -0.16]), 0.003);
    mesh(new T.CylinderGeometry(0.78, 0.74, 0.02, 40), toon({ color: '#d79a2b', rim: 0.4, opacity: 0.9 }), this.rig, [0, CRANK_Y - 0.66, -0.16]).scale.z = 0.5;

    // Crankshaft: two weights joined by the pin.
    this.crank.position.set(0, CRANK_Y, 0);
    this.rig.add(this.crank);
    const weight = new T.Shape();
    weight.absarc(0, -0.1, 0.5, PI * 1.08, PI * 1.92, false);
    weight.lineTo(0.17, 0.42);
    weight.absarc(0, THROW, 0.17, 0, PI, false);
    weight.closePath();
    for (const z of [-0.24, 0.2]) {
      const g = new T.ExtrudeGeometry(weight, { depth: 0.1, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 24 });
      ink(mesh(g, iron, this.crank, [0, 0, z - 0.05]), 0.003);
    }
    for (const [y, r, z, l] of [[THROW, 0.1, 0, 0.5], [0, 0.13, -0.5, 0.52], [0, 0.13, 0.4, 0.28]] as const) {
      const pin = ink(mesh(new T.CylinderGeometry(r, r, l, 28), steel, this.crank, [0, y, z]), 0.003);
      pin.rotation.x = PI / 2;
    }
    const nose = ink(mesh(new T.CylinderGeometry(0.17, 0.17, 0.08, 6), brass, this.crank, [0, 0, 0.55]), 0.003);
    nose.rotation.x = PI / 2;

    // Connecting rod, pivoting on the piston's pin.
    this.rig.add(this.rod, this.piston);
    ink(mesh(box(0.13, ROD - 0.3, 0.1), steel, this.rod, [0, -ROD / 2, 0]), 0.003);
    for (const z of [0.052]) mesh(box(0.05, ROD - 0.42, 0.02), iron, this.rod, [0, -ROD / 2, z]);
    for (const [y, r] of [[0, 0.115], [-ROD, 0.185]] as const) {
      const eye = ink(mesh(new T.CylinderGeometry(r, r, 0.16, 32), steel, this.rod, [0, y, 0]), 0.003);
      eye.rotation.x = PI / 2;
      mesh(new T.CylinderGeometry(r * 0.56, r * 0.56, 0.175, 28), y ? iron : brass, this.rod, [0, y, 0]).rotation.x = PI / 2;
    }

    // Piston with three rings, cut so the pin shows.
    const crown = new T.CylinderGeometry(BORE - 0.012, BORE - 0.012, 0.16, 48);
    const metal = toon({ map: painted('#eef1f3', 8, { strength: 0.1 }), rim: 0.7, side: T.DoubleSide });
    ink(mesh(crown, metal, this.piston, [0, 0.22, 0]), 0.003);
    ink(mesh(new T.CylinderGeometry(BORE - 0.012, BORE - 0.012, 0.42, 48, 1, true, PI / 2, PI), metal, this.piston, [0, -0.06, 0]), 0.003);
    for (const s of [-1, 1]) ink(mesh(box(0.1, 0.42, 0.03), cut, this.piston, [s * (BORE - 0.062), -0.06, 0.0]), 0.0026);
    for (let i = 0; i < 3; i += 1) mesh(new T.TorusGeometry(BORE - 0.006, 0.013, 8, 60), dark, this.piston, [0, 0.262 - i * 0.05, 0]).rotation.x = PI / 2;

    // Cylinder head with two ports.
    const roof = new T.Shape();
    const w = BORE + 0.34;
    roof.moveTo(-w, 0);
    roof.lineTo(-BORE, 0);
    roof.lineTo(BORE, 0);
    roof.lineTo(w, 0);
    roof.lineTo(w, 0.62);
    roof.lineTo(-w, 0.62);
    roof.closePath();
    const block = new T.ExtrudeGeometry(roof, { depth: 0.42, bevelEnabled: false });
    ink(mesh(block, headMetal, this.rig, [0, HEAD_Y, -0.56]), 0.003);
    const face = mesh(new T.ShapeGeometry(roof), cut, this.rig, [0, HEAD_Y, -0.136]);
    face.castShadow = false;
    for (const which of ['in', 'out'] as const) {
      const s = which === 'in' ? -1 : 1;
      const color = which === 'in' ? '#3ea7e6' : '#b9574a';
      const curve = new T.CatmullRomCurve3([v3(s * 1.42, HEAD_Y + 0.56, 0), v3(s * 1.0, HEAD_Y + 0.5, 0), v3(s * 0.58, HEAD_Y + 0.37, 0), v3(s * 0.31, HEAD_Y + 0.16, 0), v3(s * 0.29, HEAD_Y - 0.0, 0)]);
      // The near half is removed, so the flow can be seen.
      const pipe = new T.TubeGeometry(curve, 44, 0.165, 24, false);
      const index = pipe.index!;
      const at = pipe.attributes.position!;
      const keep: number[] = [];
      for (let i = 0; i < index.count; i += 3) {
        const z = (at.getZ(index.getX(i)) + at.getZ(index.getX(i + 1)) + at.getZ(index.getX(i + 2))) / 3;
        if (z < 0.012) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
      }
      pipe.setIndex(keep);
      mesh(pipe, toon({ color, rim: 0.2, side: T.DoubleSide }), this.rig);
      const outside = new T.TubeGeometry(new T.CatmullRomCurve3([v3(s * 1.42, HEAD_Y + 0.56, -0.02), v3(s * 1.1, HEAD_Y + 0.53, -0.02), v3(s * 0.88, HEAD_Y + 0.46, -0.02)]), 20, 0.215, 24, false);
      const oat = outside.attributes.position!;
      const okeep: number[] = [];
      const oi = outside.index!;
      for (let i = 0; i < oi.count; i += 3) if (oat.getZ(oi.getX(i)) < 0.0) okeep.push(oi.getX(i), oi.getX(i + 1), oi.getX(i + 2));
      outside.setIndex(okeep);
      ink(mesh(outside, body, this.rig), 0.003);

      const seat = v3(s * 0.29, HEAD_Y + 0.012, 0);
      const stem = new T.Group();
      const disc = ink(mesh(lathe([[0.001, -0.02], [0.2, -0.016], [0.205, 0.012], [0.12, 0.05], [0.045, 0.12], [0.028, 0.22], [0.026, 1.02], [0.001, 1.02]], 32), steel, stem), 0.0028);
      disc.castShadow = true;
      ink(mesh(new T.CylinderGeometry(0.115, 0.1, 0.045, 28), brass, stem, [0, 0.985, 0]), 0.0028);
      this.rig.add(stem);
      const spring = mesh(spiral(6, 0.082, 1, 0.016), toon({ color: which === 'in' ? '#74d0ff' : '#ff9a7c', rim: 0.8 }), this.rig, [seat.x, HEAD_Y + 0.64, 0]);
      ink(spring, 0.0022);
      const cam = new T.Group();
      const lobe = new T.Shape();
      for (let i = 0; i <= 60; i += 1) {
        const a = (i / 60) * PI * 2;
        const d = Math.abs(a > PI ? a - PI * 2 : a);
        const r = 0.13 + (d < PI * 0.31 ? LIFT * Math.cos((d / (PI * 0.31)) * (PI / 2)) ** 1.5 : 0);
        lobe[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
      }
      ink(mesh(new T.ExtrudeGeometry(lobe, { depth: 0.16, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 }), brass, cam, [0, 0, -0.08]), 0.0028);
      const shaft = mesh(new T.CylinderGeometry(0.06, 0.06, 0.95, 20), steel, cam, [0, 0, -0.32]);
      shaft.rotation.x = PI / 2;
      const gear = new T.Group();
      gear.position.z = -0.72;
      const wheel = ink(mesh(new T.CylinderGeometry(0.31, 0.31, 0.07, 44), iron, gear), 0.0028);
      wheel.rotation.x = PI / 2;
      for (let i = 0; i < 22; i += 1) {
        const tooth = mesh(box(0.045, 0.06, 0.07), iron, gear, [Math.sin((i / 22) * PI * 2) * 0.33, Math.cos((i / 22) * PI * 2) * 0.33, 0]);
        tooth.rotation.z = -(i / 22) * PI * 2;
      }
      cam.add(gear);
      this.gears.push(gear);
      cam.position.set(seat.x, HEAD_Y + 1.02 + 0.13 + 0.008, 0);
      this.rig.add(cam);
      this.valves.push({ which, stem, spring, cam, tilt: 0, top: seat, down: v3(0, -1, 0), port: v3(s * 1.42, HEAD_Y + 0.56, 0) });
    }
    // Spark plug between the valves.
    const plug = new T.Group();
    plug.position.set(0, HEAD_Y, 0);
    this.rig.add(plug);
    ink(mesh(lathe([[0.001, 0.02], [0.045, 0.02], [0.045, 0.2], [0.075, 0.22], [0.075, 0.3], [0.05, 0.32], [0.04, 0.62], [0.001, 0.62]], 24), toon({ color: '#fbf7ee', rim: 0.5 }), plug), 0.0028);
    ink(mesh(new T.CylinderGeometry(0.075, 0.075, 0.09, 6), steel, plug, [0, 0.26, 0]), 0.0028);
    mesh(new T.CylinderGeometry(0.014, 0.014, 0.07, 10), steel, plug, [0, 0.0, 0]);
    const wire = new T.TubeGeometry(new T.CatmullRomCurve3([v3(0, 0.6, 0), v3(0, 0.95, 0.03), v3(0.02, 1.35, 0.05), v3(0.35, 1.62, -0.1), v3(0.9, 1.6, -0.4)]), 30, 0.032, 10);
    ink(mesh(wire, toon({ color: '#f2c230', rim: 0.8 }), plug), 0.0028);
    this.arc = mesh(new T.OctahedronGeometry(0.055, 0), new T.MeshBasicMaterial({ color: new T.Color(4, 4.4, 6) }), this.rig, [0, HEAD_Y - 0.055, 0]);
    this.arc.castShadow = false;
    this.flash.position.set(0, HEAD_Y - 0.12, 0.15);
    this.fire.position.set(0, HEAD_Y - 0.25, 0.5);
    this.rig.add(this.flash, this.fire);

    // Timing chain: the small wheel turns twice for every turn of the large ones.
    const sprocket = new T.Group();
    sprocket.position.z = -0.72;
    const small = ink(mesh(new T.CylinderGeometry(0.155, 0.155, 0.07, 30), iron, sprocket), 0.0028);
    small.rotation.x = PI / 2;
    for (let i = 0; i < 11; i += 1) {
      const tooth = mesh(box(0.045, 0.05, 0.07), iron, sprocket, [Math.sin((i / 11) * PI * 2) * 0.17, Math.cos((i / 11) * PI * 2) * 0.17, 0]);
      tooth.rotation.z = -(i / 11) * PI * 2;
    }
    this.crank.add(sprocket);
    this.links = new T.InstancedMesh(box(0.075, 0.042, 0.05), dark, 118);
    this.links.castShadow = true;
    this.rig.add(this.links);

    // Gas.
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('aColor', new T.BufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(T.DynamicDrawUsage));
    this.gas = new T.Points(geometry, new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uHeight: { value: 1920 }, tMap: { value: soft() } },
      vertexShader: `attribute vec4 aColor;varying vec4 vC;uniform float uHeight;void main(){vC=aColor;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=(.062+.05*aColor.a)*uHeight*projectionMatrix[1][1]*.5/max(.3,-m.z);}`,
      fragmentShader: `varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.8,r);if(a*vC.a<.01)discard;vec3 k=vC.rgb*(r>.72?.42:1.)+vec3(.35)*smoothstep(.35,.0,length(gl_PointCoord-vec2(.36,.34)));gl_FragColor=vec4(k,a*clamp(vC.a,0.,1.));}`,
    }));
    this.gas.frustumCulled = false;
    this.gas.renderOrder = 4;
    this.rig.add(this.gas);

    // A curved paper backdrop.
    const shape = Array.from({ length: 26 }, (_, i) => {
      const a = (i / 25) * (PI / 2);
      return new T.Vector2(6 + Math.sin(a) * 3.4, 3.4 - Math.cos(a) * 3.4);
    });
    const curve = new T.LatheGeometry([new T.Vector2(0.01, 0), ...shape, new T.Vector2(9.4, 16)], 64, PI * 0.36, PI * 1.28);
    this.room = mesh(curve, toon({ color: '#ffffff', rim: 0, side: T.DoubleSide }), this.group);
    this.room.castShadow = false;
    const floor = mesh(new T.CircleGeometry(30, 48), this.room.material as T.Material, this.group, [0, -0.004, 0]);
    floor.rotation.x = -PI / 2;
    floor.castShadow = false;
    const stand = ink(mesh(new T.CylinderGeometry(1.28, 1.36, 0.12, 60), toon({ map: painted('#33404d', 9), rim: 0.8 }), this.group, [0, 0.06, -0.1]), 0.003);
    stand.receiveShadow = true;
    this.group.add(this.smoke.mesh);
    this.rig.position.y = 0.05;
    this.reset();
  }

  ground(x: number, z: number): number {
    return Math.hypot(x, z + 0.1) < 1.3 ? 0.12 : 0;
  }
  reset(): void {
    this.time = 0;
    this.cycle = this.from = this.to = 0;
    this.startAt = this.endAt = 0;
    this.rate = 0;
    this.spark = 0;
    this.smoke.clear();
    this.fill(0);
    this.pose();
  }
  /**
   * turn: runs freely, value = turns each second.
   * set: jumps to a point in the cycle, in half turns (0 intake, 1 compression, 2 power, 3 exhaust).
   * stroke: moves to a point in the cycle, arriving after `place[0]` seconds.
   */
  event(type: string, value: number, at: readonly [number, number, number] | null): void {
    if (type === 'turn') {
      this.rate = value;
      this.endAt = this.startAt = 0;
    } else if (type === 'set') {
      this.cycle = value * PI;
      this.rate = 0;
      this.fill(this.cycle);
      this.pose();
    } else if (type === 'stroke') {
      this.from = this.cycle;
      this.to = value * PI;
      this.startAt = this.time;
      this.endAt = this.time + (at?.[0] ?? 1);
      this.rate = 0;
    } else if (type === 'spark') this.spark = 1;
  }
  private volume(): { top: number; bottom: number } {
    return { top: HEAD_Y - 0.03, bottom: pistonTop(this.cycle) + 0.045 };
  }
  /** Places the gas for a moment that is reached without playing up to it. */
  private fill(cycle: number): void {
    const r = this.random;
    this.bits.length = 0;
    const c = ((cycle % (PI * 4)) + PI * 4) % (PI * 4);
    const full = c >= PI * 0.95;
    const { top, bottom } = this.volume();
    for (let i = 0; i < COUNT; i += 1) {
      const a = r() * PI * 2;
      const d = Math.sqrt(r()) * (BORE - 0.06);
      this.bits.push({
        p: full ? v3(Math.cos(a) * d, mix(bottom, top, r()), -Math.abs(Math.sin(a) * d)) : this.valves[0] ? this.inlet(r()) : v3(),
        v: v3(r() - 0.5, r() - 0.5, r() - 0.5), kind: r(), state: full ? 'in' : 'port', delay: (i / COUNT) * 0.86,
      });
    }
  }
  private inlet(k: number): T.Vector3 {
    const r = this.random;
    return v3(mix(-1.5, -0.5, k), HEAD_Y + mix(0.57, 0.34, k) + (r() - 0.5) * 0.2, -r() * 0.12);
  }

  step({ dt, time }: PlaceContext): void {
    this.time = time;
    const before = this.cycle;
    if (this.endAt > this.startAt) {
      const k = clamp((time - this.startAt) / (this.endAt - this.startAt));
      this.cycle = mix(this.from, this.to, k * k * (3 - 2 * k) * 0.6 + k * 0.4);
    } else this.cycle += this.rate * PI * 2 * dt;
    const turn = PI * 4;
    const c = ((this.cycle % turn) + turn) % turn;
    // The spark comes as compression ends.
    if (Math.floor((before - PI * 1.97) / turn) !== Math.floor((this.cycle - PI * 1.97) / turn) && this.cycle > before) this.spark = 1;
    this.spark = Math.max(0, this.spark - dt * (this.rate > 1.5 ? 9 : 2.6));
    const { top, bottom } = this.volume();
    const velocity = (this.cycle - before) / dt;
    const inn = valveLift('in', c);
    const out = valveLift('out', c);
    const heat = heatAt(c);
    const r = this.random;
    const share = c < PI ? (1 - Math.cos(c)) / 2 : 1;
    for (const b of this.bits) {
      const jitter = 1.5 + heat * 4.5;
      b.v.x += (r() - 0.5) * jitter * dt * 9;
      b.v.y += (r() - 0.5) * jitter * dt * 9;
      b.v.z += (r() - 0.5) * jitter * dt * 6;
      b.v.multiplyScalar(1 - dt * 3.4);
      if (b.state === 'gone') {
        b.p.x += dt * (0.9 + b.kind) * Math.max(0.6, velocity * 0.35);
        b.p.y += dt * 0.12;
        if (c < PI && b.p.x > 1.45) {
          b.state = 'port';
          b.p.copy(this.inlet(0));
        }
      } else if (b.state === 'port') {
        // Pulled in as the piston makes room.
        if (inn > 0.12 && share > b.delay) {
          const goal = v3(-0.29 + (b.kind - 0.5) * 0.3, HEAD_Y - 0.06, -0.06 - b.kind * 0.1);
          const d = goal.sub(b.p);
          const l = d.length();
          if (l < 0.12 || b.p.y < top) {
            b.state = 'in';
            b.v.set((b.kind - 0.2) * 1.4, -1.6, -0.3);
          } else {
            const via = b.p.x < -0.62 ? v3(1, -0.32, 0) : d.divideScalar(l);
            b.p.addScaledVector(via, dt * (1.7 + b.kind) * Math.max(0.7, velocity * 0.35));
          }
        } else {
          b.p.x = Math.min(-0.62, b.p.x + dt * 0.12);
          b.p.y += (r() - 0.5) * dt * 0.4;
        }
      } else {
        b.p.addScaledVector(b.v, dt * 1.15);
        if (out > 0.1 && velocity > 0) {
          const goal = v3(0.3, HEAD_Y + 0.06, -0.08).sub(b.p);
          const l = goal.length();
          b.p.addScaledVector(goal, (dt * (0.8 + 1.5 * out) * Math.max(0.7, velocity * 0.4)) / Math.max(0.25, l));
          if (l < 0.17) {
            b.state = 'gone';
            b.p.set(0.42, HEAD_Y + 0.26, -0.05);
          }
        }
        if (b.state === 'in') {
          const d = Math.hypot(b.p.x, b.p.z);
          const limit = BORE - 0.07;
          if (d > limit) {
            b.p.x *= limit / d;
            b.p.z *= limit / d;
            b.v.x *= -0.6;
            b.v.z *= -0.6;
          }
          if (b.p.z > 0.02) b.p.z = 0.02;
          if (b.p.y > top) {
            b.p.y = top - r() * 0.02;
            b.v.y = -Math.abs(b.v.y);
          }
          if (b.p.y < bottom) {
            b.p.y = bottom + r() * 0.03;
            b.v.y = Math.abs(b.v.y) * 0.8;
          }
        }
      }
    }
    if (out > 0.3 && r() < dt * 26) this.smoke.burst(v3(1.55, HEAD_Y + 0.64, -0.05), 1, { speed: 0.5, size: 0.3, up: 0.8, life: 1.4, alpha: 0.3, spread: 0.1, gravity: 0.25 });
    this.smoke.step(dt);
    this.pose();
  }
  private pose(): void {
    const a = this.cycle;
    this.crank.rotation.z = -a;
    const top = pistonTop(a);
    this.piston.position.y = top - 0.3;
    this.rod.position.set(0, top - 0.3, 0);
    // The lower end sits on the crank pin.
    this.rod.rotation.z = Math.asin((THROW * Math.sin(a)) / ROD);
    for (const v of this.valves) {
      const lift = valveLift(v.which, a) * LIFT;
      v.stem.position.set(v.top.x, v.top.y - lift, v.top.z);
      v.spring.scale.y = 0.34 - lift;
      // The cam's nose points down exactly when the valve is fully open, at half the crank's speed.
      const centre = v.which === 'in' ? PI * 0.5 : PI * 3.5;
      v.cam.rotation.z = PI - (a - centre) / 2;
    }
    const path = this.path();
    const m = new T.Matrix4();
    const q = new T.Quaternion();
    const total = path.length;
    for (let i = 0; i < this.links.count; i += 1) {
      const [x, y, angle] = path.at(((i / this.links.count) * total + a * 0.155 + total * 40) % total);
      q.setFromAxisAngle(v3(0, 0, 1), angle);
      m.compose(v3(x, y, -0.72), q, v3(1, i % 2 ? 1 : 0.72, 1));
      this.links.setMatrixAt(i, m);
    }
    this.links.instanceMatrix.needsUpdate = true;
  }
  /** The chain's route around the three wheels. */
  private route: { length: number; at: (d: number) => [number, number, number] } | null = null;
  private path(): { length: number; at: (d: number) => [number, number, number] } {
    if (this.route) return this.route;
    const camY = HEAD_Y + 1.158;
    const points: T.Vector3[] = [];
    const arc = (x: number, y: number, r: number, a0: number, a1: number): void => {
      for (let i = 0; i <= 14; i += 1) points.push(v3(x + Math.cos(mix(a0, a1, i / 14)) * r, y + Math.sin(mix(a0, a1, i / 14)) * r, 0));
    };
    arc(0, CRANK_Y, 0.18, 0, -PI);
    arc(-0.29, camY, 0.345, PI, PI / 2);
    arc(0.29, camY, 0.345, PI / 2, 0);
    points.push(points[0]!.clone());
    const at: number[] = [0];
    for (let i = 1; i < points.length; i += 1) at.push(at[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
    this.route = {
      length: at[at.length - 1]!,
      at: (d) => {
        let i = 1;
        while (i < at.length - 1 && at[i]! < d) i += 1;
        const p = points[i - 1]!;
        const n = points[i]!;
        const k = clamp((d - at[i - 1]!) / Math.max(1e-6, at[i]! - at[i - 1]!));
        return [mix(p.x, n.x, k), mix(p.y, n.y, k), Math.atan2(n.y - p.y, n.x - p.x)];
      },
    };
    return this.route;
  }

  draw(time: number, camera: T.PerspectiveCamera): void {
    (this.room.material as T.MeshStandardMaterial).color.set(this.tint);
    const turn = PI * 4;
    const c = ((this.cycle % turn) + turn) % turn;
    const heat = heatAt(c);
    const { position, aColor } = this.gas.geometry.attributes as Record<string, T.BufferAttribute>;
    const cold = [new T.Color('#4cc3ff'), new T.Color('#ffd23e')];
    const hot = new T.Color('#ff7a1f').multiplyScalar(1.5);
    const white = new T.Color('#fff0a8').multiplyScalar(1.7);
    const burnt = new T.Color('#8d8791');
    const k = new T.Color();
    this.bits.forEach((b, i) => {
      position!.setXYZ(i, b.p.x, b.p.y, b.p.z + 0.02);
      const burning = c >= PI * 1.97;
      if (b.state === 'gone' || (burning && b.state === 'in')) {
        const h = b.state === 'gone' ? 0 : clamp((heat - 0.36) / 0.5);
        k.copy(burnt).lerp(hot, smooth(0, 0.35, h)).lerp(white, smooth(0.55, 1, h) * (0.4 + hash(i + Math.floor(time * 20)) * 0.6));
      } else k.copy(cold[b.kind < 0.24 ? 1 : 0]!);
      const edge = b.state === 'gone' ? clamp((1.55 - b.p.x) * 4) : b.state === 'port' ? clamp((b.p.x + 1.55) * 5) : 1;
      aColor!.setXYZW(i, k.r, k.g, k.b, 0.95 * edge);
    });
    position!.needsUpdate = aColor!.needsUpdate = true;
    const burn = c >= PI * 1.97 && c < PI * 3 ? clamp((heat - 0.45) / 0.55) : 0;
    this.flash.material.opacity = clamp(this.spark * 1.1 + burn * 0.55);
    this.flash.scale.setScalar(0.7 + this.spark * 1.6 + burn * 0.7);
    this.fire.intensity = burn * 7 + this.spark * 9;
    this.arc.visible = this.spark > 0.55;
    this.arc.rotation.set(time * 40, time * 33, 0);
    const height = camera.userData.height ?? 1920;
    (this.gas.material as T.ShaderMaterial).uniforms.uHeight!.value = height;
    this.smoke.draw(height);
  }
  anchor(name: string): T.Vector3 | null {
    const at: Record<string, T.Vector3> = {
      piston: v3(0.3, pistonTop(this.cycle) - 0.02, 0.2), intake: v3(-1.05, HEAD_Y + 0.5, 0), exhaust: v3(1.05, HEAD_Y + 0.5, 0), spark: v3(0, HEAD_Y + 0.27, 0.05),
      crank: v3(0.2, CRANK_Y - 0.2, 0.25), rod: v3(0.05, (CRANK_Y + pistonTop(this.cycle)) / 2, 0.1), cams: v3(0.29, HEAD_Y + 1.2, 0.05), gas: v3(0, (HEAD_Y + pistonTop(this.cycle)) / 2, 0.05),
      invalve: v3(-0.29, HEAD_Y - 0.02, 0.05), outvalve: v3(0.29, HEAD_Y - 0.02, 0.05), chain: v3(-0.5, HEAD_Y + 0.2, -0.7),
    };
    const p = at[name];
    return p ? this.rig.localToWorld(p) : null;
  }
  dispose(): void {
    disposeAll(this.group);
  }
}
