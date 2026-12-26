import {setSegmentBounds,type TimelineChange} from './editState';
import type {AudioOptions,Segment} from './types';
export type TrackKind='video'|'audio';
export type TrimEdge='start'|'end';
const near=(v:number)=>Math.round(v*1000)/1000;
const snapped=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,near(v)));
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export const MIN_VIDEO_SEGMENT=.5;
export const MIN_AUDIO_REGION=.1;
export function sourceTimeAtX(x:number,left:number,width:number,lower:number,upper:number){const ratio=clamp((x-left)/Math.max(1,width),0,1);if(ratio<=0)return lower;if(ratio>=1)return upper;return clamp(near(lower+ratio*(upper-lower)),lower,upper);}
export function validAudioRegions(value:unknown,lower:number,upper:number):value is Segment[]{
 return Array.isArray(value)&&value.length<=20&&value.every((p,i)=>p&&typeof p==='object'&&Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.start>=lower&&p.end<=upper&&p.end-p.start>=MIN_AUDIO_REGION-1e-8&&(i===0||p.start>=value[i-1].end-1e-8));
}
export function sourceAudioRegions(audio:AudioOptions,lower:number,upper:number):Segment[]{
 if(upper<=lower)return [];
 if(Array.isArray(audio.source_regions))return validAudioRegions(audio.source_regions,lower,upper)?audio.source_regions:[];
 const start=clamp(audio.source_start??lower,lower,upper),end=clamp(audio.source_end??upper,lower,upper);
 return end>start?[{start,end}]:[];
}
export const hasSourceAudioEdits=(audio:AudioOptions)=>audio.source_regions!=null||audio.source_start!=null||audio.source_end!=null||audio.source_gain_db!==0||audio.source_fade_in_s!==0||audio.source_fade_out_s!==0;
export function withAudioRegions(audio:AudioOptions,regions:Segment[]|null,lower:number,upper:number):AudioOptions{
 const effective=regions??[{start:lower,end:upper}],shortest=effective.length?Math.min(...effective.map(p=>p.end-p.start)):0;
 const fadeIn=Math.min(audio.source_fade_in_s,Math.max(0,Math.floor(shortest*100)/100));
 const fadeOut=Math.min(audio.source_fade_out_s,Math.max(0,Math.floor((shortest-fadeIn)*100+1e-6)/100));
 return {...audio,source_regions:regions,source_start:null,source_end:null,source_fade_in_s:fadeIn,source_fade_out_s:fadeOut};
}
// Extend into unused source time only, never silently overlap a neighbor. Output order is preserved.
export function trimVideoEdge(parts:Segment[],index:number,edge:TrimEdge,time:number,lower:number,upper:number):TimelineChange|null{
 const p=parts[index];if(!p||!Number.isFinite(time))return null;
 const preceding=parts.filter((a,i)=>i!==index&&a.end<=p.start+1e-8),following=parts.filter((a,i)=>i!==index&&a.start>=p.end-1e-8);
 const lo=Math.max(lower,...preceding.map(a=>a.end)),hi=Math.min(upper,...following.map(a=>a.start));
 const remaining=120-parts.reduce((n,a,i)=>n+(i===index?0:a.end-a.start),0);
 const next=edge==='start'?{...p,start:snapped(time,Math.max(lo,p.end-remaining),p.end-MIN_VIDEO_SEGMENT-1e-8)}:{...p,end:snapped(time,p.start+MIN_VIDEO_SEGMENT+1e-8,Math.min(hi,p.start+remaining))};
 if(next.start===p.start&&next.end===p.end)return null;
 return setSegmentBounds(parts,index,next,lower,upper);
}
export function trimAudioEdge(regions:Segment[],index:number,edge:TrimEdge,time:number,lower:number,upper:number):Segment[]|null{
 const p=regions[index];if(!p||!Number.isFinite(time))return null;
 const lo=regions[index-1]?.end??lower,hi=regions[index+1]?.start??upper;
 const nextPart=edge==='start'?{...p,start:snapped(time,lo,p.end-MIN_AUDIO_REGION)}:{...p,end:snapped(time,p.start+MIN_AUDIO_REGION,hi)};
 if(nextPart.start===p.start&&nextPart.end===p.end)return null;
 const next=regions.map((r,i)=>i===index?nextPart:r);return validAudioRegions(next,lower,upper)?next:null;
}
export function splitAudioRegion(regions:Segment[],time:number,preferred:number):{regions:Segment[];selected:number}|null{
 if(regions.length>=20||!Number.isFinite(time))return null;
 const contains=(p:Segment|undefined)=>p&&time>=p.start+MIN_AUDIO_REGION-1e-8&&time<=p.end-MIN_AUDIO_REGION+1e-8;
 const i=contains(regions[preferred])?preferred:regions.findIndex(contains);if(i<0)return null;
 const p=regions[i]!,t=snapped(time,p.start+MIN_AUDIO_REGION,p.end-MIN_AUDIO_REGION),next=regions.slice();next.splice(i,1,{start:p.start,end:t},{start:t,end:p.end});return {regions:next,selected:i+1};
}
export function deleteAudioRegion(regions:Segment[],index:number){if(!regions[index])return null;const next=regions.filter((_,i)=>i!==index);return{regions:next,selected:Math.max(0,Math.min(index,next.length-1))};}
export function inSourceAudio(regions:Segment[],time:number){return regions.some(p=>time>=p.start&&time<p.end);}
export function sourceAudioPreviewGain(regions:Segment[],time:number,audio:AudioOptions){
 if(audio.mute)return 0;const p=regions.find(r=>time>=r.start&&time<r.end);if(!p)return 0;
 const fadeIn=audio.source_fade_in_s>0?clamp((time-p.start)/audio.source_fade_in_s,0,1):1;
 const fadeOut=audio.source_fade_out_s>0?clamp((p.end-time)/audio.source_fade_out_s,0,1):1;
 return clamp(Math.pow(10,audio.source_gain_db/20)*fadeIn*fadeOut,0,1);
}
export function playbackPart(parts:Segment[],time:number,preferred:number){
 const contains=(p:Segment|undefined)=>p&&time>=p.start&&time<p.end-.001;
 if(contains(parts[preferred]))return preferred;const inside=parts.findIndex(contains);if(inside>=0)return inside;
 const following=parts.findIndex(p=>p.start>time);return following>=0?following:0;
}
export function nextPlaybackPart(parts:Segment[],index:number,time:number){
 const current=parts[index];if(!current||time<current.end-.005)return null;
 const next=parts[index+1];return next?{index:index+1,sourceTime:next.start,stop:false}:{index,sourceTime:current.end,stop:true};
}

/** Electron may report a visible document while its native window is
 * occluded/minimized; require native focus for source-clock playback. A regular
 * web page still uses the platform visibility signal and its blur listener. */
export function sourcePreviewCanRun(visible:boolean,native:boolean,focused:boolean){
 return visible&&(!native||focused);
}

export type DraftPreviewTick=
 | {kind:'continue'}
 | {kind:'pause'}
 | {kind:'wait-seek'}
 | {kind:'advance';index:number;sourceTime:number}
 | {kind:'stop';sourceTime:number};

/** Used by both animation-frame and media-event callbacks. Source footage
 * must not keep playing when the page is hidden and animation frames throttle.
 * A pending seek is muted until its completion; paused scrubbing never advances. */
export function planDraftPreviewTick(parts:Segment[],index:number|null,time:number,flags:{
 sourcePreview:boolean;sourceClockReady:boolean;visible:boolean;paused:boolean;seeking:boolean;
}):DraftPreviewTick{
 if(!flags.sourcePreview)return {kind:'continue'};
 if(!flags.visible)return {kind:'pause'};
 if(flags.seeking)return {kind:'wait-seek'};
 if(!flags.sourceClockReady||flags.paused||index===null)return {kind:'continue'};
 const next=nextPlaybackPart(parts,index,time);
 return next?(next.stop?{kind:'stop',sourceTime:next.sourceTime}:{kind:'advance',index:next.index,sourceTime:next.sourceTime}):{kind:'continue'};
}
