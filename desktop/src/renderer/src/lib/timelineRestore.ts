import {DEFAULT_AUDIO,DEFAULT_BRAND,DEFAULT_REFRAME,type AudioOptions,type Brand,type Clip,type Reframe,type Revision,type Segment,type CaptionSegmentItem,type ExportResolution} from './types';
import {readCaptionMode,type CaptionMode} from './captionLayer';
import {readSavedCaptionCues} from './manualCaptions';
import {validAudioRegions} from './timelineEditing';
import {hasEnhancedMedia,readMediaDraft,type EditorAsset,type MediaDraft} from './mediaTimeline';
const rec=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
function known<T extends object>(defaults:T,raw:unknown):T{const input=rec(raw),output={...defaults};if(!input)return output;for(const key of Object.keys(defaults) as (keyof T)[]){const d=defaults[key],v=input[String(key)];if(d===null?(v===null||finite(v)):typeof d==='number'?finite(v):typeof d==='string'?typeof v==='string':typeof d==='boolean'?typeof v==='boolean':Array.isArray(d)?Array.isArray(v):false)Object.assign(output,{[key]:v});}return output;}
export type SavedEditorDraft={segments:Segment[];audio:AudioOptions;brand:Brand;reframe:Reframe;ratio:string;captionMode:CaptionMode;captionCues:CaptionSegmentItem[]|null;wordEdits:string[]|null;resolution:ExportResolution;transition:'cut'|'fade'|'zoom';useIntro:boolean;useOutro:boolean;brollOn:boolean;brollStart:number;brollEnd:number;selectedBroll:string;legacy:boolean;mediaDraft:MediaDraft|null};
export function readSavedEditorDraft(revision:Revision,clip:Clip,assets:EditorAsset[]=[]):SavedEditorDraft|null{
 const spec=revision.spec,full=rec(spec.editor_draft),d=full??spec,legacy=!full;
 const enhanced=hasEnhancedMedia(d);const mediaDraft=enhanced?readMediaDraft(d,assets,clip):null;if(enhanced&&!mediaDraft)return null;
 const source=enhanced?[{start:clip.start,end:clip.end}]:Array.isArray(d.segments)?d.segments:Array.isArray(spec.parts)?spec.parts:[{start:d.start,end:d.end}];
 const segments:Segment[]=[];for(const value of source){const p=rec(value);if(!p||!finite(p.start)||!finite(p.end)||p.start<clip.start||p.end>clip.end||p.end-p.start<.5-1e-8)return null;segments.push({start:p.start,end:p.end});}
 if(!segments.length||segments.length>20||segments.reduce((n,p)=>n+p.end-p.start,0)>120+1e-8)return null;
 const rawAudio=rec(d.audio);const audio=known(DEFAULT_AUDIO,rawAudio);if(rawAudio?.source_regions!==undefined&&rawAudio.source_regions!==null){if(!validAudioRegions(rawAudio.source_regions,clip.start,clip.end))return null;audio.source_regions=rawAudio.source_regions.map(p=>({...p}));audio.source_start=null;audio.source_end=null;}
 const brand=known(DEFAULT_BRAND,d.brand),reframe=known(DEFAULT_REFRAME,d.reframe);
 const ratio=typeof d.ratio==='string'&&['9:16','1:1','4:5','16:9'].includes(d.ratio)?d.ratio:'9:16';
 const words=d.words,wordEdits=Array.isArray(words)&&words.length===clip.words.length&&words.every(w=>typeof w==='string'&&w.length<=500)?words as string[]:null;
 const captionValue=d.caption_cues??spec.caption_cues,captionCues=readSavedCaptionCues(captionValue,clip);
 if(captionValue!=null&&captionCues===null)return null;
 const resolution=typeof d.resolution==='string'&&['720p','1080p','1440p','4k'].includes(d.resolution)?d.resolution as ExportResolution:'1080p';
 const transition=d.transition==='fade'||d.transition==='zoom'?d.transition:'cut';
 const first=Array.isArray(d.broll_ranges)?rec(d.broll_ranges[0]):null,asset=typeof first?.asset_id==='string'?first.asset_id:typeof d.broll_asset==='string'?d.broll_asset:'';
 return {segments,audio,brand,reframe,ratio,captionMode:readCaptionMode(d.caption_mode??spec.caption_mode),captionCues,wordEdits,resolution,transition,useIntro:d.use_intro===true,useOutro:d.use_outro===true,brollOn:!!asset,brollStart:finite(first?.start)?first.start:finite(d.broll_start)?d.broll_start:0,brollEnd:finite(first?.end)?first.end:finite(d.broll_end)?d.broll_end:Math.min(2,clip.end-clip.start),selectedBroll:asset,legacy,mediaDraft};
}
