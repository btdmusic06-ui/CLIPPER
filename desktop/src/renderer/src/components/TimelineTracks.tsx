import {useRef,useState,type PointerEvent as ReactPointerEvent,type KeyboardEvent as ReactKeyboardEvent} from 'react';
import {AudioLines,Film,Type} from 'lucide-react';
import {sourceTimeAtX,trimAudioEdge,trimVideoEdge,type TrackKind,type TrimEdge} from '../lib/timelineEditing';
import type {Segment,CaptionSegmentItem} from '../lib/types';
import './timeline-tracks.css';

type Drag={pointer:number;track:TrackKind;index:number;edge:TrimEdge;original:Segment[];latest:Segment[];startX:number;changed:boolean};
type Props={lower:number;upper:number;current:number;sourceReady:boolean;videoParts:Segment[];audioParts:Segment[];frames:string[];peaks:number[];selectedTrack:TrackKind;selectedVideo:number;selectedAudio:number;audioEditable:boolean;videoEditable?:boolean;audioMuted:boolean;disabled:boolean;zoom:number;captionStyle:string;captionMode:'generated'|'preserved'|'none';captionItems:CaptionSegmentItem[];onCaptionSelect:()=>void;broll?:{start:number;end:number}|null;onSelect:(track:TrackKind,index:number,time:number)=>void;onSeek:(time:number)=>void;onDragStart:(track:TrackKind,index:number,time:number)=>void;onPreviewSeek:(time:number)=>void;onTrim:(track:TrackKind,index:number,edge:TrimEdge,time:number)=>void};
function format(t:number){const s=Math.max(0,t);return s<60?`${s.toFixed(s%1===0?0:1)}s`:`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;}
export function TimelineTracks(p:Props){
 const lane=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null),scrub=useRef<number|null>(null);
 const [draft,setDraft]=useState<{track:TrackKind;parts:Segment[]}|null>(null);
 const span=Math.max(.001,p.upper-p.lower),pct=(time:number)=>Math.max(0,Math.min(100,(time-p.lower)/span*100));
 const at=(x:number)=>{const rect=lane.current?.getBoundingClientRect();return rect?sourceTimeAtX(x,rect.left,rect.width,p.lower,p.upper):p.lower;};
 const bounds=(track:TrackKind,parts:Segment[],index:number,edge:TrimEdge,time:number)=>track==='video'?trimVideoEdge(parts,index,edge,time,p.lower,p.upper)?.segments??null:trimAudioEdge(parts,index,edge,time,p.lower,p.upper);
 function pressGrip(e:ReactPointerEvent<HTMLButtonElement>,track:TrackKind,index:number,edge:TrimEdge){
  if(e.button!==0||p.disabled||(track==='audio'&&!p.audioEditable)||(track==='video'&&p.videoEditable===false))return;
  e.preventDefault();e.stopPropagation();const original=track==='video'?p.videoParts:p.audioParts,part=original[index];if(!part)return;
  drag.current={pointer:e.pointerId,track,index,edge,original,latest:original,startX:e.clientX,changed:false};
  e.currentTarget.setPointerCapture(e.pointerId);p.onDragStart(track,index,part[edge]);
 }
 function moveGrip(e:ReactPointerEvent<HTMLButtonElement>){
  const d=drag.current;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();
  // Use pointer delta so pressing within a wide touch target doesn't jump the edge.
  const rect=lane.current?.getBoundingClientRect();if(!rect)return;const initial=d.original[d.index]![d.edge];
  const requested=initial+(e.clientX-d.startX)/Math.max(1,rect.width)*span;
  const changed=bounds(d.track,d.original,d.index,d.edge,requested),parts=changed??d.original;
  d.latest=parts;d.changed=!!changed;setDraft({track:d.track,parts});p.onPreviewSeek(parts[d.index]![d.edge]);
 }
 function endGrip(e:ReactPointerEvent<HTMLButtonElement>,cancel=false){
  const d=drag.current;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();drag.current=null;setDraft(null);
  if(!cancel&&d.changed)p.onTrim(d.track,d.index,d.edge,d.latest[d.index]![d.edge]);
 }
 function keyGrip(e:ReactKeyboardEvent<HTMLButtonElement>,track:TrackKind,index:number,edge:TrimEdge,part:Segment){
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();e.stopPropagation();
  const requested=e.key==='Home'?p.lower:e.key==='End'?p.upper:part[edge]+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?.5:.1);
  const parts=track==='video'?p.videoParts:p.audioParts,next=bounds(track,parts,index,edge,requested);if(next)p.onTrim(track,index,edge,next[index]![edge]);
 }
 function rulerDown(e:ReactPointerEvent<HTMLDivElement>){if(p.disabled||e.button!==0)return;e.preventDefault();scrub.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);p.onSeek(at(e.clientX));}
 function rulerMove(e:ReactPointerEvent<HTMLDivElement>){if(scrub.current===e.pointerId){e.preventDefault();p.onSeek(at(e.clientX));}}
 function rulerUp(e:ReactPointerEvent<HTMLDivElement>){if(scrub.current===e.pointerId)scrub.current=null;}
 const renderParts=(track:TrackKind,parts:Segment[])=>parts.map((part,index)=>{
  const selected=p.selectedTrack===track&&(track==='video'?p.selectedVideo:p.selectedAudio)===index,enabled=!p.disabled&&(track==='video'?p.videoEditable!==false:p.audioEditable),left=pct(part.start),width=pct(part.end)-left;
  return <div key={`${track}-${index}`} data-testid={`${track}-part-${index}`} data-start={part.start} data-end={part.end} className={`tl-part tl-${track}-part ${selected?'is-selected':''}`} style={{left:`${left}%`,width:`${width}%`}}>
   <button type="button" className="tl-part-body" aria-label={`${track==='video'?'Video segment':'Audio region'} ${index+1}`} aria-pressed={selected} disabled={p.disabled} onClick={e=>{const time=e.detail===0?part.start:Math.max(part.start,Math.min(part.end-.001,at(e.clientX)));p.onSelect(track,index,time);}}><span>{track==='video'?'V':'A'}{index+1}</span><small>{(part.end-part.start).toFixed(2)}s</small></button>
   {enabled&&(['start','end'] as const).map(edge=><button type="button" role="slider" aria-label={`${track==='video'?'Video':'Audio'} ${index+1} trim ${edge}`} aria-valuenow={Number((part[edge]-p.lower).toFixed(3))} aria-valuemin={0} aria-valuemax={span} key={edge} className={`tl-grip tl-grip-${edge}`} title={`Drag to trim ${edge==='start'?'in':'out'} point`} onPointerDown={e=>pressGrip(e,track,index,edge)} onPointerMove={moveGrip} onPointerUp={e=>endGrip(e)} onPointerCancel={e=>endGrip(e,true)} onLostPointerCapture={e=>endGrip(e,true)} onKeyDown={e=>keyGrip(e,track,index,edge,part)}><span/><span/></button>)}
  </div>;
 });
 const video=draft?.track==='video'?draft.parts:p.videoParts,audio=draft?.track==='audio'?draft.parts:p.audioParts;
 const peakMax=Math.max(.001,...p.peaks); // relative waveform display, no invented peaks
 return <div className="tl-scroll" data-testid="source-timeline"><div className="tl-grid" style={{width:`${p.zoom*100}%`}}><div className="tl-track-headers"><div className="tl-track-legend">SOURCE</div><div className="tl-track-label tl-captions-label"><Type size={13}/><span>Captions</span></div><div className="tl-track-label tl-video-label"><Film size={14}/><span>Video</span></div><div className="tl-track-label tl-audio-label"><AudioLines size={14}/><span>Voice</span></div></div><div className="tl-lanes" ref={lane}>
  <div className="tl-ruler" aria-label="Source time ruler" data-testid="timeline-ruler" onPointerDown={rulerDown} onPointerMove={rulerMove} onPointerUp={rulerUp} onPointerCancel={rulerUp}>{Array.from({length:9},(_,i)=><span key={i}>{format(span*i/8)}</span>)}</div>
  <div className="tl-captions" onClick={e=>p.onSeek(at(e.clientX))} data-testid="caption-lane">
    {p.captionMode==='generated'&&p.captionItems.length>0?p.captionItems.map((cue,i)=>{
      const left=pct(cue.start),width=pct(cue.end)-left;
      if(width<=0)return null;
      return <button key={i} type="button" className="tl-caption-cue" style={{left:`${left}%`,width:`${width}%`}} title={cue.text} aria-label={'Edit caption '+(i+1)+': '+cue.text} disabled={p.disabled} onClick={e=>{e.stopPropagation();p.onSeek(cue.start);p.onCaptionSelect();}}>{cue.text}</button>;
    }):<button type="button" className="tl-caption-empty" disabled={p.disabled} onClick={e=>{e.stopPropagation();p.onCaptionSelect();}}>{p.captionMode==='preserved'?'No added captions · source preserved':p.captionMode==='none'?'No added captions · edit text':'Caption text · '+p.captionStyle}</button>}
    {p.broll&&<div className="tl-broll" style={{left:`${pct(p.lower+p.broll.start)}%`,width:`${Math.max(0,pct(p.lower+p.broll.end)-pct(p.lower+p.broll.start))}%`}}>B-Roll</div>}
  </div>
  <div className="tl-video-lane" data-true-color onClick={e=>{if(e.target===e.currentTarget)p.onSeek(at(e.clientX));}}><div className="tl-filmstrip" aria-hidden="true">{p.frames.map((src,i)=><img src={src} key={i} alt="" style={{opacity:video.some(r=>p.lower+span*(i+.5)/p.frames.length>=r.start&&p.lower+span*(i+.5)/p.frames.length<r.end)?1:.15}}/>)}</div>{!p.frames.length&&<div className="tl-media-unavailable">{p.sourceReady?'Source frames loading / unavailable':'Return to source to see frames'}</div>}{renderParts('video',video)}</div>
  <div className="tl-audio-lane" onClick={e=>{if(e.target===e.currentTarget)p.onSeek(at(e.clientX));}} data-muted={p.audioMuted}><div className="tl-waveform" aria-hidden="true" title="Relative source-audio amplitude">{p.peaks.map((amplitude,i)=><span key={i} style={{height:`${Math.max(0,Math.min(100,amplitude/peakMax*100))}%`,opacity:audio.some(r=>p.lower+span*(i+.5)/p.peaks.length>=r.start&&p.lower+span*(i+.5)/p.peaks.length<r.end)?1:0}}/>)}</div>{!p.peaks.length&&<div className="tl-media-unavailable">{p.sourceReady?'No source waveform available':'Return to source for waveform'}</div>}{renderParts('audio',audio)}{audio.length===0&&<div className="tl-muted-label">Original voice removed · Reset to restore</div>}</div>
  {p.sourceReady&&<div className="tl-playhead" style={{left:`${pct(p.current)}%`}}><span/></div>}
 </div></div></div>;
}
