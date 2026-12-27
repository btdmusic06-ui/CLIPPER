import { describe, expect, it } from 'vitest';
// @ts-expect-error The shared workspace model is JavaScript and has no type declarations.
import { addTemplate, applyTemplateStyle, audioClip, clip, hasMissingBundledAudio, relinkRetiredAudio, retiredAudioPlaceholders, stock, templates } from './model.js';

const owned = { id: 'my-recording', kind: 'audio', name: 'My recording', duration: 12, src: 'blob:owned-synthetic-audio', custom: true };
const legacy = { ...audioClip({ id: 'music', duration: 24 }, 1), in: 3, span: 5, speed: 1.5, volume: -4 };
const project = { clips: [clip(stock.tower)], layers: [legacy, audioClip(owned)], groups: {}, captions: {}, hidden: {}, locked: {}, ratio: '9:16' };

describe('retired bundled audio', () => {
  it('no longer has playable songs or ambience in the stock library', () => {
    expect(Object.values(stock).filter((asset: any) => asset.kind === 'audio')).toEqual([]);
    expect(stock).not.toHaveProperty('music'); expect(stock).not.toHaveProperty('rain');
  });
  it('opens a previous draft without modifying any layer or adding a playable source', () => {
    const before = JSON.stringify(project), assets = { [owned.id]: owned };
    const placeholders = retiredAudioPlaceholders(project, assets);
    expect(placeholders).toEqual({ music: { id: 'music', kind: 'audio', name: 'Unavailable bundled audio', duration: 8, missing: true } });
    expect(JSON.stringify(project)).toBe(before);
    expect(hasMissingBundledAudio(project, { ...assets, ...placeholders })).toBe(true);
    expect(retiredAudioPlaceholders({ layers: [audioClip(owned)] }, assets)).toEqual({});
    expect(hasMissingBundledAudio({ layers: [audioClip(owned)] }, assets)).toBe(false);
  });
  it('requires an actual sufficient-length user file, preserving layer timing and edits', () => {
    expect(relinkRetiredAudio(legacy, { ...owned, duration: 1 })).toBeNull();
    expect(relinkRetiredAudio(legacy, { ...owned, kind: 'video' })).toBeNull();
    const replacement = relinkRetiredAudio(legacy, owned);
    expect(replacement).toEqual({ asset: owned.id, in: 0, loop: false });
    const updated = { ...legacy, ...replacement };
    expect(updated).toMatchObject({ start: 1, span: 5, speed: 1.5, volume: -4 });
    expect(hasMissingBundledAudio({ layers: [updated] }, { [owned.id]: owned })).toBe(false);
    expect(hasMissingBundledAudio({ layers: [] }, {})).toBe(false);
  });
  it('templates add no bundled soundtrack and keep the user’s existing audio', () => {
    const p = { ...project, layers: [audioClip(owned)] };
    for (const tpl of templates) {
      for (const updated of [addTemplate(p, tpl, 0).project, applyTemplateStyle(p, tpl).project]) {
        expect(updated.layers.filter((layer: any) => layer.kind === 'audio').every((layer: any) => layer.asset === owned.id)).toBe(true);
        expect(updated.layers.some((layer: any) => layer.kind === 'audio' && layer.asset === owned.id)).toBe(true);
      }
    }
  });
});
