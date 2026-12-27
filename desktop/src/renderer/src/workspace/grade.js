import { clamp } from './model';
export const hues = [
  ['Red', 0, '#ff6167'],
  ['Orange', 30, '#ff9b48'],
  ['Yellow', 58, '#ffda56'],
  ['Green', 120, '#68da81'],
  ['Cyan', 180, '#3adadb'],
  ['Blue', 234, '#527dff'],
  ['Violet', 278, '#a071ff'],
  ['Pink', 320, '#ff6dc5'],
];
export const wheelNames = ['Shadows', 'Midtones', 'Highlights', 'Global'];
const n = (x) => Math.round(x * 255);
const channels = ['RGB', 'Red', 'Green', 'Blue'];
function tables(grade) {
  return channels.map((ch) => {
    const pts = grade.curves[ch] || [0, 25, 50, 75, 100];
    return Uint8ClampedArray.from({ length: 256 }, (_, i) => {
      const x = (i * (pts.length - 1)) / 255,
        k = Math.min(pts.length - 2, Math.floor(x));
      return (pts[k] + (pts[k + 1] - pts[k]) * (x - k)) * 2.55;
    });
  });
}
export function needsPixels(g) {
  return (
    g &&
    (g.tint ||
      g.temperature ||
      g.shadows ||
      g.highlights ||
      Object.keys(g.hsl).length ||
      Object.keys(g.wheels).length ||
      Object.values(g.curves).some((a) => a.some((v, i) => v !== 25 * i)))
  );
}
function tintRGB(h, s, b, l) {
  const c = (1 - Math.abs(2 * l - 1)) * clamp(s, 0, 1);
  const chroma = (1 - Math.abs(((h / 60) % 2) - 1)) * c;
  const m = l - c / 2 + b;
  if (h < 60) return [m + c, m + chroma, m];
  if (h < 120) return [m + chroma, m + c, m];
  if (h < 180) return [m, m + c, m + chroma];
  if (h < 240) return [m, m + chroma, m + c];
  if (h < 300) return [m + chroma, m, m + c];
  return [m + c, m, m + chroma];
}
export function gradePixels(ctx, w, h, g) {
  if (!needsPixels(g)) return;
  const bitmap = ctx.getImageData(0, 0, w, h),
    data = bitmap.data;
  const [rgb, R, G, B] = tables(g),
    temp = g.temperature * 0.53,
    tint = g.tint * 0.42;
  const grades = hues.filter(([key]) => g.hsl[key]);
  const wheels = Object.entries(g.wheels).map(([name, [x, y]]) => {
    const a = Math.atan2(y, x),
      power = Math.hypot(x, y) * 53;
    return [
      name,
      power * Math.cos(a),
      power * Math.cos(a - (2 * Math.PI) / 3),
      power * Math.cos(a + (2 * Math.PI) / 3),
    ];
  });
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i],
      green = data[i + 1],
      b = data[i + 2];
    const light = (r * 0.2126 + green * 0.7152 + b * 0.0722) / 255;
    if (grades.length) {
      const mx = Math.max(r, green, b),
        mn = Math.min(r, green, b),
        delta = mx - mn;
      if (delta > 1) {
        const hue =
          ((mx === r ? (green - b) / delta : mx === green ? 2 + (b - r) / delta : 4 + (r - green) / delta) * 60 +
            360) %
          360;
        const l = (mx + mn) / 510,
          s = delta / 255 / (1 - Math.abs(2 * l - 1));
        let dh = 0,
          ds = 0,
          dl = 0;
        for (const [key, base] of grades) {
          const d = Math.abs(base - hue),
            factor = Math.max(0, 1 - Math.min(d, 360 - d) / 43);
          const channel = g.hsl[key];
          dh += (channel.hue || 0) * factor;
          ds += ((channel.saturation || 0) * factor) / 100;
          dl += ((channel.brightness || 0) * factor) / 270;
        }
        const arr = tintRGB((hue + dh + 720) % 360, s * (1 + ds), dl, l);
        r = n(arr[0]);
        green = n(arr[1]);
        b = n(arr[2]);
      }
    }
    const lift = g.shadows * (1 - light) ** 2 + g.highlights * light ** 2;
    r += lift + temp + tint * 0.4;
    green += lift - tint;
    b += lift - temp + tint * 0.4;
    for (const [zone, wr, wg, wb] of wheels) {
      const amount =
        zone === 'Global'
          ? 1
          : zone === 'Highlights'
            ? light ** 2
            : zone === 'Midtones'
              ? 4 * light * (1 - light)
              : (1 - light) ** 2;
      r += amount * wr;
      green += amount * wg;
      b += amount * wb;
    }
    data[i] = R[rgb[clamp(Math.round(r), 0, 255)]];
    data[i + 1] = G[rgb[clamp(Math.round(green), 0, 255)]];
    data[i + 2] = B[rgb[clamp(Math.round(b), 0, 255)]];
  }
  ctx.putImageData(bitmap, 0, 0);
}
