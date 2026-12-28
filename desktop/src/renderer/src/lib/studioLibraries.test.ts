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
  it('keeps legacy text ids and expands to about 300 styles', () => {
    unique(TEXT_STYLE_PRESETS.map((s) => s.id));
    expect(TEXT_STYLE_PRESETS.length).toBeGreaterThanOrEqual(300);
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
    expect(STICKER_PRESETS.length).toBeGreaterThanOrEqual(240);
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
    expect(EFFECT_PRESETS.length).toBeGreaterThanOrEqual(100);
    expect(effectCats.Trending.length).toBeGreaterThan(8);
    expect(effectCats.Retro.length).toBeGreaterThan(8);
    expect(EFFECT_BY_ID.VHS).toBeTruthy();
    for (const extra of EFFECT_EXTRAS) {
      expect(extra.engine, extra.id).toBeTruthy();
      expect(EFFECT_BY_ID[extra.id]).toBeTruthy();
    }
    for (const effect of EFFECT_PRESETS) {
      expect(effectCats[effect.cat], effect.cat).toContain(effect.id);
    }
  });

  it('expands transitions with unique ids and real engines for extras', () => {
    unique(TRANSITION_PRESETS.map((t) => t.id));
    expect(TRANSITION_PRESETS.length).toBeGreaterThanOrEqual(80);
    expect(TRANSITION_BY_ID.Dissolve).toBeTruthy();
    expect(transitionCats.Trending.length).toBeGreaterThan(8);
    expect(transitionCats.Retro.length).toBeGreaterThan(4);
    for (const extra of TRANSITION_EXTRAS) {
      expect(extra.engine, extra.id).toBeTruthy();
    }
    for (const transition of TRANSITION_PRESETS) {
      expect(transitionCats[transition.cat], transition.cat).toContain(transition.id);
    }
  });

  it('expands caption styles without dropping karaoke defaults', () => {
    unique(CAPTION_STYLE_PRESETS.map((s) => s.id));
    expect(CAPTION_STYLE_PRESETS.length).toBeGreaterThanOrEqual(80);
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
    expect(FILTER_PRESETS.length).toBeGreaterThanOrEqual(110);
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
    expect(TEMPLATE_PRESETS.length).toBeGreaterThanOrEqual(60);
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
});
