import {describe,it,expect} from 'vitest';
import {CREATIVE_TEMPLATES,missingImages,reorderDesignPage} from './creativeDesign';
import {supportedMotionPresets,MOTION_PRESETS,supportedVideoAspects,DESIGN_VIDEO_ASPECT} from './creativeVideo';
import {illustratedTemplate} from './templateArtwork';

describe('Creative Studio Kinetic capabilities and original artwork',()=>{
 it('reorders the original carousel pages without mutating assets, layers or undo snapshots',()=>{
  const d=illustratedTemplate('carousel'),[a,b,c]=d.pages;
  const next=reorderDesignPage(d,b!.id,-1);
  expect(next.pages).toEqual([b,a,c]);expect(d.pages).toEqual([a,b,c]);
  expect(next.pages[0]).toBe(b);expect(next.assets).toBe(d.assets);
  expect(reorderDesignPage(next,b!.id,1).pages).toEqual(d.pages);
  expect(reorderDesignPage(d,a!.id,-1)).toBe(d);expect(reorderDesignPage(d,c!.id,1)).toBe(d);
  expect(reorderDesignPage(d,'absent',1)).toBe(d);
 });
 it('matches each design ratio and omits unavailable engine choices',()=>{
  expect(DESIGN_VIDEO_ASPECT).toEqual({story:'9:16',portrait:'4:5',square:'1:1',landscape:'16:9'});
  expect(supportedVideoAspects({available:true,aspect_ratios:[{id:'4:5'},null,{id:'arbitrary'}]})).toEqual(['4:5']);
  expect(supportedVideoAspects({available:false})).toEqual([]);
  expect(supportedVideoAspects({available:true})).not.toContain('4:5');
  expect(supportedVideoAspects({available:true,aspect_ratios:'wrong'})).toEqual([]);
 });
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
