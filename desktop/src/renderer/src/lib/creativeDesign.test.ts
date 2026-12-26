import {describe,it,expect} from 'vitest';
import {blankDesign,templateDesign,CREATIVE_TEMPLATES,DESIGN_FORMATS,changeFormat,makeLayer,fitRect,rotatedHit,missingImages,clonePage,pruneUnusedAssetData} from './creativeDesign';
import {crc32,zipImages} from './creativeZip';

describe('Creative Studio document and exports',()=>{
 it('ships nine original editable templates with bounded formats and distinct identities',()=>{
  expect(CREATIVE_TEMPLATES).toHaveLength(9);
  const design=CREATIVE_TEMPLATES.map(t=>templateDesign(t.id));
  expect(new Set(design.map(d=>d.id)).size).toBe(9);
  expect(design.map(d=>d.pages.length)).toEqual([1,1,3,1,1,1,1,3,3]);
  for(const d of design){
   expect(d.version).toBe(1);expect(DESIGN_FORMATS[d.format]).toBeDefined();
   expect(d.pages.every(p=>p.layers.length>0&&p.layers.some(l=>l.kind==='text'))).toBe(true);
   expect(d.assets).toEqual([]);
  }
 });
 it('resizes all layers with a format change while preserving content',()=>{
  const d=templateDesign('carousel'),next=changeFormat(d,'landscape');
  expect(next.format).toBe('landscape');
  expect(next.pages[0]!.layers[0]!.x/d.pages[0]!.layers[0]!.x).toBeCloseTo(1920/1080);
  expect(next.pages[0]!.layers[0]!.height/d.pages[0]!.layers[0]!.height).toBeCloseTo(1080/1350);
  expect(next.pages[2]!.layers.map(l=>l.text)).toEqual(d.pages[2]!.layers.map(l=>l.text));
 });
 it('fit/cover/crop positions and rotated layer hits are geometrically correct',()=>{
  expect(fitRect(200,100,100,100,'contain')).toEqual({x:0,y:25,width:100,height:50});
  expect(fitRect(200,100,100,100,'cover',1,100,50)).toEqual({x:-100,y:0,width:200,height:100});
  const l=makeLayer('shape',{x:0,y:0,width:100,height:20,rotation:90});
  expect(rotatedHit(l,50,45)).toBe(true);
  expect(rotatedHit(l,85,10)).toBe(false);
 });
 it('tracks actual required photo placeholders and safely clones independent pages',()=>{
  const d=templateDesign('before');expect(missingImages(d)).toBe(true);
  expect(missingImages(templateDesign('quote'))).toBe(false);
  const cloned=clonePage(d.pages[0]!);
  expect(cloned.id).not.toBe(d.pages[0]!.id);
  expect(cloned.layers.map(l=>l.id)).not.toEqual(d.pages[0]!.layers.map(l=>l.id));
  const next=pruneUnusedAssetData({...blankDesign('square'),assets:[{id:'unused',name:'test',data:'data:image/png;base64,abc',width:1,height:1}]});
  expect(next.assets).toEqual([]);
 });
 it('writes valid store-only ZIP headers, CRC, offsets and bounded filenames',async()=>{
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  const zip=await zipImages([{name:'page-01.png',blob:new Blob(['one'])},{name:'page-02.png',blob:new Blob(['two'])}]);
  const b=new Uint8Array(await zip.arrayBuffer()),v=new DataView(b.buffer);
  expect(v.getUint32(0,true)).toBe(0x04034b50);
  expect(v.getUint32(18,true)).toBe(3);
  const end=b.length-22;
  expect(v.getUint32(end,true)).toBe(0x06054b50);
  expect(v.getUint16(end+10,true)).toBe(2);
  expect(v.getUint32(v.getUint32(end+16,true),true)).toBe(0x02014b50);
  await expect(zipImages([{name:'../bad.png',blob:new Blob(['bad'])}])).rejects.toThrow();
 });
});
