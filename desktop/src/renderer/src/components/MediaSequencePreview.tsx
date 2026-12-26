import { useEffect, useRef, useState } from 'react';
import { Play, Pause, X, SkipBack, AudioLines } from 'lucide-react';
import { audioGainAt, locateOutput, mediaLength, mediaSpeed, mediaTotal, videoPositions, type EditorAsset, type MediaDraft, type SourceBounds } from '../lib/mediaTimeline';
import type { AudioOptions, Segment } from '../lib/types';
import { sourceAudioPreviewGain, sourcePreviewCanRun } from '../lib/timelineEditing';

type Props={draft:MediaDraft;assets:EditorAsset[];clip:SourceBounds;sourceUrl:string;sourceAudio:AudioOptions;sourceRegions:Segment[];startTime:number;onClose:()=>void};
const foreground=()=>sourcePreviewCanRun(document.visibilityState==='visible',Boolean(window.clipper),document.hasFocus());
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
export function MediaSequencePreview({draft,assets,clip,sourceUrl,sourceAudio,sourceRegions,startTime,onClose}:Props){
 const video=useRef<HTMLVideoElement|null>(null),audios=useRef<Array<HTMLAudioElement|null>>([]),intent=useRef(false),active=useRef<{index:number;offset:number;localStart:number;localEnd:number;speed:number;expected:number;target:number;ready:boolean}|null>(null);
 const output=useRef(0),pendingAudio=useRef(new Set<number>());
 const [position,setPosition]=useState(0),[index,setIndex]=useState(0),[playing,setPlaying]=useState(false),[ready,setReady]=useState(false),[message,setMessage]=useState('Loading sequence preview…');
 const total=mediaTotal(draft.segments),positions=videoPositions(draft.segments);
 function pauseAudio(){for(const el of audios.current)if(el){el.pause();el.muted=true}pendingAudio.current.clear()}
 function pause(reason?:string){intent.current=false;const v=video.current;if(v){v.pause();v.muted=true}pauseAudio();setPlaying(false);if(reason)setMessage(reason)}
 function updateAudio(t:number,play=false){
  if(!foreground()||!intent.current||!play||!active.current?.ready||video.current?.seeking){pauseAudio();return}
  draft.audio_tracks.forEach((track,i)=>{
   const el=audios.current[i];if(!el)return;
   const elapsed=t-track.timeline_start,length=mediaLength(track);
   if(elapsed<0||elapsed>=length||track.muted){el.pause();el.muted=true;return}
   el.playbackRate=mediaSpeed(track);el.preservesPitch=true;
   const at=track.start+elapsed*mediaSpeed(track);
   if(el.readyState>=1&&Math.abs(el.currentTime-at)>.10){el.currentTime=clamp(at,track.start,track.end);el.muted=true;return}
   if(el.seeking||el.readyState<2){el.muted=true;return}
   const gain=audioGainAt(track,t);el.volume=gain;el.muted=gain<=0;
   if(el.paused&&!pendingAudio.current.has(i)){pendingAudio.current.add(i);void el.play().catch(()=>{el.muted=true;setMessage('An added audio preview was blocked by the browser. Save & Render includes the selected audio.')}).finally(()=>pendingAudio.current.delete(i))}
  });
 }
 function applyVideoGain(local:number){
  const v=video.current,a=active.current;if(!v||!a)return;
  const seg=draft.segments[a.index]!;
  let gain=seg.audio_muted?0:Math.pow(10,(seg.audio_gain_db??0)/20);
  if(!seg.asset_id)gain*=sourceAudioPreviewGain(sourceRegions,clip.start+local,sourceAudio);
  gain=clamp(gain,0,1);v.volume=gain;v.muted=!foreground()||!intent.current||!a.ready||v.seeking||gain<=0;
 }
 function loadAt(time:number,resume:boolean){
  if(!video.current)return;const located=locateOutput(draft.segments,time);if(!located)return;
  const v=video.current,seg=draft.segments[located.index]!,asset=seg.asset_id?assets.find(a=>a.id===seg.asset_id&&a.kind==='video'):null;
  if(seg.asset_id&&!asset){pause('An imported source is no longer available.');return}
  intent.current=resume&&foreground();v.pause();v.muted=true;pauseAudio();
  const base=asset?0:clip.start,expected=asset?asset.duration:clip.end-clip.start;
  active.current={index:located.index,offset:located.position.start,localStart:seg.start-base,localEnd:seg.end-base,speed:mediaSpeed(seg),expected,target:located.sourceTime-base,ready:false};
  output.current=located.outputTime;setPosition(located.outputTime);setIndex(located.index);setReady(false);setPlaying(intent.current);setMessage('Loading '+(asset?.name??'original source')+'…');
  v.src=asset?.preview_url??sourceUrl;v.load();
 }
 function seekComplete(){
  const v=video.current,a=active.current;if(!v||!a||v.seeking||v.readyState<1)return;
  if(Math.abs(v.currentTime-a.target)>.13){v.currentTime=a.target;return}
  if(!foreground()){pause('Preview paused in the background. Press Play again.');a.ready=true;setReady(true);return}
  a.ready=true;setReady(true);v.playbackRate=a.speed;v.preservesPitch=true;
  setMessage('Rough cut preview · render for final captions, framing and effects.');
  if(intent.current){applyVideoGain(v.currentTime);void v.play().catch(()=>pause('Press Play to resume this segment. Browser playback needs your action.'));}else{v.muted=true;setPlaying(false)}
 }
 function metadata(){
  const v=video.current,a=active.current;if(!v||!a)return;
  if(!Number.isFinite(v.duration)||Math.abs(v.duration-a.expected)>.5||a.localEnd>v.duration+.25){pause('The media preview clock does not match the source. Return to verified source footage or Save & Render.');setReady(false);return}
  v.playbackRate=a.speed;v.currentTime=clamp(a.target,0,Math.min(v.duration,a.localEnd));
  if(!v.seeking)seekComplete();
 }
 function advance(){
  const a=active.current,v=video.current;if(!a||!v||!intent.current)return;
  if(a.index+1>=draft.segments.length){output.current=total;setPosition(total);pause('Reached the end.');return}
  loadAt(positions[a.index+1]!.start,true);
 }
 function tick(){
  const a=active.current,v=video.current;if(!a||!v||!intent.current)return;
  if(!foreground()){pause('Preview paused in the background. Press Play again.');return}
  if(!a.ready||v.seeking||v.paused){pauseAudio();return}
  if(v.currentTime>=a.localEnd-.006){advance();return}
  if(v.currentTime<a.localStart-.01){v.muted=true;v.currentTime=a.localStart;pauseAudio();return}
  const t=clamp(a.offset+(v.currentTime-a.localStart)/a.speed,0,total);
  output.current=t;setPosition(t);applyVideoGain(v.currentTime);updateAudio(t,true);
 }
 function play(){
  const v=video.current,a=active.current;if(!v||!a||!ready||!foreground()){setMessage('Preview must be ready and visible before playback.');return}
  if(output.current>=total-.005){loadAt(0,true);return}
  intent.current=true;setPlaying(true);applyVideoGain(v.currentTime);
  void v.play().then(()=>{tick()}).catch(()=>pause('Browser refused playback. Press Play again.'));
 }
 useEffect(()=>{
  loadAt(clamp(startTime,0,total),false);
  let frame=0;const loop=()=>{tick();frame=requestAnimationFrame(loop)};frame=requestAnimationFrame(loop);
  const visibility=()=>{if(!foreground())pause('Preview paused in the background. Press Play again.')};
  const blur=()=>pause('Preview paused when the window lost focus. Press Play again.');
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();pause();onClose()}};
  document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',blur);window.addEventListener('keydown',escape,true);
  return()=>{cancelAnimationFrame(frame);intent.current=false;video.current?.pause();pauseAudio();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('blur',blur);window.removeEventListener('keydown',escape,true)};
 // Draft is a snapshot inside this modal. Closing returns to the editable timeline.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Output sequence preview" onClick={()=>{pause();onClose()}}>
  <section className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#111722] p-4 text-white shadow-2xl" onClick={e=>e.stopPropagation()}>
   <header className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Output sequence preview</h2><p className="mt-1 text-xs text-zinc-400">Actual source parts and synchronized added audio. Positive gain above unity and final captions, reframing and effects are exact on Save &amp; Render.</p></div><button autoFocus type="button" aria-label="Close output preview" onClick={()=>{pause();onClose()}} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/15"><X size={20}/></button></header>
   <div className="mt-4 grid place-items-center rounded-xl bg-black p-1"><video ref={video} playsInline preload="metadata" className="max-h-[55vh] w-full object-contain" onLoadedMetadata={metadata} onSeeked={seekComplete} onTimeUpdate={tick} onPlaying={()=>{if(!foreground()||!intent.current)pause('Preview paused in the background.');else tick()}} onEnded={advance} onError={()=>pause('Video preview unavailable. Save & Render creates the final result.')}/></div>
   {draft.audio_tracks.map((track,i)=><audio hidden key={i} preload="metadata" ref={el=>{audios.current[i]=el}} src={assets.find(a=>a.id===track.asset_id)?.preview_url} onSeeking={e=>{e.currentTarget.muted=true}} onPlay={e=>{if(!foreground()||!intent.current){e.currentTarget.pause();e.currentTarget.muted=true}}}/>)}
   <div className="mt-4 flex flex-wrap items-center gap-3">
    <button type="button" aria-label="Restart output preview" onClick={()=>{pause();loadAt(0,false)}} className="grid h-11 w-11 place-items-center rounded-lg border border-white/15"><SkipBack size={18}/></button>
    <button type="button" aria-label={playing?'Pause output preview':'Play output preview'} disabled={!ready&&!playing} onClick={()=>playing?pause():play()} className="grid h-11 w-11 place-items-center rounded-lg bg-white text-black disabled:opacity-40">{playing?<Pause size={20}/>:<Play size={20}/>}</button>
    <input type="range" min={0} max={total} step={.01} aria-label="Preview output position" value={position} onChange={e=>{pause();loadAt(Number(e.target.value),false)}} className="min-w-[100px] flex-1 accent-sky-400"/>
    <span className="font-mono text-xs text-zinc-200">{position.toFixed(2)} / {total.toFixed(2)}s</span>
   </div>
   <div className="mt-3 flex items-center justify-between gap-2 text-xs text-zinc-300"><span>Picture {index+1}/{draft.segments.length}</span><span className="flex items-center gap-1"><AudioLines size={14}/>{draft.audio_tracks.length} added audio tracks</span></div>
   <p role="status" className="mt-2 text-xs leading-relaxed text-zinc-400">{message}</p>
  </section>
 </div>;
}
