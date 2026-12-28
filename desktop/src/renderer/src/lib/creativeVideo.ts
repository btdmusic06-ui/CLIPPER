import * as api from './api';
import { exportDesignPage, missingImages, type DesignDocument, type DesignFormat } from './creativeDesign';
export const DESIGN_VIDEO_ASPECT={story:'9:16',portrait:'4:5',square:'1:1',landscape:'16:9'} as const satisfies Record<DesignFormat,string>;
export type CreativeVideoAspect=typeof DESIGN_VIDEO_ASPECT[DesignFormat];
export type CreativeVideoSettings={aspect_ratio:CreativeVideoAspect;motion:CreativeMotion;transition:'cut'|'crossfade';fit:'cover'|'contain';seconds_per_photo:number};
export type CreativeMotion='none'|'zoom_in'|'zoom_out'|'pan_left'|'pan_right'|'slide_reveal'|'floating_card'|'perspective_reveal';
export type MotionPreset={id:CreativeMotion;label:string;kind:'2D'|'2.5D look';description:string};
export const MOTION_PRESETS:readonly MotionPreset[]=[
 {id:'none',label:'Still',kind:'2D',description:'Hold the original composition.'},
 {id:'zoom_in',label:'Push in',kind:'2D',description:'Slow cinematic zoom toward the page.'},
 {id:'zoom_out',label:'Pull out',kind:'2D',description:'Slow cinematic zoom away from the page.'},
 {id:'pan_left',label:'Pan left',kind:'2D',description:'Move the framing from right to left.'},
 {id:'pan_right',label:'Pan right',kind:'2D',description:'Move the framing from left to right.'},
 {id:'slide_reveal',label:'Slide reveal',kind:'2D',description:'Ease the full page into view over a softly blurred backdrop.'},
 {id:'floating_card',label:'Floating card',kind:'2.5D look',description:'A rounded, shadowed page drifts above a separately moving backdrop.'},
 {id:'perspective_reveal',label:'Perspective reveal',kind:'2.5D look',description:'A tilted page smoothly settles flat over a moving backdrop.'},
];
export type CreativeVideoStatus={available:boolean;aspect_ratios?:unknown;motions?:unknown;motion_presets?:unknown;motion_preview?:unknown};
/** Never promise a ratio a legacy or unavailable engine cannot output. */
export function supportedVideoAspects(status:CreativeVideoStatus):CreativeVideoAspect[] {
 if(status.available!==true)return [];
 if(status.aspect_ratios===undefined)return ['9:16','1:1','16:9'];
 if(!Array.isArray(status.aspect_ratios))return [];
 const advertised=new Set(status.aspect_ratios.map(row=>row?.id));
 return Object.values(DESIGN_VIDEO_ASPECT).filter(r=>advertised.has(r));
}
export function supportedMotionPresets(status:CreativeVideoStatus):MotionPreset[]{
 if(status.available!==true)return [];
 const ids=Array.isArray(status.motions)?status.motions:MOTION_PRESETS.slice(0,5).map(p=>p.id);
 const capability=Array.isArray(status.motion_presets)?status.motion_presets:null;
 return MOTION_PRESETS.filter(p=>ids.includes(p.id)&&(!capability||capability.some(x=>x&&typeof x==='object'&&x.id===p.id&&x.available===true)));
}
export type CreativeVideoJob={id:string;status:'queued'|'running'|'complete'|'failed';progress_pct:number;message?:string;error?:string;output_url?:string;poster_url?:string};
const MiB=1024*1024;
export async function makeCreativeVideo(doc:DesignDocument,settings:CreativeVideoSettings):Promise<CreativeVideoJob>{
 if(missingImages(doc))throw new Error('Replace or remove all photo placeholders before animating.');
 const form=new FormData();let bytes=0;
 for(let i=0;i<doc.pages.length;i++){
  const page=doc.pages[i]!;
  let blob=await exportDesignPage(doc,page,'image/png');
  if(blob.size>8*MiB||bytes+blob.size>27*MiB)blob=await exportDesignPage(doc,page,'image/jpeg');
  if(blob.size>8*MiB||bytes+blob.size>30*MiB)throw new Error('These pages exceed the video input size limit. Use fewer pages.');
  bytes+=blob.size;
  form.append('files',blob,'page-'+String(i+1).padStart(2,'0')+(blob.type==='image/jpeg'?'.jpg':'.png'));
 }
 Object.entries(settings).forEach(([key,value])=>form.set(key,String(value)));
 return api.request('/api/creative/video/projects',{method:'POST',body:form});
}
export async function listCreativeVideos():Promise<CreativeVideoJob[]>{const result=await api.request<{projects:CreativeVideoJob[]}>('/api/creative/video/projects');return result?.projects||[];}
export function readCreativeVideo(id:string):Promise<CreativeVideoJob>{return api.request('/api/creative/video/projects/'+encodeURIComponent(id));}
export function openCreativeVideo(id:string):Promise<{project_id:string;clip_index:number;reused?:boolean}>{return api.request('/api/creative/video/projects/'+encodeURIComponent(id)+'/open-in-editor',{method:'POST'});}
export function creativeVideoMedia(id:string,download=false):string{return '/api/creative/video/projects/'+encodeURIComponent(id)+'/media?variant=output'+(download?'&download=1':'');}
