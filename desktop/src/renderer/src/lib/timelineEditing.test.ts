import {describe,it,expect} from 'vitest';
import {DEFAULT_AUDIO,type Clip,type Revision} from './types';
import {trimVideoEdge,trimAudioEdge,splitAudioRegion,deleteAudioRegion,sourceAudioRegions,sourceAudioPreviewGain,withAudioRegions,validAudioRegions,sourceTimeAtX,playbackPart,nextPlaybackPart} from './timelineEditing';
import {readSavedEditorDraft} from './timelineRestore';
const base=[{start:10,end:15},{start:17,end:20}];
describe('direct source-clock editing',()=>{
 it('maps physical drag to absolute source time and clamps precise clip bounds',()=>{expect(sourceTimeAtX(200,100,200,10,20)).toBe(15);expect(sourceTimeAtX(999,100,200,10.00001,20.0001)).toBe(20.0001);expect(sourceTimeAtX(-1,100,200,10.00001,20.0001)).toBe(10.00001)});
 it('trims and extends video without overlapping adjacent source material, preserving output order',()=>{
  expect(trimVideoEdge(base,0,'start',12,10,20)?.segments).toEqual([{start:12,end:15},{start:17,end:20}]);
  expect(trimVideoEdge(base,0,'end',19,10,20)?.segments[0]?.end).toBe(17);
  expect(trimVideoEdge([...base].reverse(),0,'start',15,10,20)?.segments.map(p=>p.start)).toEqual([15,10]);
  const clamped=trimVideoEdge(base,0,'start',99,10,20)?.segments[0];expect(clamped!.end-clamped!.start).toBeGreaterThanOrEqual(.5);
 });
 it('splits, trims, and removes voice only, including the last region, without shifting video time',()=>{
  const r=trimAudioEdge([{start:10,end:20}],0,'end',17,10,20)!;expect(r).toEqual([{start:10,end:17}]);
  const split=splitAudioRegion(r,13,0)!;expect(split.regions).toEqual([{start:10,end:13},{start:13,end:17}]);
  const left=deleteAudioRegion(split.regions,0)!;expect(left.regions).toEqual([{start:13,end:17}]);expect(deleteAudioRegion(left.regions,0)?.regions).toEqual([]);
  expect(validAudioRegions([{start:12,end:16},{start:15,end:18}],10,20)).toBe(false);
 });
 it('null keeps legacy source audio window, [] silences it, and gain/fades clamp safely',()=>{
  const legacy={...DEFAULT_AUDIO,source_start:11,source_end:14};expect(sourceAudioRegions(legacy,10,20)).toEqual([{start:11,end:14}]);
  const next=withAudioRegions({...legacy,source_fade_in_s:2,source_fade_out_s:3},[{start:12,end:13}],10,20);expect(next.source_start).toBeNull();expect(next.source_end).toBeNull();expect(next.source_fade_in_s).toBe(1);expect(next.source_fade_out_s).toBe(0);
  expect(sourceAudioPreviewGain(next.source_regions!,11,next)).toBe(0);expect(sourceAudioPreviewGain(next.source_regions!,12.5,next)).toBeCloseTo(.5);
  expect(sourceAudioRegions(withAudioRegions(legacy,[],10,20),10,20)).toEqual([]);
 });
 it('ordered playback skips removed parts and respects reordered output',()=>{
  const ordered=[{start:17,end:20},{start:10,end:12}];expect(playbackPart(ordered,17.1,0)).toBe(0);expect(nextPlaybackPart(ordered,0,20)).toEqual({index:1,sourceTime:10,stop:false});expect(nextPlaybackPart(ordered,1,12)).toEqual({index:1,sourceTime:12,stop:true});
 });
 it('restores validated owner revision draft source bounds and audio without altering captions',()=>{
  const c:Clip={start:10,end:20,words:[{start:11,end:12,text:'hello'}]};const revision:Revision={revision:'r',download:'/r',spec:{editor_draft:{segments:base,audio:{...DEFAULT_AUDIO,source_regions:[{start:11,end:13}]},words:['corrected'],caption_cues:[{start:12,end:13,text:'manual'}],caption_mode:'generate',ratio:'9:16'}}};const d=readSavedEditorDraft(revision,c)!;expect(d.segments).toEqual(base);expect(d.audio.source_regions).toEqual([{start:11,end:13}]);expect(d.wordEdits).toEqual(['corrected']);expect(d.captionCues).toEqual([{start:12,end:13,text:'manual'}]);
  expect(readSavedEditorDraft({...revision,spec:{editor_draft:{segments:[{start:9,end:10}]}}},c)).toBeNull();
 });
});
