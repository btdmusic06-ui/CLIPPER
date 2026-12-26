import {describe,it,expect} from 'vitest';
import {CREATIVE_TEMPLATES,missingImages} from './creativeDesign';
import {supportedMotionPresets,MOTION_PRESETS} from './creativeVideo';
import {illustratedTemplate} from './templateArtwork';

describe('Creative Studio Kinetic capabilities and original artwork',()=>{
 it('only offers motion presets admitted by the actual engine',()=>{
  const motions=['none','zoom_in','slide_reveal','floating_card','perspective_reveal'];
  const motion_presets=MOTION_PRESETS.map(p=>({...p,available:p.id!=='perspective_reveal'}));
  expect(supportedMotionPresets({available:true,motions,motion_presets}).map(p=>p.id)).toEqual(['none','zoom_in','slide_reveal','floating_card']);
  expect(supportedMotionPresets({available:false,motions})).toEqual([]);
 });
 it('legacy capability never claims new layered motion effects',()=>{
  expect(supportedMotionPresets({available:true}).map(p=>p.id)).toEqual(['none','zoom_in','zoom_out','pan_left','pan_right']);
 });
 it('all nine templates open with their actual editable image and text layers',()=>{
  for(const template of CREATIVE_TEMPLATES){const d=illustratedTemplate(template.id);expect(missingImages(d)).toBe(false);expect(d.pages.every(p=>p.layers.some(l=>l.kind==='text'))).toBe(true);for(const a of d.assets){expect(a.data.startsWith('data:image/jpeg;base64,')).toBe(true);expect(a.width).toBeGreaterThan(500);expect(a.height).toBeGreaterThan(500);}}
  expect(illustratedTemplate('velvet').pages).toHaveLength(3);
 });
});
