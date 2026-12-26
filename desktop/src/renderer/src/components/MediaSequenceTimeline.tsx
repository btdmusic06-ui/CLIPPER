import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AudioLines, ArrowLeft, ArrowRight, Film, Scissors, Trash2, Play, Gauge, Volume2, VolumeX } from 'lucide-react';
import { MEDIA_SPEEDS, assetBounds, mediaLength, mediaSpeed, mediaTotal, videoPositions, moveMediaVideo, moveMediaAudio, trimMediaVideo, trimMediaAudio, splitMediaVideo, splitMediaAudio, removeMediaVideo, removeMediaAudio, patchVideo, patchAudio, validateMediaDraft, type EditorAsset, type MediaDraft, type SourceBounds } from '../lib/mediaTimeline';

type Selected={kind:'video'|'audio';index:number};
type Drag={pointer:number;selected:Selected;mode:'start'|'end'|'move';original:MediaDraft;current:MediaDraft;startX:number;width:number;span:number;changed:boolean};
type Props={draft:MediaDraft;assets:EditorAsset[];clip:SourceBounds;playhead:number;onPlayhead:(time:number)=>void;disabled:boolean;onCommit:(draft:MediaDraft,message:string)=>void;onReset:()=>void;onPreview:()=>void;onMediaBin:()=>void;previewReady:boolean;blocked:string|null;zoom:number};
const sec=(n:number)=>n.toFixed(2)+'s';

export function MediaSequenceTimeline(p:Props){
 const [selected,setSelected]=useState<Selected>({kind:'video',index:0});
 const [confirmReset,setConfirmReset]=useState(false);
 const [working,setWorking]=useState<MediaDraft|null>(null),[error,setError]=useState('');
 const ruler=useRef<HTMLDivElement|null>(null),drag=useRef<Drag|null>(null);
 const draft=working??p.draft,total=Math.max(.001,mediaTotal(draft.segments)),positions=videoPositions(draft.segments);
 const pct=(t:number)=>Math.max(0,Math.min(100,t/total*100));
 const selectedPart=selected.kind==='video'?draft.segments[selected.index]:draft.audio_tracks[selected.index];
 useEffect(()=>{if(selected.kind==='video'&&selected.index>=p.draft.segments.length)setSelected({kind:'video',index:Math.max(0,p.draft.segments.length-1)});if(selected.kind==='audio'&&selected.index>=p.draft.audio_tracks.length)setSelected({kind:'video',index:0});},[p.draft,selected]);
 function apply(next:MediaDraft|null,message:string,select?:Selected){
  if(p.disabled||!next){if(!p.disabled)setError('That edit does not fit the selected track.');return;}
  const err=validateMediaDraft(next,p.assets,p.clip);if(err){setError(err);return;}
  setError('');if(JSON.stringify(next)===JSON.stringify(p.draft))return;
  p.onCommit(next,message);if(select)setSelected(select);
  p.onPlayhead(Math.min(p.playhead,mediaTotal(next.segments)));
 }
 function name(kind:'video'|'audio',index:number){
  const a=kind==='video'?draft.segments[index]:draft.audio_tracks[index];
  return a?.asset_id?p.assets.find(asset=>asset.id===a.asset_id)?.name??'Imported media':'Original clip';
 }
 function choose(kind:'video'|'audio',index:number,seek=true){
  setSelected({kind,index});setError('');
  if(seek)p.onPlayhead(kind==='video'?positions[index]?.start??0:draft.audio_tracks[index]?.timeline_start??0);
 }
 function changeEdge(base:MediaDraft,sel:Selected,edge:'start'|'end',requested:number){
  return sel.kind==='video'?trimMediaVideo(base,sel.index,edge,requested,p.assets,p.clip):trimMediaAudio(base,sel.index,edge,requested,p.assets,p.clip);
 }
 function press(e:ReactPointerEvent<HTMLButtonElement>,sel:Selected,mode:Drag['mode']){
  if(p.disabled||e.button!==0)return;e.preventDefault();e.stopPropagation();
  drag.current={pointer:e.pointerId,selected:sel,mode,original:p.draft,current:p.draft,startX:e.clientX,width:ruler.current?.getBoundingClientRect().width??0,span:mediaTotal(p.draft.segments),changed:false};setSelected(sel);setError('');e.currentTarget.setPointerCapture(e.pointerId);
 }
 function move(e:ReactPointerEvent<HTMLButtonElement>){
  const d=drag.current;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();
  if(d.width<=0)return;
  const delta=(e.clientX-d.startX)/d.width*d.span,part=d.selected.kind==='video'?d.original.segments[d.selected.index]:d.original.audio_tracks[d.selected.index];if(!part)return;
  if(Math.abs(e.clientX-d.startX)<3&&!d.changed)return;
  const next=d.mode==='move'?moveMediaAudio(d.original,d.selected.index,(d.original.audio_tracks[d.selected.index]?.timeline_start??0)+delta):changeEdge(d.original,d.selected,d.mode,part[d.mode]+delta*mediaSpeed(part));
  if(!next)return;
  const err=validateMediaDraft(next,p.assets,p.clip);if(err){setError(err);return;}
  d.current=next;d.changed=JSON.stringify(next)!==JSON.stringify(d.original);setWorking(next);setError('');
 }
 function end(e:ReactPointerEvent<HTMLButtonElement>,cancel=false){
  const d=drag.current;if(!d||d.pointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();drag.current=null;setWorking(null);
  if(!cancel&&d.changed)apply(d.current,d.mode==='move'?'Moved added audio':'Trimmed '+d.selected.kind,d.selected);else if(!cancel&&d.mode==='move')choose('audio',d.selected.index);else setError('');
 }
 function keyGrip(e:ReactKeyboardEvent<HTMLButtonElement>,sel:Selected,edge:'start'|'end'){
  if(!['ArrowLeft','ArrowRight'].includes(e.key)||p.disabled)return;e.preventDefault();e.stopPropagation();
  const a=sel.kind==='video'?p.draft.segments[sel.index]:p.draft.audio_tracks[sel.index];if(a)apply(changeEdge(p.draft,sel,edge,a[edge]+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?.5:.1)),'Trimmed '+sel.kind,sel);
 }
 function split(){const next=selected.kind==='video'?splitMediaVideo(p.draft,selected.index,p.playhead):splitMediaAudio(p.draft,selected.index,p.playhead);apply(next,'Split '+selected.kind,next?{...selected,index:selected.index+1}:undefined)}
 function remove(){const next=selected.kind==='video'?removeMediaVideo(p.draft,selected.index):removeMediaAudio(p.draft,selected.index);apply(next,'Removed '+selected.kind,{kind:'video',index:0})}
 function grip(kind:'video'|'audio',index:number,edge:'start'|'end',part:{start:number;end:number}){
  const sel={kind,index};const bounds=assetBounds((kind==='video'?draft.segments[index]:draft.audio_tracks[index])?.asset_id,p.assets,p.clip,kind);
  return <button type="button" role="slider" key={edge} aria-label={'Output '+kind+' '+(index+1)+' trim '+edge} aria-valuenow={Number((part[edge]-(bounds?.start??0)).toFixed(3))} aria-valuemin={0} aria-valuemax={(bounds?.end??total)-(bounds?.start??0)} disabled={p.disabled} className={'media-trim-grip media-trim-'+edge} onPointerDown={e=>press(e,sel,edge)} onPointerMove={move} onPointerUp={end} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onKeyDown={e=>keyGrip(e,sel,edge)}><span/><span/></button>;
 }
 const activeBounds=selectedPart?assetBounds(selectedPart.asset_id,p.assets,p.clip,selected.kind):null;
 const selectedVideo=selected.kind==='video';
 const audioTrack=selected.kind==='audio'?draft.audio_tracks[selected.index]:undefined;
 const gain=selectedVideo?(draft.segments[selected.index]?.audio_gain_db??0):(audioTrack?.gain_db??0);
 const muted=selectedVideo?draft.segments[selected.index]?.audio_muted:audioTrack?.muted;
 const onProperty=(patch:Record<string,number|boolean>)=>apply(selectedVideo?patchVideo(p.draft,selected.index,patch):patchAudio(p.draft,selected.index,patch),'Updated '+selected.kind+' settings',selected);
 return <section className="media-sequence-panel" aria-label="Mixed media output timeline" onKeyDown={e=>{
    if(p.disabled||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLTextAreaElement)return;
    if(e.key.toLowerCase()==='s'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();e.stopPropagation();split()}
    if(e.key==='Delete'){e.preventDefault();e.stopPropagation();remove()}
  }}>
   <div className="media-sequence-header">
    <div><h3>Output sequence <span>{sec(total)}</span></h3><p>Output clock · picture cuts and added audio. Speed changes the exported duration.</p></div>
    <div className="media-sequence-actions"><button type="button" onClick={p.onMediaBin}><Film size={14}/>Media bin</button><button type="button" onClick={p.onPreview} disabled={p.disabled||!p.previewReady||!!p.blocked}><Play size={14}/>Preview sequence</button></div>
   </div>
   {p.blocked&&<p role="status" className="media-sequence-warning">{p.blocked}</p>}
   <div className="media-sequence-actions">
    <button type="button" disabled={p.disabled||!selectedPart} onClick={split}><Scissors size={14}/>Split selected</button>
    <button type="button" disabled={p.disabled||!selectedPart||(selectedVideo&&p.draft.segments.length===1)} onClick={remove}><Trash2 size={14}/>Delete selected</button>
    {selectedVideo&&<><button type="button" disabled={p.disabled||selected.index===0} onClick={()=>apply(moveMediaVideo(p.draft,selected.index,-1),'Moved video earlier',{kind:'video',index:selected.index-1})}><ArrowLeft size={14}/>Earlier</button><button type="button" disabled={p.disabled||selected.index>=p.draft.segments.length-1} onClick={()=>apply(moveMediaVideo(p.draft,selected.index,1),'Moved video later',{kind:'video',index:selected.index+1})}>Later<ArrowRight size={14}/></button></>}
   </div>
   <div className="media-timeline-scroll"><div className="media-timeline-grid" style={{width:Math.max(600,p.zoom*600,total*28)}}>
    <div className="media-track-name">OUTPUT</div><div className="media-output-ruler" ref={ruler} data-testid="media-output-ruler" onPointerDown={e=>{if(e.button!==0)return;const b=e.currentTarget.getBoundingClientRect();p.onPlayhead(Math.max(0,Math.min(total,(e.clientX-b.left)/b.width*total)));}}>{Array.from({length:7},(_,i)=><span key={i}>{sec(total*i/6)}</span>)}<i style={{left:pct(p.playhead)+'%'}}/></div>
    <div className="media-track-name"><Film size={14}/>Picture</div><div className="media-output-lane picture-lane">{draft.segments.map((part,index)=>{
     const pos=positions[index]!,active=selected.kind==='video'&&selected.index===index;
     return <div key={index} data-testid={'media-video-'+index} data-start={part.start} data-end={part.end} data-speed={mediaSpeed(part)} className={'media-output-part picture-part '+(active?'active':'')} style={{left:pct(pos.start)+'%',width:Math.max(.5,pct(pos.end)-pct(pos.start))+'%'}}>
       <button type="button" className="media-part-body" aria-label={'Output video '+(index+1)+': '+name('video',index)} aria-pressed={active} onClick={()=>choose('video',index)}><Film size={13}/><span>{name('video',index)}</span><small>{mediaSpeed(part)}× · {sec(mediaLength(part))}</small></button>{(['start','end'] as const).map(edge=>grip('video',index,edge,part))}
     </div>;
    })}<i style={{left:pct(p.playhead)+'%'}} className="media-output-playhead"/></div>
    {draft.audio_tracks.map((track,index)=>{
     const active=selected.kind==='audio'&&selected.index===index;
     return <div className="contents" key={index}><div className="media-track-name"><AudioLines size={14}/>Audio {index+1}</div><div className="media-output-lane audio-lane"><div data-testid={'media-audio-'+index} data-start={track.start} data-end={track.end} data-position={track.timeline_start} data-speed={mediaSpeed(track)} className={'media-output-part audio-part '+(active?'active':'')} style={{left:pct(track.timeline_start)+'%',width:Math.max(.5,pct(track.timeline_start+mediaLength(track))-pct(track.timeline_start))+'%'}}>
       <button type="button" className="media-part-body media-audio-body" aria-label={'Output audio '+(index+1)+': '+name('audio',index)} aria-pressed={active} onPointerDown={e=>press(e,{kind:'audio',index},'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onClick={e=>{if(e.detail===0)choose('audio',index)}}><AudioLines size={13}/><span>{name('audio',index)}</span><small>{sec(mediaLength(track))}</small></button>{(['start','end'] as const).map(edge=>grip('audio',index,edge,track))}
     </div><i style={{left:pct(p.playhead)+'%'}} className="media-output-playhead"/></div></div>;
    })}
    {draft.audio_tracks.length===0&&<><div className="media-track-name"><AudioLines size={14}/>Audio</div><button type="button" className="media-output-lane media-audio-empty" onClick={p.onMediaBin}>Add your audio from the media bin</button></>}
   </div></div>
   <label className="media-playhead-control"><span>Output playhead</span><input aria-label="Output playback position" type="range" min={0} max={total} step={.01} value={Math.min(total,p.playhead)} onChange={e=>p.onPlayhead(Number(e.target.value))}/><strong>{sec(p.playhead)}</strong></label>
   {selectedPart&&activeBounds&&<div className="media-selected-controls">
    <div className="min-w-0"><span className="text-[10px] uppercase tracking-wider text-zinc-400">Selected {selected.kind} {selected.index+1}</span><p className="truncate text-sm font-semibold text-white">{name(selected.kind,selected.index)}</p></div>
    {(['start','end'] as const).map(edge=><label key={selected.kind+selected.index+edge+selectedPart[edge]}><span>{edge==='start'?'Asset in':'Asset out'} (s)</span><input aria-label={'Output '+selected.kind+' '+edge+' seconds'} type="number" step={.05} min={0} max={activeBounds.end-activeBounds.start} defaultValue={Number((selectedPart[edge]-activeBounds.start).toFixed(3))} disabled={p.disabled} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const value=Number(e.currentTarget.value);if(e.currentTarget.value.trim()&&Number.isFinite(value)){const next=changeEdge(p.draft,selected,edge,activeBounds.start+value);if(!next||validateMediaDraft(next,p.assets,p.clip))e.currentTarget.value=String(Number((selectedPart[edge]-activeBounds.start).toFixed(3)));apply(next,'Trimmed '+selected.kind,selected);}else e.currentTarget.value=String(Number((selectedPart[edge]-activeBounds.start).toFixed(3)));}}/></label>)}
    <label><span><Gauge size={13}/>Export speed</span><select aria-label={'Output '+selected.kind+' speed'} disabled={p.disabled} value={mediaSpeed(selectedPart)} onChange={e=>onProperty({speed:Number(e.target.value)})}>{MEDIA_SPEEDS.map(speed=><option key={speed} value={speed}>{speed}×</option>)}</select></label>
    {audioTrack&&<label key={'position'+audioTrack.timeline_start}><span>Output start (s)</span><input aria-label="Added audio output start" type="number" min={0} max={Math.max(0,total-mediaLength(audioTrack))} step={.05} defaultValue={Number(audioTrack.timeline_start.toFixed(3))} disabled={p.disabled} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const value=Number(e.currentTarget.value);if(e.currentTarget.value.trim()&&Number.isFinite(value))apply(moveMediaAudio(p.draft,selected.index,value),'Moved added audio',selected)}}/></label>}
    <label key={'gain'+gain}><span>Gain (dB)</span><input aria-label={'Output '+selected.kind+' gain'} type="number" min={-24} max={12} step={1} defaultValue={gain} disabled={p.disabled} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const value=Number(e.currentTarget.value);if(e.currentTarget.value.trim()&&Number.isFinite(value))onProperty(selectedVideo?{audio_gain_db:value}:{gain_db:value})}}/></label>
    {audioTrack&&(['fade_in_s','fade_out_s'] as const).map(key=><label key={key+audioTrack[key]}><span>{key==='fade_in_s'?'Fade in':'Fade out'} (s)</span><input aria-label={'Added audio '+(key==='fade_in_s'?'fade in':'fade out')} type="number" min={0} max={5} step={.1} defaultValue={audioTrack[key]??0} disabled={p.disabled} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const value=Number(e.currentTarget.value);if(e.currentTarget.value.trim()&&Number.isFinite(value))onProperty({[key]:value})}}/></label>)}
    <button type="button" aria-label={muted?'Unmute selected media':'Mute selected media'} disabled={p.disabled} aria-pressed={!!muted} className="media-mute-button" onClick={()=>onProperty(selectedVideo?{audio_muted:!muted}:{muted:!muted})}>{muted?<VolumeX size={15}/>:<Volume2 size={15}/>} {muted?'Muted':'Mute'}</button>
   </div>}
   {error&&<p role="alert" className="media-sequence-warning">{error}</p>}
   <div className="flex flex-wrap items-center justify-between gap-2">
    {confirmReset?<><span className="text-[11px] text-zinc-300">Return to the source-only draft? Imported assets stay in the bin; Undo restores the sequence.</span><div className="media-sequence-actions"><button type="button" onClick={()=>setConfirmReset(false)}>Keep editing</button><button type="button" disabled={p.disabled} onClick={()=>{setConfirmReset(false);p.onReset()}}>Return to source-only</button></div></>:<button type="button" disabled={p.disabled} className="text-[11px] text-zinc-400 underline underline-offset-2" onClick={()=>setConfirmReset(true)}>Return to source-only edit</button>}
   </div>
   <p className="media-sequence-hint">Drag the handles to trim; drag added audio to reposition. Cuts ripple the picture sequence. Added audio must stay within the output. Preview the rough sequence, then Save &amp; Render for final captions, framing and audio effects.</p>
 </section>;
}
