import * as api from './api';
import { exportDesignPage, missingImages, type DesignDocument } from './creativeDesign';
export type CreativeVideoSettings={aspect_ratio:'9:16'|'1:1'|'16:9';motion:'none'|'zoom_in'|'zoom_out'|'pan_left'|'pan_right';transition:'cut'|'crossfade';fit:'cover'|'contain';seconds_per_photo:number};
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
