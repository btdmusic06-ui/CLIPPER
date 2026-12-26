import { describe,it,expect,vi,afterEach } from 'vitest';
import { addAssetToDraft, validateMediaDraft, initialMediaDraft, mediaTotal, mediaLength, locateOutput, trimMediaVideo, trimMediaAudio, splitMediaVideo, splitMediaAudio, moveMediaVideo, moveMediaAudio, removeMediaVideo, removeMediaAudio, patchVideo, readMediaDraft, hasEnhancedMedia, validEditorAsset, normalizeAssets, audioGainAt } from './mediaTimeline';
import type { EditorAsset } from './mediaTimeline';
import { readSavedEditorDraft } from './timelineRestore';
import * as api from './api';

const pid='a'.repeat(32),vid='b'.repeat(32),aud='c'.repeat(32);
const clip={start:4,end:10,words:[{start:4.2,end:4.8,text:'Synthetic'}]};
const video:EditorAsset={id:vid,kind:'video',name:'Own video.mp4',duration:4,width:320,height:180,has_audio:true,bytes:1000,preview_url:'/projects/'+pid+'/editor-assets/'+vid+'/media'};
const audio:EditorAsset={id:aud,kind:'audio',name:'Own tone.wav',duration:4,width:null,height:null,has_audio:true,bytes:1000,preview_url:'/projects/'+pid+'/editor-assets/'+aud+'/media'};
const assets=[video,audio];
afterEach(()=>vi.unstubAllGlobals());
describe('mixed media source and output clocks',()=>{
 it('uses original absolute bounds and imported local bounds; retiming changes output not source',()=>{
   let d=initialMediaDraft([{start:4,end:6},{start:8,end:9}]);
   d=patchVideo(d,0,{speed:.5})!;
   d=addAssetToDraft(d,video,0)!;
   d=patchVideo(d,2,{start:1,end:3,speed:2})!;
   expect(mediaTotal(d.segments)).toBe(6);
   expect(locateOutput(d.segments,5.5)).toMatchObject({index:2,sourceTime:2});
   expect(validateMediaDraft(d,assets,clip)).toBeNull();
   expect(validateMediaDraft(patchVideo(d,2,{end:6})!,assets,clip)).toMatch(/invalid source/);
   expect(validateMediaDraft(patchVideo(d,0,{asset_id:aud})!,assets,clip)).toMatch(/invalid source/);
 });
 it('supports real trim, split, reorder, delete while enforcing duration and audio fit',()=>{
   let d=addAssetToDraft(initialMediaDraft([{start:4,end:7}]),video,0)!;
   d=trimMediaVideo(d,1,'end',2,assets,clip)!;
   expect(d.segments[1]?.end).toBe(2);
   d=splitMediaVideo(d,0,1.2)!;expect(d.segments).toHaveLength(3);expect(d.segments[1]?.start).toBe(5.2);
   d=moveMediaVideo(d,2,-1)!;expect(d.segments[1]?.asset_id).toBe(vid);
   d=addAssetToDraft(d,audio,3)!;expect(d.audio_tracks[0]).toMatchObject({timeline_start:3,start:0,end:2});
   expect(validateMediaDraft(d,assets,clip)).toBeNull();
   expect(validateMediaDraft(removeMediaVideo(d,1)!,assets,clip)).toMatch(/fit the output/);
   d=trimMediaAudio(d,0,'start',.5,assets,clip)!;expect(d.audio_tracks[0]?.timeline_start).toBeCloseTo(3.5);
   d=moveMediaAudio(d,0,1)!;expect(d.audio_tracks[0]?.timeline_start).toBe(1);
   d=splitMediaAudio(d,0,1.7)!;expect(d.audio_tracks).toHaveLength(2);expect(d.audio_tracks[1]?.timeline_start).toBeCloseTo(1.7);
   d=removeMediaAudio(d,0)!;expect(validateMediaDraft(d,assets,clip)).toBeNull();
   expect(mediaLength(d.audio_tracks[0]!)).toBeCloseTo(.8);
 });
 it('rejects invalid speed, gains, metadata and cross-project media paths',()=>{
   const base=initialMediaDraft([{start:4,end:6}]);
   expect(validateMediaDraft(patchVideo(base,0,{speed:3})!,assets,clip)).not.toBeNull();
   expect(validateMediaDraft(patchVideo(base,0,{audio_gain_db:20})!,assets,clip)).not.toBeNull();
   expect(validEditorAsset({...video,preview_url:'https://example.test/clip.mp4'},pid)).toBe(false);
   expect(validEditorAsset(video,'d'.repeat(32))).toBe(false);
   expect(()=>normalizeAssets({assets:[video,video]},pid)).toThrow();
   expect(()=>normalizeAssets({assets:[{...video,duration:Infinity}]},pid)).toThrow();
 });
 it('restores saved enhanced revisions exactly; legacy source remains unaltered',()=>{
   let d=addAssetToDraft(initialMediaDraft([{start:4,end:6}]),video,0)!;
   d=addAssetToDraft(d,audio,1)!;
   d=patchVideo(d,0,{speed:1.5,audio_gain_db:-3})!;
   expect(hasEnhancedMedia(d)).toBe(true);
   const canonical=readMediaDraft(d,assets,clip)!;
   const revision={revision:'r',download:'/r',spec:{editor_draft:d,index:1}};
   const restored=readSavedEditorDraft(revision,clip,assets)!;
   expect(restored.mediaDraft).toEqual(canonical);
   expect(restored.segments).toEqual([{start:clip.start,end:clip.end}]);
   expect(readSavedEditorDraft(revision,clip,[])).toBeNull();
   expect(hasEnhancedMedia({segments:[{start:4,end:5,speed:1,asset_id:null,audio_gain_db:0,audio_muted:false}],audio_tracks:[]})).toBe(false);
 });
 it('audio preview gain applies output-clock placement and fades without exceeding unity',()=>{
   const t={asset_id:aud,start:0,end:2,timeline_start:3,speed:1,gain_db:-6,fade_in_s:.5,fade_out_s:.5};
   expect(audioGainAt(t,2.9)).toBe(0);
   expect(audioGainAt(t,3.25)).toBeCloseTo(Math.pow(10,-6/20)*.5);
   expect(audioGainAt(t,4)).toBeCloseTo(Math.pow(10,-6/20));
   expect(audioGainAt({ ...t,muted:true },4)).toBe(0);
 });
 it('uses genuine multipart asset upload and timeline route, no external retrieval',async()=>{
   const mock=vi.fn(async(url:string,options?:RequestInit)=>{
     if(url.endsWith('/editor-assets')&&options?.method==='POST')return Response.json(video);
     if(url.endsWith('/editor-assets'))return Response.json({assets});
     return Response.json({revision:'test',download:'/rendered',duration:2});
   });
   vi.stubGlobal('fetch',mock);
   expect(await api.listEditorAssets(pid)).toEqual(assets);
   await api.uploadEditorAsset(pid,'video',new File(['fixture'],'owned.mp4',{type:'video/mp4'}));
   const upload=mock.mock.calls[1]?.[1]?.body as FormData;expect(upload.get('kind')).toBe('video');expect((upload.get('file') as File).name).toBe('owned.mp4');
   const d=addAssetToDraft(initialMediaDraft([{start:4,end:6}]),video,0)!;
   await api.saveEdit(pid,1,d,true);
   expect(mock.mock.calls.at(-1)?.[0]).toBe('/projects/'+pid+'/clips/1/timeline');
   expect(JSON.parse(String(mock.mock.calls.at(-1)?.[1]?.body))).toEqual(d);
 });
});
