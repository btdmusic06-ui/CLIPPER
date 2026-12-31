import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const base = new URL('../index.css', import.meta.url);
const web = new URL('../../../../../web/app/studio/studio.css', import.meta.url);
const chrome = new URL('../components/studio-ui.css', import.meta.url);
const workbench = new URL('../../../../../web/public/workspace.css', import.meta.url);
const read = (file: URL) => readFileSync(file, 'utf8');
function token(css: string, name: string) {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\b`, 'i'));
  if (!match?.[1]) throw Error(`Missing palette token ${name}`);
  return match[1];
}
function luminance(hex: string) {
  const rgb = hex.slice(1).match(/../g)!.map((part) => parseInt(part, 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}
function contrast(a: string, b: string) {
  return (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
}

describe('warm stone Studio palette', () => {
  it('uses the same warm charcoal shell, surfaces and focus color in desktop and web Studio', () => {
    const native = read(base), browser = read(web);
    for (const name of ['canvas','layer-1','layer-2','layer-3','layer-4','layer-5','fiery','fiery-soft']) {
      expect(token(native, 'color-' + name)).toBe(token(browser, 'color-' + name));
    }
    expect(token(native, 'color-canvas')).toBe('#0b0b0d');
    expect(token(native, 'color-fiery')).toBe('#d6b074');
  });
  it('keeps normal text at WCAG AA contrast on all chrome layers and the primary button legible', () => {
    const native = read(base), dark = read(chrome).split('/* Captions and footage')[0]!;
    const layers = ['canvas','layer-1','layer-2','layer-3','layer-4','layer-5'].map((name) => token(native, 'color-' + name));
    for (const layer of layers) for (const name of ['white','zinc-300','zinc-400','zinc-500','zinc-600','orange-400']) {
      expect(contrast(token(dark, 'color-' + name), layer)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast('#14110b', token(native, 'color-fiery'))).toBeGreaterThanOrEqual(4.5);
  });
  it('preserves true media colors and the existing light theme', () => {
    const css = read(chrome);
    expect(css).toContain(":root[data-studio-theme='light'] .studio-ui {");
    expect(css).toContain('--color-fiery: #305afe');
    expect(css).toContain('.studio-ui [data-true-color],');
    expect(css).toContain('--color-black: #000');
    expect(css).toContain('--color-white: #fff');
    expect(css).toContain('--color-fiery: #8c9eff');
  });
  it('keeps modern shadow-editor controls consistent and readable', () => {
    const css = read(workbench);
    expect(token(css,'shell')).toBe('#0b0b0d');
    expect(token(css,'accent')).toBe('#d6b074');
    expect(contrast(token(css,'fg'),token(css,'panel'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#14110b',token(css,'accent'))).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain('outline: 2px solid var(--accent)');
  });
});
