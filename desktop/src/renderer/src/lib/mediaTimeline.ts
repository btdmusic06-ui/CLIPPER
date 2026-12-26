import type { Segment } from './types';

export type EditorAssetKind = 'video'|'audio';
export type EditorAsset = { id:string; kind:EditorAssetKind; name:string; duration:number; width:number|null; height:number|null; has_audio:boolean; bytes:number; preview_url:string };
export type MediaSegment = Segment & { asset_id?:string|null; speed?:number; audio_gain_db?:number; audio_muted?:boolean };
export type MediaAudioTrack = Segment & { asset_id:string; timeline_start:number; speed?:number; gain_db?:number; muted?:boolean; fade_in_s?:number; fade_out_s?:number };
export type MediaDraft = { segments:MediaSegment[]; audio_tracks:MediaAudioTrack[] };
export type SourceBounds = { start:number; end:number };
export const MEDIA_VIDEO_LIMIT=20;
export const MEDIA_AUDIO_LIMIT=8;
export const MEDIA_DURATION_LIMIT=120;
export const MEDIA_SPEEDS=[.5,.75,1,1.25,1.5,2] as const;
const EPS=1e-6;
const record=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const num=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
export const mediaRound=(n:number)=>Math.round(n*1000)/1000;
const inRange=(v:unknown,lo:number,hi:number)=>num(v)&&v>=lo&&v<=hi;
export const mediaSpeed=(p:{speed?:number})=>p.speed??1;
export const mediaLength=(p:Segment&{speed?:number})=>(p.end-p.start)/mediaSpeed(p);
export const mediaTotal=(parts:MediaSegment[])=>parts.reduce((sum,p)=>sum+mediaLength(p),0);
export const videoPositions=(parts:MediaSegment[])=>{let offset=0;return parts.map(p=>{const start=offset;offset+=mediaLength(p);return {start,end:offset};});};
export function validEditorAsset(raw:unknown,projectId:string):raw is EditorAsset {
 const a=record(raw);return !!a&&typeof a.id==='string'&&/^[a-f0-9]{32}$/.test(a.id)&&['video','audio'].includes(String(a.kind))&&typeof a.name==='string'&&a.name.length>0&&a.name.length<=500&&inRange(a.duration,.1,600.5)&&num(a.bytes)&&a.bytes>=1&&typeof a.has_audio==='boolean'&&a.preview_url===`/projects/${projectId}/editor-assets/${a.id}/media`&&(a.width===null||inRange(a.width,1,8192))&&(a.height===null||inRange(a.height,1,8192));
}
export function normalizeAssets(raw:unknown,projectId:string):EditorAsset[] {
 const a=record(raw)?.assets; if(!Array.isArray(a)||a.length>20||a.some(item=>!validEditorAsset(item,projectId)))throw new Error('Editor media list could not be verified.');
 const ids=new Set(a.map(item=>item.id));if(ids.size!==a.length)throw new Error('Duplicate editor media identifiers.');
 return a as EditorAsset[];
}
export function assetBounds(assetId:string|null|undefined,assets:EditorAsset[],clip:SourceBounds,kind:EditorAssetKind){
 if(!assetId)return kind==='video'?clip:null;
 const found=assets.find(a=>a.id===assetId&&a.kind===kind);return found?{start:0,end:found.duration}:null;
}
export function validateMediaDraft(draft:MediaDraft,assets:EditorAsset[],clip:SourceBounds):string|null {
 if(!Array.isArray(draft.segments)||draft.segments.length<1||draft.segments.length>MEDIA_VIDEO_LIMIT)return 'Keep between 1 and 20 video segments.';
 for(const p of draft.segments){
  const bounds=assetBounds(p.asset_id,assets,clip,'video');
  if(!bounds||!num(p.start)||!num(p.end)||p.start<bounds.start-EPS||p.end>bounds.end+EPS||p.end-p.start<.5-EPS||!inRange(mediaSpeed(p),.5,2)||!inRange(p.audio_gain_db??0,-24,12)||typeof(p.audio_muted??false)!=='boolean')return 'A video segment has invalid source bounds, speed, or audio settings.';
 }
 const total=mediaTotal(draft.segments);
 if(!Number.isFinite(total)||total>MEDIA_DURATION_LIMIT+EPS)return 'The edited output must be 120 seconds or less.';
 if(!Array.isArray(draft.audio_tracks)||draft.audio_tracks.length>MEDIA_AUDIO_LIMIT)return 'Use at most 8 added audio tracks.';
 for(const p of draft.audio_tracks){
  const bounds=assetBounds(p.asset_id,assets,clip,'audio'),length=mediaLength(p);
  if(!bounds||!num(p.start)||!num(p.end)||p.start<bounds.start-EPS||p.end>bounds.end+EPS||p.end-p.start<.1-EPS||!inRange(mediaSpeed(p),.5,2)||!inRange(p.gain_db??0,-24,12)||typeof(p.muted??false)!=='boolean'||!inRange(p.fade_in_s??0,0,5)||!inRange(p.fade_out_s??0,0,5)||((p.fade_in_s??0)+(p.fade_out_s??0)>length+EPS))return 'An audio track has invalid source bounds, speed, gain, or fades.';
  if(!num(p.timeline_start)||p.timeline_start<0||p.timeline_start+length>total+EPS)return 'Added audio must fit the output timeline. Trim or move the audio before shortening the video.';
 }
 return null;
}
export function initialMediaDraft(segments:Segment[]):MediaDraft{return {segments:segments.map(p=>({start:p.start,end:p.end,asset_id:null,speed:1,audio_gain_db:0,audio_muted:false})),audio_tracks:[]};}
export function addAssetToDraft(draft:MediaDraft,asset:EditorAsset,playhead:number):MediaDraft|null {
 if(asset.kind==='video'){
  const remaining=MEDIA_DURATION_LIMIT-mediaTotal(draft.segments);
  if(draft.segments.length>=MEDIA_VIDEO_LIMIT||remaining<.5||asset.duration<.5)return null;
  return {...draft,segments:[...draft.segments,{asset_id:asset.id,start:0,end:Math.min(asset.duration,Math.floor(remaining*1000)/1000),speed:1,audio_gain_db:0,audio_muted:false}]};
 }
 const total=mediaTotal(draft.segments),offset=clamp(mediaRound(playhead),0,total),length=Math.min(asset.duration,Math.floor((total-offset)*1000)/1000);
 if(draft.audio_tracks.length>=MEDIA_AUDIO_LIMIT||length<.1)return null;
 return {...draft,audio_tracks:[...draft.audio_tracks,{asset_id:asset.id,start:0,end:length,timeline_start:offset,speed:1,gain_db:0,muted:false,fade_in_s:0,fade_out_s:0}]};
}
export function patchVideo(draft:MediaDraft,index:number,patch:Partial<MediaSegment>):MediaDraft|null {
 if(!draft.segments[index])return null;return {...draft,segments:draft.segments.map((p,i)=>i===index?{...p,...patch}:p)};
}
export function patchAudio(draft:MediaDraft,index:number,patch:Partial<MediaAudioTrack>):MediaDraft|null {
 if(!draft.audio_tracks[index])return null;return {...draft,audio_tracks:draft.audio_tracks.map((p,i)=>i===index?{...p,...patch}:p)};
}
function fitFades(track:MediaAudioTrack):MediaAudioTrack {
 const max=Math.max(0,mediaLength(track)),fadeIn=Math.min(track.fade_in_s??0,Math.floor(max*1000)/1000);
 return {...track,fade_in_s:fadeIn,fade_out_s:Math.min(track.fade_out_s??0,Math.max(0,Math.floor((max-fadeIn)*1000+EPS)/1000))};
}
export function trimMediaVideo(draft:MediaDraft,index:number,edge:'start'|'end',requested:number,assets:EditorAsset[],clip:SourceBounds):MediaDraft|null {
 const p=draft.segments[index];if(!p||!num(requested))return null;
 const bounds=assetBounds(p.asset_id,assets,clip,'video');if(!bounds)return null;
 const {start,end}=p;const value=edge==='start'?clamp(mediaRound(requested),bounds.start,end-.5):clamp(mediaRound(requested),start+.5,bounds.end);
 return patchVideo(draft,index,{[edge]:value});
}
export function trimMediaAudio(draft:MediaDraft,index:number,edge:'start'|'end',requested:number,assets:EditorAsset[],clip:SourceBounds):MediaDraft|null {
 const p=draft.audio_tracks[index];if(!p||!num(requested))return null;
 const bounds=assetBounds(p.asset_id,assets,clip,'audio');if(!bounds)return null;
 const speed=mediaSpeed(p),total=mediaTotal(draft.segments);
 if(edge==='start'){
  const lower=Math.max(bounds.start,p.start-p.timeline_start*speed);
  const next=clamp(mediaRound(requested),lower,p.end-.1);
  return patchAudio(draft,index,fitFades({...p,start:next,timeline_start:Math.max(0,p.timeline_start+(next-p.start)/speed)}));
 }
 const upper=Math.min(bounds.end,p.start+(total-p.timeline_start)*speed);
 return patchAudio(draft,index,fitFades({...p,end:clamp(mediaRound(requested),p.start+.1,upper)}));
}
export function splitMediaVideo(draft:MediaDraft,index:number,outputTime:number):MediaDraft|null {
 const p=draft.segments[index],position=videoPositions(draft.segments)[index];if(!p||!position||draft.segments.length>=MEDIA_VIDEO_LIMIT)return null;
 const at=mediaRound(p.start+(outputTime-position.start)*mediaSpeed(p));if(at-p.start<.5-EPS||p.end-at<.5-EPS)return null;
 const parts=draft.segments.slice();parts.splice(index,1,{...p,end:at},{...p,start:at});return {...draft,segments:parts};
}
export function splitMediaAudio(draft:MediaDraft,index:number,outputTime:number):MediaDraft|null {
 const p=draft.audio_tracks[index];if(!p||draft.audio_tracks.length>=MEDIA_AUDIO_LIMIT)return null;
 const at=mediaRound(p.start+(outputTime-p.timeline_start)*mediaSpeed(p));if(at-p.start<.1-EPS||p.end-at<.1-EPS)return null;
 const parts=draft.audio_tracks.slice();parts.splice(index,1,fitFades({...p,end:at,fade_out_s:0}),fitFades({...p,start:at,timeline_start:p.timeline_start+(at-p.start)/mediaSpeed(p),fade_in_s:0}));return {...draft,audio_tracks:parts};
}
export function removeMediaVideo(draft:MediaDraft,index:number):MediaDraft|null {
 if(!draft.segments[index]||draft.segments.length<=1)return null;return {...draft,segments:draft.segments.filter((_,i)=>i!==index)};
}
export function removeMediaAudio(draft:MediaDraft,index:number):MediaDraft|null {
 if(!draft.audio_tracks[index])return null;return {...draft,audio_tracks:draft.audio_tracks.filter((_,i)=>i!==index)};
}
export function moveMediaVideo(draft:MediaDraft,index:number,delta:-1|1):MediaDraft|null {
 const to=index+delta;if(!draft.segments[index]||to<0||to>=draft.segments.length)return null;
 const parts=draft.segments.slice();[parts[index],parts[to]]=[parts[to]!,parts[index]!];return {...draft,segments:parts};
}
export function moveMediaAudio(draft:MediaDraft,index:number,time:number):MediaDraft|null{
 const p=draft.audio_tracks[index];if(!p||!num(time))return null;
 return patchAudio(draft,index,{timeline_start:clamp(mediaRound(time),0,Math.max(0,mediaTotal(draft.segments)-mediaLength(p)))});
}
export function locateOutput(parts:MediaSegment[],time:number){
 const total=mediaTotal(parts),t=clamp(time,0,total),positions=videoPositions(parts);
 let index=positions.findIndex(p=>t<p.end-EPS);if(index<0)index=parts.length-1;
 const segment=parts[index],position=positions[index];if(!segment||!position)return null;
 return {index,outputTime:t,sourceTime:clamp(segment.start+(t-position.start)*mediaSpeed(segment),segment.start,segment.end),position};
}
export function audioGainAt(track:MediaAudioTrack,outputTime:number){
 const elapsed=outputTime-track.timeline_start,length=mediaLength(track);
 if(track.muted||elapsed<0||elapsed>=length)return 0;
 const g=Math.pow(10,(track.gain_db??0)/20);
 return clamp(g*((track.fade_in_s??0)>0?clamp(elapsed/(track.fade_in_s??1),0,1):1)*((track.fade_out_s??0)>0?clamp((length-elapsed)/(track.fade_out_s??1),0,1):1),0,1);
}
export function hasEnhancedMedia(raw:unknown):boolean{
 const p=record(raw);return !!p&&(Array.isArray(p.audio_tracks)&&p.audio_tracks.length>0||Array.isArray(p.segments)&&p.segments.some(s=>{const x=record(s);return !!x&&(!!x.asset_id||(num(x.speed)&&x.speed!==1)||(num(x.audio_gain_db)&&x.audio_gain_db!==0)||x.audio_muted===true)}));
}
export function readMediaDraft(raw:unknown,assets:EditorAsset[],clip:SourceBounds):MediaDraft|null {
 const d=record(raw);if(!d||!Array.isArray(d.segments))return null;
 const parts:MediaSegment[]=[],tracks:MediaAudioTrack[]=[];
 for(const rawPart of d.segments){const p=record(rawPart);if(!p||!num(p.start)||!num(p.end)||(p.asset_id!=null&&typeof p.asset_id!=='string'))return null;
  if((p.speed!==undefined&&!num(p.speed))||(p.audio_gain_db!==undefined&&!num(p.audio_gain_db))||(p.audio_muted!==undefined&&typeof p.audio_muted!=='boolean'))return null;
  parts.push({start:p.start,end:p.end,asset_id:typeof p.asset_id==='string'?p.asset_id:null,speed:num(p.speed)?p.speed:1,audio_gain_db:num(p.audio_gain_db)?p.audio_gain_db:0,audio_muted:p.audio_muted===true});
 }
 if(d.audio_tracks!==undefined&&d.audio_tracks!==null&&!Array.isArray(d.audio_tracks))return null;
 for(const rawTrack of Array.isArray(d.audio_tracks)?d.audio_tracks:[]){const a=record(rawTrack);if(!a||typeof a.asset_id!=='string'||!num(a.start)||!num(a.end)||!num(a.timeline_start))return null;
  if(['speed','gain_db','fade_in_s','fade_out_s'].some(k=>a[k]!==undefined&&!num(a[k]))||(a.muted!==undefined&&typeof a.muted!=='boolean'))return null;
  tracks.push({asset_id:a.asset_id,start:a.start,end:a.end,timeline_start:a.timeline_start,speed:num(a.speed)?a.speed:1,gain_db:num(a.gain_db)?a.gain_db:0,muted:a.muted===true,fade_in_s:num(a.fade_in_s)?a.fade_in_s:0,fade_out_s:num(a.fade_out_s)?a.fade_out_s:0});
 }
 const draft={segments:parts,audio_tracks:tracks};return validateMediaDraft(draft,assets,clip)?null:draft;
}
