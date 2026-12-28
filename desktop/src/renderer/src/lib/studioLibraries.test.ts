// @ts-nocheck -- workspace preset catalogs are authored as JS modules.
import { describe, expect, it } from 'vitest';
import {
  TEXT_STYLE_PRESETS,
  TEXT_STYLE_BY_ID,
  textStyleCats,
} from '../workspace/presets/textStyles.js';
import { STICKER_PRESETS, STICKER_BY_ID, stickerCats } from '../workspace/presets/stickers.js';
import { EFFECT_PRESETS, EFFECT_BY_ID, effectCats } from '../workspace/presets/effects.js';
import { TRANSITION_PRESETS, TRANSITION_BY_ID, transitionCats } from '../workspace/presets/transitions.js';
import {
  CAPTION_STYLE_PRESETS,
  CAPTION_STYLE_BY_ID,
  captionStyleCats,
  CAPTION_ANIMATIONS,
} from '../workspace/presets/captionStyles.js';
import { FILTER_PRESETS, FILTER_BY_ID, filterCats, filterCss } from '../workspace/presets/filters.js';
import { TEMPLATE_PRESETS, templateCats } from '../workspace/presets/templates.js';
import { EFFECT_EXTRAS } from './studio-presets/effects.extra.js';
import { TRANSITION_EXTRAS } from './studio-presets/transitions.extra.js';
import { EFFECT_WAVE2 } from './studio-presets/effects.wave2.js';
import { TRANSITION_WAVE2 } from './studio-presets/transitions.wave2.js';
import { ANIMATION_PRESETS } from '../workspace/presets/animations.js';
import { OVERLAY_PRESETS } from '../workspace/presets/overlays.js';
import { MASK_PRESETS } from '../workspace/presets/masks.js';
import { TEXT_TEMPLATE_PRESETS } from '../workspace/presets/textTemplates.js';
import { AUDIO_SFX_PRESETS } from '../workspace/presets/audioSfx.js';
import { COLOR_GRADE_PRESETS } from '../workspace/presets/colorGrades.js';
import { SOUND_ENGINES } from '../effects/sounds';
import { drawMaskPath } from '../workspace/presets/maskEngines.js';
import { applyComboAnimation, applyInOutAnimation } from '../workspace/presets/animationEngines.js';

const LEGACY_TEXT = ['Cinematic', 'Classic', 'Editorial', 'Bold', 'Highlight', 'Subtitle', 'Outline', 'Karaoke'];
const STICKER_KINDS = new Set([
  'pill', 'tag', 'stamp', 'seal', 'stars5', 'ribbon', 'hundred', 'smiley', 'arrow', 'curveArrow',
  'chevrons', 'calloutCircle', 'underline', 'target', 'star', 'heart', 'heartOutline', 'frame',
  'polaroid', 'ring', 'poly', 'diamond', 'crown', 'sparkle', 'sparkleCluster', 'flame', 'bolt',
  'shockwave', 'sun', 'moon', 'cloud', 'rainCloud', 'party', 'rec', 'battery', 'viewfinder',
  'hudTag', 'afBox', 'signal', 'lens', 'slate', 'bubble', 'thought', 'comicBurst', 'quote', 'bang',
  'eqBars', 'mic', 'headphones', 'vinyl', 'note', 'playCircle', 'waveLine', 'gamepad', 'trophy',
  'code', 'rocket', 'chip', 'cursor', 'pin', 'plane', 'coffee', 'dumbbell', 'clock', 'calendar',
  'bag', 'plate',
]);
const STOCK = new Set([
  'tower', 'alley', 'train', 'crossing', 'coast', 'pulse', 'feat-broll', 'creator-vertical',
  'feat-cooking', 'sol-advertiser', 'sol-real-estate', 'clipper-v2', 'feat-podcast-duo', 'sol-livestream',
]);

function unique(ids: string[]) {
  expect(new Set(ids).size).toBe(ids.length);
}

describe('studio library catalogs', () => {
  it('keeps legacy text ids and expands to about 600 styles', () => {
    unique(TEXT_STYLE_PRESETS.map((s) => s.id));
    expect(TEXT_STYLE_PRESETS.length).toBeGreaterThanOrEqual(600);
    for (const id of LEGACY_TEXT) expect(TEXT_STYLE_BY_ID[id], id).toBeTruthy();
    expect(textStyleCats.Featured.length).toBeGreaterThan(8);
    for (const style of TEXT_STYLE_PRESETS) {
      expect(style.id).toBeTruthy();
      expect(style.cat).toBeTruthy();
      expect(style.font).toBeTruthy();
      expect(style.sample).toBeTruthy();
      expect(textStyleCats[style.cat], style.cat).toContain(style.id);
    }
  });

  it('expands stickers with renderer-backed kinds and categories', () => {
    unique(STICKER_PRESETS.map((s) => s.id));
    expect(STICKER_PRESETS.length).toBeGreaterThanOrEqual(600);
    expect(Object.keys(stickerCats).filter((c) => c !== 'All' && c !== 'Featured').length).toBeGreaterThanOrEqual(20);
    expect(stickerCats.All).toHaveLength(STICKER_PRESETS.length);
    expect(stickerCats.Featured.length).toBeGreaterThan(8);
    for (const sticker of STICKER_PRESETS) {
      expect(STICKER_KINDS.has(sticker.kind), sticker.id + ' ' + sticker.kind).toBe(true);
      expect(stickerCats[sticker.cat]).toContain(sticker.id);
      expect(STICKER_BY_ID[sticker.id]).toBe(sticker);
    }
  });

  it('expands effects with Trending and Retro shelves and engine metadata', () => {
    unique(EFFECT_PRESETS.map((e) => e.id));
    expect(EFFECT_PRESETS.length).toBeGreaterThanOrEqual(300);
    expect(effectCats.Trending.length).toBeGreaterThan(8);
    expect(effectCats.Retro.length).toBeGreaterThan(8);
    expect(EFFECT_BY_ID.VHS).toBeTruthy();
    for (const extra of [...EFFECT_EXTRAS, ...EFFECT_WAVE2]) {
      expect(extra.engine, extra.id).toBeTruthy();
      expect(EFFECT_BY_ID[extra.id]).toBeTruthy();
    }
    for (const effect of EFFECT_PRESETS) {
      expect(effectCats[effect.cat], effect.cat).toContain(effect.id);
    }
  });

  it('expands transitions with unique ids and real engines for extras', () => {
    unique(TRANSITION_PRESETS.map((t) => t.id));
    expect(TRANSITION_PRESETS.length).toBeGreaterThanOrEqual(200);
    expect(TRANSITION_BY_ID.Dissolve).toBeTruthy();
    expect(transitionCats.Trending.length).toBeGreaterThan(8);
    expect(transitionCats.Retro.length).toBeGreaterThan(4);
    for (const extra of [...TRANSITION_EXTRAS, ...TRANSITION_WAVE2]) {
      expect(extra.engine, extra.id).toBeTruthy();
    }
    for (const transition of TRANSITION_PRESETS) {
      expect(transitionCats[transition.cat], transition.cat).toContain(transition.id);
    }
  });

  it('expands caption styles without dropping karaoke defaults', () => {
    unique(CAPTION_STYLE_PRESETS.map((s) => s.id));
    expect(CAPTION_STYLE_PRESETS.length).toBeGreaterThanOrEqual(180);
    expect(CAPTION_ANIMATIONS.length).toBeGreaterThanOrEqual(14);
    expect(CAPTION_STYLE_BY_ID['Karaoke Gold']).toBeTruthy();
    expect(captionStyleCats.Featured.length).toBeGreaterThan(4);
    const anims = new Set(CAPTION_ANIMATIONS.map((a) => a.id));
    for (const style of CAPTION_STYLE_PRESETS) {
      expect(style.sample).toBeTruthy();
      expect(anims.has(style.defaultAnim), style.id).toBe(true);
      expect(captionStyleCats[style.cat]).toContain(style.id);
    }
  });

  it('expands filters and keeps Original plus intensity CSS', () => {
    unique(FILTER_PRESETS.map((f) => f.id));
    expect(FILTER_PRESETS.length).toBeGreaterThanOrEqual(250);
    expect(filterCats['Travel & Nature']?.length).toBeGreaterThan(0);
    expect(filterCats['Night & Neon']?.length).toBeGreaterThan(0);
    expect(filterCats['Duotone & Stylized']?.length).toBeGreaterThan(0);
    expect(FILTER_BY_ID.Original).toBeTruthy();
    expect(filterCats.Featured.length).toBeGreaterThan(4);
    expect(filterCats.Retro.length).toBeGreaterThan(4);
    expect(filterCss('Original', 100)).toBe('none');
    for (const filter of FILTER_PRESETS) {
      if (filter.id === 'Original') continue;
      expect(filter.p).toBeTruthy();
      expect(filterCats[filter.cat], filter.cat).toContain(filter.id);
      expect(filterCss(filter.id, 80)).not.toBe('');
    }
  });

  it('keeps template references inside the live catalogs', () => {
    unique(TEMPLATE_PRESETS.map((t) => t.name));
    expect(TEMPLATE_PRESETS.length).toBeGreaterThanOrEqual(150);
    for (const cat of templateCats) expect(cat).toBeTruthy();
    for (const tpl of TEMPLATE_PRESETS) {
      expect(STOCK.has(tpl.cover), tpl.name).toBe(true);
      for (const item of tpl.items) expect(STOCK.has(item), tpl.name + ' ' + item).toBe(true);
      if (tpl.filter) expect(FILTER_BY_ID[tpl.filter], tpl.filter).toBeTruthy();
      if (tpl.effect && tpl.effect !== 'None') expect(EFFECT_BY_ID[tpl.effect], tpl.effect).toBeTruthy();
      if (tpl.textStyle) expect(TEXT_STYLE_BY_ID[tpl.textStyle], tpl.textStyle).toBeTruthy();
      if (tpl.captionStyle) expect(CAPTION_STYLE_BY_ID[tpl.captionStyle], tpl.captionStyle).toBeTruthy();
      if (tpl.transition) expect(TRANSITION_BY_ID[tpl.transition], tpl.transition).toBeTruthy();
      if (tpl.sticker) expect(STICKER_BY_ID[tpl.sticker], tpl.sticker).toBeTruthy();
      expect(tpl.cats.split(' ').length).toBeGreaterThan(0);
    }
  });

  it('adds animation, overlay, mask, text-template, audio, and grade catalogs', () => {
    unique(ANIMATION_PRESETS.map((a) => a.id));
    expect(ANIMATION_PRESETS.length).toBeGreaterThanOrEqual(100);
    expect(ANIMATION_PRESETS.some((a) => a.cat === 'In')).toBe(true);
    expect(ANIMATION_PRESETS.some((a) => a.cat === 'Out')).toBe(true);
    expect(ANIMATION_PRESETS.some((a) => a.cat === 'Combo')).toBe(true);
    const state = { x: 0, y: 0, scale: 100, rotate: 0, opacity: 1, blur: 0 };
    applyInOutAnimation('Fade', 0.2, state);
    applyComboAnimation('Push in', 0.5, state);
    expect(state.opacity).toBeLessThan(1);

    unique(OVERLAY_PRESETS.map((o) => o.id));
    expect(OVERLAY_PRESETS.length).toBeGreaterThanOrEqual(120);
    for (const overlay of OVERLAY_PRESETS) expect(overlay.engine).toBeTruthy();

    unique(MASK_PRESETS.map((m) => m.id));
    expect(MASK_PRESETS.length).toBeGreaterThanOrEqual(40);
    const canvas = { beginPath() {}, arc() {}, rect() {}, ellipse() {}, moveTo() {}, lineTo() {}, closePath() {}, bezierCurveTo() {} };
    for (const mask of MASK_PRESETS) {
      if (mask.id === 'None') continue;
      expect(drawMaskPath(canvas, 200, 200, mask.id, mask.size)).toBe(true);
    }

    unique(TEXT_TEMPLATE_PRESETS.map((t) => t.id));
    expect(TEXT_TEMPLATE_PRESETS.length).toBeGreaterThanOrEqual(80);
    for (const tpl of TEXT_TEMPLATE_PRESETS) {
      expect(tpl.elements.length).toBeGreaterThan(1);
      for (const el of tpl.elements) expect(TEXT_STYLE_BY_ID[el.style], el.style).toBeTruthy();
    }

    unique(AUDIO_SFX_PRESETS.map((s) => s.id));
    expect(AUDIO_SFX_PRESETS.length).toBeGreaterThanOrEqual(120);
    const engines = new Set(SOUND_ENGINES);
    for (const sfx of AUDIO_SFX_PRESETS) expect(engines.has(sfx.engine), sfx.id).toBe(true);

    unique(COLOR_GRADE_PRESETS.map((g) => g.id));
    expect(COLOR_GRADE_PRESETS.length).toBeGreaterThanOrEqual(60);
    for (const grade of COLOR_GRADE_PRESETS) {
      expect(grade.grade).toBeTruthy();
      if (grade.filter && grade.filter !== 'Original') expect(FILTER_BY_ID[grade.filter], grade.filter).toBeTruthy();
    }
  });
});
