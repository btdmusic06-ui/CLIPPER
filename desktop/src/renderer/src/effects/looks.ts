import { clamp, hexToRgb, num, str, type Params } from './types';

/** Grid points per side of a look table. 33 is what editors expect from a .cube file. */
export const LUT_SIZE = 33;

const luma = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const smooth = (low: number, high: number, x: number): number => {
  const t = clamp((x - low) / (high - low));
  return t * t * (3 - 2 * t);
};

/** One color, in and out, as Rec. 709 display values 0-1. Strength 0 leaves the color alone. */
export function gradeColor(input: readonly [number, number, number], params: Params): [number, number, number] {
  let [r, g, b] = input;
  const warmth = num(params, 'warmth');
  const tint = num(params, 'tint');
  r *= 1 + warmth * 0.16;
  b *= 1 - warmth * 0.18;
  g *= 1 - tint * 0.1;
  r *= 1 + tint * 0.04;
  b *= 1 + tint * 0.05;

  const gamma = 2 ** -num(params, 'exposure');
  const contrast = num(params, 'contrast');
  const curve = (x: number): number => {
    const v = clamp(x) ** gamma;
    // Blend towards an S-curve for more contrast, or towards flat grey for less.
    return contrast >= 0 ? v + (v * v * (3 - 2 * v) - v) * contrast : v + (0.42 - v) * -contrast * 0.6;
  };
  r = curve(r);
  g = curve(g);
  b = curve(b);

  const y = luma(r, g, b);
  const split = num(params, 'split');
  const shadow = hexToRgb(str(params, 'shadows', '#808080'));
  const highlight = hexToRgb(str(params, 'highlights', '#808080'));
  const shadowGrey = luma(...shadow);
  const highlightGrey = luma(...highlight);
  const low = (1 - smooth(0, 0.6, y)) * split;
  const high = smooth(0.35, 1, y) * split;
  r += (shadow[0] - shadowGrey) * low * 0.42 + (highlight[0] - highlightGrey) * high * 0.36;
  g += (shadow[1] - shadowGrey) * low * 0.42 + (highlight[1] - highlightGrey) * high * 0.36;
  b += (shadow[2] - shadowGrey) * low * 0.42 + (highlight[2] - highlightGrey) * high * 0.36;

  const saturation = 1 + num(params, 'saturation');
  const y2 = luma(r, g, b);
  r = y2 + (r - y2) * saturation;
  g = y2 + (g - y2) * saturation;
  b = y2 + (b - y2) * saturation;

  const fade = num(params, 'fade') * 0.16;
  const strength = num(params, 'strength', 1);
  const finish = (value: number, original: number): number => {
    const faded = fade + clamp(value) * (1 - fade * 1.35);
    return clamp(original + (faded - original) * strength);
  };
  return [finish(r, input[0]), finish(g, input[1]), finish(b, input[2])];
}

/** The look as a table, red changing fastest: the order both .cube files and 3D textures use. */
export function buildLut(params: Params, size = LUT_SIZE): Float32Array {
  const table = new Float32Array(size ** 3 * 3);
  let at = 0;
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        const out = gradeColor([r / (size - 1), g / (size - 1), b / (size - 1)], params);
        table[at] = out[0];
        table[at + 1] = out[1];
        table[at + 2] = out[2];
        at += 3;
      }
    }
  }
  return table;
}

export function cubeFile(title: string, params: Params): string {
  const table = buildLut(params);
  const lines = [`TITLE "${title.replace(/["\r\n]/g, '')}"`, `LUT_3D_SIZE ${LUT_SIZE}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0'];
  for (let i = 0; i < table.length; i += 3) {
    lines.push(`${table[i]!.toFixed(6)} ${table[i + 1]!.toFixed(6)} ${table[i + 2]!.toFixed(6)}`);
  }
  return `${lines.join('\n')}\n`;
}
