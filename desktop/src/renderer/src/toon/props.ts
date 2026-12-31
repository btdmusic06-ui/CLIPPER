import * as T from 'three';
import { box, canvasTexture, hash, ink, lathe, mesh, painted, smooth, spring, toon, v3 } from './look';
import { disposeAll } from './place';

type Make = (g: T.Group) => void;
const LINE = 0.0034;
const part = (g: T.Object3D, geometry: T.BufferGeometry, color: string, at: readonly [number, number, number] = [0, 0, 0], rim = 0.9): T.Mesh => ink(mesh(geometry, toon({ color, rim }), g, at), LINE);
const flat = (points: ReadonlyArray<readonly [number, number]>, depth: number, round = 0.03): T.BufferGeometry => {
  const g = new T.ExtrudeGeometry(new T.Shape(points.map(([x, y]) => new T.Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelSegments: 3, curveSegments: 24 });
  g.translate(0, 0, -depth / 2);
  return g;
};
const turnX = (m: T.Mesh): T.Mesh => {
  m.rotation.x = Math.PI / 2;
  return m;
};

/** How many coins fill the jar. */
const JAR = 40;
/** Original props, each about 0.6 across and centred on its own middle. */
const MAKE = {
  bulb: (g) => {
    ink(mesh(lathe([[0.001, 0.32], [0.12, 0.29], [0.21, 0.18], [0.22, 0.06], [0.16, -0.06], [0.1, -0.15], [0.1, -0.18], [0.001, -0.18]], 30), toon({ color: '#ffd84a', glow: '#ffb81f', glowPower: 0.75, rim: 1 }), g), LINE);
    for (let i = 0; i < 3; i += 1) turnX(part(g, new T.TorusGeometry(0.085, 0.026, 8, 22), '#a9b2bd', [0, -0.21 - i * 0.045, 0]));
    part(g, new T.SphereGeometry(0.05, 12, 8), '#4a4452', [0, -0.35, 0]);
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 6) * Math.PI * 1.25 - Math.PI * 0.125;
      part(g, new T.CapsuleGeometry(0.018, 0.07, 4, 8), '#ffe98f', [Math.cos(a) * 0.38, 0.1 + Math.sin(a) * 0.38, 0]).rotation.z = a - Math.PI / 2;
    }
  },
  coin: (g) => {
    turnX(part(g, new T.CylinderGeometry(0.31, 0.31, 0.07, 44), '#f6b92e'));
    part(g, new T.TorusGeometry(0.27, 0.028, 8, 44), '#ffdc6e');
    for (const z of [0.045, -0.045]) {
      const s = new T.TubeGeometry(new T.CatmullRomCurve3([v3(0.1, 0.1, z), v3(0.02, 0.15, z), v3(-0.09, 0.1, z), v3(-0.05, 0.02, z), v3(0.06, -0.03, z), v3(0.09, -0.1, z), v3(-0.02, -0.15, z), v3(-0.1, -0.1, z)]), 40, 0.024, 8);
      part(g, s, '#c57a12');
      part(g, box(0.034, 0.4, 0.03), '#c57a12', [0, 0, z]);
    }
  },
  clock: (g) => {
    turnX(part(g, new T.CylinderGeometry(0.32, 0.32, 0.12, 44), '#e8503a'));
    turnX(part(g, new T.CylinderGeometry(0.265, 0.265, 0.13, 44), '#fffaf0'));
    for (let i = 0; i < 12; i += 1) part(g, box(0.02, i % 3 ? 0.03 : 0.055, 0.02), '#3a3340', [Math.sin((i * Math.PI) / 6) * 0.225, Math.cos((i * Math.PI) / 6) * 0.225, 0.07]).rotation.z = -(i * Math.PI) / 6;
    for (const [name, l, w] of [['hour', 0.12, 0.034], ['minute', 0.19, 0.024]] as const) {
      const hand = new T.Group();
      hand.name = name;
      hand.position.z = 0.085;
      part(hand, box(w, l, 0.014), '#3a3340', [0, l / 2, 0]);
      g.add(hand);
    }
    for (const s of [-1, 1]) part(g, new T.SphereGeometry(0.1, 18, 12, 0, 7, 0, 1.6), '#f6c343', [s * 0.2, 0.28, 0]).rotation.z = -s * 0.6;
  },
  book: (g) => {
    for (const s of [-1, 1]) {
      part(g, box(0.32, 0.42, 0.03), '#3d7fd0', [s * 0.165, 0, -0.03]).rotation.y = -s * 0.22;
      part(g, box(0.29, 0.38, 0.045), '#fff8ea', [s * 0.158, 0, 0.012]).rotation.y = -s * 0.22;
      for (let i = 0; i < 5; i += 1) mesh(box(0.19, 0.014, 0.004), toon({ color: '#b9a98e' }), g, [s * 0.158, 0.12 - i * 0.06, 0.045]).rotation.y = -s * 0.22;
    }
  },
  rocket: (g) => {
    ink(mesh(lathe([[0.001, 0.4], [0.05, 0.34], [0.12, 0.2], [0.14, 0.02], [0.12, -0.16], [0.09, -0.22], [0.001, -0.22]], 30), toon({ color: '#f8f4ec', rim: 1 }), g), LINE);
    ink(mesh(lathe([[0.001, 0.41], [0.052, 0.345], [0.1, 0.25], [0.001, 0.25]], 26), toon({ color: '#e8503a' }), g), LINE);
    turnX(part(g, new T.CylinderGeometry(0.06, 0.06, 0.05, 24), '#4fb4e6', [0, 0.08, 0.125]));
    for (let i = 0; i < 3; i += 1) {
      const fin = part(g, flat([[0.1, -0.02], [0.24, -0.2], [0.22, -0.3], [0.1, -0.18]], 0.02, 0.01), '#e8503a');
      fin.rotation.y = (i * Math.PI * 2) / 3 + 0.5;
    }
    const fire = ink(mesh(new T.ConeGeometry(0.075, 0.24, 16), toon({ color: '#ffb52e', glow: '#ff7a1a', glowPower: 1.2 }), g, [0, -0.34, 0]), LINE);
    fire.rotation.z = Math.PI;
    fire.name = 'fire';
  },
  heart: (g) => {
    const s = new T.Shape();
    s.moveTo(0, -0.27);
    s.bezierCurveTo(-0.44, 0.02, -0.3, 0.34, -0.12, 0.29);
    s.bezierCurveTo(-0.04, 0.27, 0, 0.2, 0, 0.17);
    s.bezierCurveTo(0, 0.2, 0.04, 0.27, 0.12, 0.29);
    s.bezierCurveTo(0.3, 0.34, 0.44, 0.02, 0, -0.27);
    const h = new T.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.07, bevelSegments: 6, curveSegments: 20 });
    h.translate(0, 0, -0.035);
    part(g, h, '#ef4560').name = 'beat';
  },
  phone: (g) => {
    part(g, flat([[-0.15, -0.3], [0.15, -0.3], [0.15, 0.3], [-0.15, 0.3]], 0.03, 0.03), '#2d2a38');
    const screen = canvasTexture(180, 340, (c, w, h) => {
      const f = c.createLinearGradient(0, 0, w, h);
      f.addColorStop(0, '#7a5cf0');
      f.addColorStop(1, '#ff7d9c');
      c.fillStyle = f;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.92)';
      for (const [x, y, bw] of [[16, 46, 96], [66, 98, 98], [16, 150, 118]] as const) {
        c.beginPath();
        c.roundRect(x, y, bw, 36, 14);
        c.fill();
      }
      c.beginPath();
      c.arc(w / 2, 286, 26, 0, 7);
      c.fill();
    });
    mesh(new T.PlaneGeometry(0.3, 0.57), new T.MeshBasicMaterial({ map: screen }), g, [0, 0, 0.048]);
  },
  plant: (g) => {
    ink(mesh(lathe([[0.001, -0.32], [0.13, -0.32], [0.18, -0.08], [0.2, -0.08], [0.2, -0.02], [0.001, -0.04]], 26), toon({ color: '#d9703f' }), g), LINE);
    part(g, new T.CylinderGeometry(0.018, 0.024, 0.3, 8), '#4f9d3f', [0, 0.1, 0]);
    for (const [a, y, l] of [[0.9, 0.08, 1], [-0.9, 0.16, 1], [0.55, 0.26, 0.8], [-0.35, 0.32, 0.7]] as const) {
      const leaf = part(g, new T.SphereGeometry(0.13 * l, 18, 12), '#63b548', [Math.sin(a) * 0.14 * l, y + 0.03, 0]);
      leaf.scale.set(1, 0.46, 0.3);
      leaf.rotation.z = a > 0 ? 0.6 : Math.PI - 0.6;
    }
  },
  globe: (g) => {
    const map = canvasTexture(512, 256, (c, w, h) => {
      c.fillStyle = '#3f9fe0';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#6fbf52';
      for (const [x, y, rx, ry, a] of [[95, 80, 48, 34, 0.4], [130, 160, 24, 46, -0.2], [265, 78, 40, 26, 0], [272, 140, 34, 46, 0.1], [370, 76, 78, 34, 0.1], [430, 172, 32, 20, 0]] as const) {
        c.beginPath();
        c.ellipse(x, y, rx, ry, a, 0, 7);
        c.fill();
      }
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, w, 16);
      c.fillRect(0, h - 18, w, 18);
    });
    const ball = ink(mesh(new T.SphereGeometry(0.3, 40, 28), toon({ map, rim: 1 }), g), LINE);
    ball.name = 'spin';
  },
  gear: (g) => {
    const s = new T.Shape();
    const n = 10;
    for (let i = 0; i < n * 4; i += 1) {
      const a = ((i + 0.5) / (n * 4)) * Math.PI * 2;
      const r = i % 4 < 2 ? 0.31 : 0.235;
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    const hole = new T.Path();
    hole.absarc(0, 0, 0.1, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const geometry = new T.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 2, curveSegments: 26 });
    geometry.translate(0, 0, -0.045);
    part(g, geometry, '#9aa8b8').name = 'wheel';
  },
  gift: (g) => {
    part(g, box(0.44, 0.34, 0.44), '#7a5cf0', [0, -0.08, 0]);
    part(g, box(0.48, 0.1, 0.48), '#8d72f5', [0, 0.13, 0]);
    for (const [w, d] of [[0.09, 0.5], [0.5, 0.09]] as const) part(g, box(w, 0.46, d), '#ffd23e', [0, -0.03, 0]);
    for (const s of [-1, 1]) part(g, new T.TorusGeometry(0.075, 0.028, 10, 22), '#ffd23e', [s * 0.085, 0.24, 0]).rotation.z = s * 0.5;
  },
  star: (g) => {
    part(g, flat(Array.from({ length: 10 }, (_, i) => [Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.14 : 0.32), Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.14 : 0.32)] as const), 0.05, 0.035), '#ffcb2e');
  },
  cup: (g) => {
    ink(mesh(lathe([[0.001, -0.24], [0.13, -0.24], [0.2, 0.14], [0.21, 0.15], [0.18, 0.15], [0.17, 0.1], [0.001, 0.1]], 30), toon({ color: '#f7f1e6', rim: 1 }), g), LINE);
    mesh(new T.CylinderGeometry(0.172, 0.172, 0.01, 28), toon({ color: '#7a4a2c' }), g, [0, 0.108, 0]);
    part(g, new T.TorusGeometry(0.085, 0.026, 10, 24), '#f7f1e6', [0.22, -0.03, 0]);
    part(g, new T.TorusGeometry(0.168, 0.022, 8, 36), '#e8503a', [0, -0.05, 0]).rotation.x = Math.PI / 2;
  },
  key: (g) => {
    part(g, new T.TorusGeometry(0.12, 0.038, 12, 32), '#f2b233', [0, 0.19, 0]);
    part(g, new T.CylinderGeometry(0.034, 0.034, 0.42, 14), '#f2b233', [0, -0.13, 0]);
    for (const y of [-0.2, -0.3]) part(g, box(0.12, 0.05, 0.05), '#f2b233', [0.07, y, 0]);
  },
  chart: (g) => {
    ['#4fb4e6', '#63b548', '#ffcb2e', '#ef5b43'].forEach((c, i) => {
      const h = 0.14 + i * 0.13;
      part(g, box(0.11, h, 0.11), c, [-0.24 + i * 0.16, -0.27 + h / 2, 0]);
    });
    part(g, box(0.72, 0.035, 0.2), '#3a3340', [0, -0.29, 0]);
    const arrow = part(g, new T.TubeGeometry(new T.CatmullRomCurve3([v3(-0.3, -0.02, 0.09), v3(-0.08, 0.1, 0.09), v3(0.08, 0.16, 0.09), v3(0.27, 0.36, 0.09)]), 24, 0.02, 8), '#ffffff');
    arrow.castShadow = false;
    part(g, new T.ConeGeometry(0.055, 0.1, 14), '#ffffff', [0.3, 0.39, 0.09]).rotation.z = -0.75;
  },
  house: (g) => {
    part(g, box(0.44, 0.32, 0.36), '#fff1d9', [0, -0.12, 0]);
    part(g, flat([[-0.31, 0], [0.31, 0], [0, 0.28]], 0.42, 0.012), '#e0533d', [0, 0.05, 0]);
    part(g, box(0.1, 0.19, 0.02), '#8a5a3c', [0, -0.18, 0.185]);
    for (const x of [-0.14, 0.14]) mesh(box(0.085, 0.085, 0.02), new T.MeshBasicMaterial({ color: '#ffd77a' }), g, [x, -0.08, 0.185]);
  },
  sun: (g) => {
    ink(mesh(new T.SphereGeometry(0.2, 32, 22), toon({ color: '#ffc93a', glow: '#ff9f1c', glowPower: 0.7 }), g), LINE);
    const rays = new T.Group();
    rays.name = 'wheel';
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      part(rays, new T.ConeGeometry(0.045, 0.12, 10), '#ffb01f', [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0]).rotation.z = a - Math.PI / 2;
    }
    g.add(rays);
  },
  moon: (g) => {
    const s = new T.Shape();
    s.absarc(0, 0, 0.29, 0.7, Math.PI * 2 - 0.7, false);
    s.absarc(0.16, 0, 0.21, Math.PI * 2 - 1.1, 1.1, true);
    const geometry = new T.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 40 });
    geometry.translate(-0.02, 0, -0.035);
    part(g, geometry, '#ffe79a');
  },
  cloud: (g) => {
    for (const [x, y, r] of [[-0.2, -0.04, 0.14], [0, 0.05, 0.2], [0.2, -0.03, 0.15], [0.03, -0.08, 0.15], [-0.1, -0.09, 0.12]] as const) part(g, new T.SphereGeometry(r, 24, 16), '#ffffff', [x, y, 0]);
    for (const [x, y] of [[-0.16, -0.28], [0.02, -0.33], [0.18, -0.27]] as const) part(g, new T.CapsuleGeometry(0.018, 0.06, 4, 8), '#4fb4e6', [x, y, 0]);
  },
  magnet: (g) => {
    part(g, new T.TorusGeometry(0.19, 0.07, 16, 36, Math.PI), '#e8503a', [0, 0.05, 0]);
    for (const s of [-1, 1]) {
      part(g, new T.CylinderGeometry(0.07, 0.07, 0.2, 20), '#e8503a', [s * 0.19, -0.05, 0]);
      part(g, new T.CylinderGeometry(0.074, 0.074, 0.11, 20), '#eef0f2', [s * 0.19, -0.2, 0]);
    }
  },
  apple: (g) => {
    ink(mesh(lathe([[0.001, 0.13], [0.07, 0.19], [0.18, 0.18], [0.25, 0.04], [0.21, -0.14], [0.1, -0.24], [0.001, -0.21]], 34), toon({ map: painted('#e23f35', 3, { angle: 1.5 }), rim: 1 }), g), LINE);
    part(g, new T.CylinderGeometry(0.014, 0.02, 0.15, 8), '#6b4630', [0.01, 0.24, 0]).rotation.z = -0.25;
    const leaf = part(g, new T.SphereGeometry(0.09, 16, 10), '#63b548', [0.11, 0.27, 0]);
    leaf.scale.set(1, 0.42, 0.25);
    leaf.rotation.z = 0.35;
  },
  trophy: (g) => {
    ink(mesh(lathe([[0.001, -0.3], [0.15, -0.3], [0.15, -0.23], [0.04, -0.2], [0.035, -0.08], [0.12, -0.02], [0.2, 0.14], [0.21, 0.28], [0.17, 0.28], [0.001, 0.2]], 32), toon({ color: '#f7bd2f', rim: 1 }), g), LINE);
    for (const s of [-1, 1]) part(g, new T.TorusGeometry(0.085, 0.022, 10, 24), '#f7bd2f', [s * 0.23, 0.14, 0]);
  },
  jar: (g) => {
    const wall = toon({ color: '#d8f1f4', rim: 1, rough: 0.06, opacity: 0.15 });
    const glass = mesh(lathe([[0.001, -0.3], [0.19, -0.3], [0.225, -0.26], [0.225, 0.14], [0.17, 0.22], [0.17, 0.27], [0.185, 0.28], [0.185, 0.3], [0.16, 0.3]], 40), wall, g);
    glass.castShadow = false;
    glass.renderOrder = 4;
    part(g, new T.TorusGeometry(0.176, 0.016, 10, 40), '#f7f1e6', [0, 0.285, 0]).rotation.x = Math.PI / 2;
    const label = canvasTexture(256, 128, (c, w, h) => {
      c.fillStyle = '#fff6df';
      c.beginPath();
      c.roundRect(6, 6, w - 12, h - 12, 22);
      c.fill();
      c.strokeStyle = '#e8503a';
      c.lineWidth = 8;
      c.stroke();
      c.fillStyle = '#e8503a';
      c.font = '900 58px Archivo, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('SAVE', w / 2, h / 2 + 4);
    });
    const tag = mesh(new T.CylinderGeometry(0.229, 0.229, 0.17, 24, 1, true, -0.62, 1.24), toon({ map: label, rim: 0.3 }), g, [0, -0.08, 0]);
    tag.castShadow = false;
    const gold = toon({ color: '#f6b92e', rim: 0.8, rough: 0.3 });
    for (let i = 0; i < JAR; i += 1) {
      const a = i * 2.39996;
      const r = 0.045 + 0.095 * Math.sqrt(hash(i + 3));
      const coin = mesh(new T.CylinderGeometry(0.08, 0.08, 0.022, 22), gold, g, [Math.cos(a) * r, -0.275 + i * 0.0118, Math.sin(a) * r]);
      coin.rotation.set((hash(i) - 0.5) * 0.7, 0, (hash(i + 20) - 0.5) * 0.7);
      coin.name = `level${i}`;
    }
  },
  table: (g) => {
    mesh(lathe([[0.001, -0.04], [0.36, -0.04], [0.385, -0.02], [0.385, 0.0], [0.37, 0.012], [0.001, 0.012]], 56), toon({ color: '#c98a52', rim: 0.6, of: 'wood' }), g);
    mesh(lathe([[0.22, -0.7], [0.22, -0.675], [0.06, -0.64], [0.034, -0.56], [0.034, -0.1], [0.09, -0.04]], 28), toon({ color: '#3a3340', rim: 0.8, rough: 0.35 }), g);
  },
  battery: (g) => {
    part(g, new T.CylinderGeometry(0.17, 0.17, 0.5, 40), '#2f3542', [0, -0.03, 0]);
    part(g, new T.CylinderGeometry(0.174, 0.174, 0.14, 40), '#f39a2d', [0, 0.15, 0]);
    part(g, new T.CylinderGeometry(0.06, 0.06, 0.05, 24), '#c9d0d8', [0, 0.245, 0]);
    ink(mesh(flat([[0.035, 0.13], [-0.075, -0.02], [-0.008, -0.02], [-0.035, -0.13], [0.075, 0.025], [0.008, 0.025]], 0.02, 0.006), toon({ color: '#7dff8a', glow: '#3ddc5a', glowPower: 0.9, rim: 1 }), g, [0, -0.08, 0.176]), LINE);
  },
  panel: (g) => {
    const tilt = new T.Group();
    tilt.rotation.x = -0.62;
    tilt.position.y = 0.06;
    g.add(tilt);
    part(tilt, box(0.78, 0.52, 0.035), '#dfe6ee');
    mesh(box(0.73, 0.47, 0.02), toon({ color: '#1f4fa3', rim: 1, rough: 0.18 }), tilt, [0, 0, 0.014]);
    for (let i = 1; i < 6; i += 1) mesh(box(0.008, 0.47, 0.004), toon({ color: '#b9d2f5' }), tilt, [-0.365 + i * 0.1217, 0, 0.026]);
    for (let i = 1; i < 4; i += 1) mesh(box(0.73, 0.008, 0.004), toon({ color: '#b9d2f5' }), tilt, [0, -0.235 + i * 0.1175, 0.026]);
    part(g, new T.CylinderGeometry(0.03, 0.03, 0.32, 16), '#8b95a3', [0, -0.12, -0.05]);
    part(g, new T.CylinderGeometry(0.16, 0.18, 0.035, 32), '#8b95a3', [0, -0.28, -0.05]);
  },
  laptop: (g) => {
    part(g, box(0.72, 0.035, 0.46), '#cfd6de', [0, -0.24, 0.06]);
    mesh(box(0.6, 0.006, 0.2), toon({ color: '#3a4150', rough: 0.6 }), g, [0, -0.22, 0]);
    mesh(box(0.2, 0.006, 0.11), toon({ color: '#b4bdc8', rough: 0.5 }), g, [0, -0.22, 0.2]);
    const lid = new T.Group();
    lid.position.set(0, -0.225, -0.17);
    lid.rotation.x = -0.24;
    g.add(lid);
    part(lid, box(0.72, 0.47, 0.028), '#cfd6de', [0, 0.235, 0]);
    mesh(box(0.66, 0.4, 0.008), toon({ color: '#5a6bff', glow: '#4456ff', glowPower: 0.55, rough: 0.3 }), lid, [0, 0.24, 0.016]);
    for (const [w, y, c] of [[0.42, 0.34, '#ffffff'], [0.3, 0.27, '#ffd23e'], [0.36, 0.2, '#c9d2ff']] as const) mesh(box(w, 0.032, 0.006), toon({ color: c, glow: c, glowPower: 0.35 }), lid, [-0.26 + w / 2, y, 0.022]);
  },
  bottle: (g) => {
    ink(mesh(lathe([[0.001, -0.33], [0.14, -0.33], [0.155, -0.31], [0.155, 0.08], [0.13, 0.16], [0.06, 0.2], [0.055, 0.24], [0.001, 0.24]], 40), toon({ color: '#1fb5a8', rim: 1, rough: 0.22 }), g), LINE);
    part(g, new T.CylinderGeometry(0.068, 0.068, 0.09, 30), '#2f3542', [0, 0.27, 0]);
    part(g, new T.CylinderGeometry(0.158, 0.158, 0.2, 40, 1, true), '#fff6e6', [0, -0.1, 0]);
    part(g, new T.SphereGeometry(0.045, 20, 14), '#ff7a45', [0, -0.1, 0.15]).scale.z = 0.3;
  },
  headphones: (g) => {
    part(g, new T.TorusGeometry(0.25, 0.03, 14, 48, Math.PI), '#3a3340', [0, 0.03, 0]);
    part(g, new T.TorusGeometry(0.235, 0.026, 12, 40, Math.PI * 0.6), '#ff7a45', [0, 0.03, 0]).rotation.z = Math.PI * 0.2;
    for (const s of [-1, 1]) {
      part(g, new T.CylinderGeometry(0.115, 0.125, 0.07, 34), '#3a3340', [s * 0.265, -0.06, 0]).rotation.z = Math.PI / 2;
      part(g, new T.TorusGeometry(0.085, 0.038, 14, 32), '#ff7a45', [s * 0.215, -0.06, 0]).rotation.y = Math.PI / 2;
    }
  },
  plinth: (g) => {
    mesh(lathe([[0.001, 0.36], [1.16, 0.36], [1.2, 0.33], [1.2, 0.2], [1.17, 0.17], [1.36, 0.17], [1.4, 0.14], [1.4, 0.0]], 72), toon({ color: '#f4ece2', rim: 0.5, rough: 0.45 }), g);
    mesh(new T.TorusGeometry(1.2, 0.014, 10, 96), toon({ color: '#ff9f43', rim: 0.6, glow: 0.6 }), g, [0, 0.185, 0]).rotation.x = Math.PI / 2;
  },
} satisfies Record<string, Make>;
export type PropName = keyof typeof MAKE;
/** What the editor offers. Furniture only makes sense where a storyboard puts it. */
export const PROP_NAMES = (Object.keys(MAKE) as PropName[]).filter((n) => n !== 'table' && n !== 'plinth');
/** Things a hand can hold, and their size there. */
const IN_HAND: Partial<Record<PropName, number>> = { cup: 0.44, coin: 0.36, phone: 0.46, book: 0.66, key: 0.5, apple: 0.44, gift: 0.56, plant: 0.62, heart: 0.5, star: 0.5, trophy: 0.62, magnet: 0.52, bulb: 0.52, clock: 0.5, globe: 0.55 };
export const canHold = (name: PropName): boolean => Object.hasOwn(IN_HAND, name);
/** Where a hand is and how it is turned. */
export type Held = () => { at: T.Vector3; turn: number; tip: number };
export const isProp = (name: string): name is PropName => Object.hasOwn(MAKE, name);

/** Where a prop floats, beside the first character's shoulder. */
export const PROP_AT = [0.88, 1.32, 0.12] as const;

const BURSTS = { coins: ['#f6b92e', '#ffd45e'], confetti: ['#ff6b3d', '#ffd23e', '#4cc3ff', '#7be07b', '#ff7fb0'] } as const;
export type BurstName = keyof typeof BURSTS;
export const isBurst = (name: string): name is BurstName => Object.hasOwn(BURSTS, name);
const EACH = 16;

/** Coins or paper that rain down and settle. The same time always gives the same picture. */
class Rain {
  readonly group = new T.Group();
  private readonly sheets: T.InstancedMesh[];
  private readonly pose = new T.Object3D();
  constructor(private readonly name: BurstName) {
    const geometry = name === 'coins' ? new T.CylinderGeometry(0.062, 0.062, 0.018, 18) : box(0.055, 0.004, 0.036);
    this.sheets = BURSTS[name].map((color) => {
      const m = new T.InstancedMesh(geometry, toon({ color, rim: 0.6 }), EACH);
      m.frustumCulled = false;
      m.castShadow = true;
      this.group.add(m);
      return m;
    });
  }
  draw(age: number, size: number): void {
    const coins = this.name === 'coins';
    this.sheets.forEach((sheet, s) => {
      for (let i = 0; i < EACH; i += 1) {
        const r = (n: number): number => hash(i * 7.13 + s * 31.7 + n * 3.31);
        const t = age - r(0) * (coins ? 0.7 : 0.4);
        const fall = coins ? 1.9 + r(1) * 0.7 : 0.6 + r(1) * 0.35;
        const from = 2.9 + r(2) * 0.8;
        const spin = (4 + r(3) * 8) * (r(4) > 0.5 ? 1 : -1);
        let y = coins ? from - fall * t - 2.2 * t * t : from - fall * t;
        let turn = t * spin;
        const land = coins ? (-fall + Math.sqrt(fall * fall + 8.8 * from)) / 4.4 : from / fall;
        if (t > land) {
          // One small bounce, then flat on the ground.
          const u = t - land;
          y = coins ? Math.max(0, 1.5 * u - 5.5 * u * u) : 0;
          turn = y > 0 ? turn : 0;
        }
        this.pose.position.set((r(5) - 0.5) * 2.7 + (coins ? 0 : Math.sin(t * 3 + i) * 0.09), y + 0.012, (r(6) - 0.5) * 1.5 + 0.35);
        this.pose.rotation.set(turn, r(7) * 6, turn * 0.6);
        this.pose.scale.setScalar(t > 0 ? size : 0.0001);
        this.pose.updateMatrix();
        sheet.setMatrixAt(i, this.pose.matrix);
      }
      sheet.instanceMatrix.needsUpdate = true;
    });
  }
}

/** Shows props that pop in, bob in the air and pop out again. */
export class Props {
  readonly group = new T.Group();
  private readonly made = new Map<PropName, T.Group>();
  private shown: Array<{ name: PropName; body: T.Group; at: T.Vector3; since: number; until: number; size: number; held: Held | null; still: boolean; hero: boolean; toss: { from: T.Vector3; to: T.Vector3; at: number; over: number } | null }> = [];
  private level = 0;

  private readonly rains = new Map<BurstName, Rain>();
  private falling: Array<{ rain: Rain; since: number; size: number }> = [];

  reset(): void {
    for (const { body } of this.shown) body.visible = false;
    for (const { rain } of this.falling) rain.group.visible = false;
    this.shown = [];
    this.falling = [];
    this.level = 0;
  }
  show(name: PropName, time: number, size: number, at: readonly [number, number, number], held: Held | null = null, still = false, hero = false): void {
    let body = this.made.get(name);
    if (!body) {
      body = new T.Group();
      (MAKE[name] as Make)(body);
      this.made.set(name, body);
      this.group.add(body);
    }
    // A new prop in the same spot replaces the old one.
    if (!held && !still && !hero) for (const s of this.shown) if (!s.held && !s.still && !s.hero && s.at.distanceTo(v3(...at)) < 0.3 && s.name !== name) s.until = Math.min(s.until, time + 0.16);
    this.shown = this.shown.filter((s) => s.name !== name);
    this.shown.push({ name, body, at: v3(...at), since: time, until: Infinity, size, held, still, hero, toss: null });
  }
  /** Lets go of something so that it flies in an arc and lands at a point. */
  toss(name: PropName, time: number, over: number, to: readonly [number, number, number]): void {
    const s = this.shown.find((x) => x.name === name);
    if (!s) return;
    s.toss = { from: s.held ? s.held().at.clone() : s.at.clone(), to: v3(...to), at: time, over };
    s.until = time + over + 0.02;
  }
  /** How many coins the jar holds. */
  fill(count: number): void {
    this.level = count;
  }
  burst(name: BurstName, time: number, size: number, at: readonly [number, number, number]): void {
    let rain = this.rains.get(name);
    if (!rain) {
      rain = new Rain(name);
      this.rains.set(name, rain);
      this.group.add(rain.group);
    }
    rain.group.visible = true;
    rain.group.position.set(...at);
    this.falling = [...this.falling.filter((f) => f.rain !== rain), { rain, since: time, size }];
  }
  draw(time: number): void {
    for (const { rain, since, size } of this.falling) rain.draw(time - since, size);
    for (const { name, body, at, since, until, size, held, still, hero, toss } of this.shown) {
      const age = time - since;
      const out = until === Infinity ? 1 : 1 - smooth(until - 0.16, until, time);
      const k = still ? size : Math.max(0, spring(age, 11, 0.5)) * (toss ? Number(time < until) : out) * size * (held ? IN_HAND[name] ?? 0.5 : 1);
      body.visible = k > 0.01;
      if (!body.visible) continue;
      body.scale.setScalar(k);
      if (name === 'jar') body.children.forEach((c) => c.name.startsWith('level') && (c.visible = Number(c.name.slice(5)) < this.level));
      if (still) {
        body.position.copy(at);
        body.rotation.set(0, 0, 0);
        continue;
      }
      if (toss && time >= toss.at) {
        const f = Math.min(1, (time - toss.at) / toss.over);
        body.position.lerpVectors(toss.from, toss.to, f);
        body.position.y += 4 * 0.3 * f * (1 - f);
        body.rotation.set(f * 11, 0.4, 0);
        continue;
      }
      if (held) {
        const h = held();
        body.position.copy(h.at);
        body.rotation.set(-0.95 * h.tip, h.turn + (name === 'cup' ? 2.4 : 0.15), 0, 'YXZ');
        if (name === 'cup' && h.tip) body.rotation.set(0.95 * h.tip * Math.cos(2.4), h.turn + 2.4, 0.95 * h.tip * Math.sin(2.4), 'YXZ');
        continue;
      }
      const land = 1 - smooth(0, 0.55, age);
      // On a plinth a thing drops in, then turns slowly from side to side so its front stays in view.
      body.position.copy(at).add(v3(0, hero ? land * land * 0.9 + Math.sin(age * 1.8) * 0.018 : Math.sin(age * 2.2) * 0.035, 0));
      body.rotation.set(hero ? 0 : Math.sin(age * 1.3) * 0.07, Math.sin(age * (hero ? 0.8 : 1.1)) * (hero ? 0.7 : 0.42) + land * 4.5, hero ? 0 : Math.sin(age * 1.7) * 0.05);
      body.traverse((o) => {
        if (o.name === 'spin') o.rotation.y = age * 1.1;
        else if (o.name === 'wheel') o.rotation.z = age * 0.9;
        else if (o.name === 'minute') o.rotation.z = -age * 3.6;
        else if (o.name === 'hour') o.rotation.z = -age * 0.3 - 1;
        else if (o.name === 'fire') o.scale.y = 1 + Math.sin(age * 40) * 0.2;
        else if (o.name === 'beat') o.scale.setScalar(1 + 0.1 * Math.max(0, Math.sin(age * 7.5)) ** 6);
      });
    }
  }
  find(name: string): T.Vector3 | null {
    return this.shown.find((s) => s.name === name)?.body.position.clone() ?? null;
  }
  dispose(): void {
    disposeAll(this.group);
  }
}
