import { useEffect, useRef, useState } from 'react';
import { AudioLines, Film, UploadCloud, Plus, Play, X, Layers } from 'lucide-react';
import type { EditorAsset, EditorAssetKind } from '../lib/mediaTimeline';

export function EditorMediaBin({assets,loading,busy,error,blocked,active,onUpload,onAdd,onEnable,onReload}:{
 assets:EditorAsset[];loading:boolean;busy:EditorAssetKind|null;error:string;blocked:string|null;active:boolean;
 onUpload:(kind:EditorAssetKind)=>void;onAdd:(asset:EditorAsset)=>void;onEnable:()=>void;onReload:()=>void;
}){
 const [preview,setPreview]=useState<EditorAsset|null>(null),media=useRef<HTMLMediaElement|null>(null);
 useEffect(()=>{const pause=()=>media.current?.pause();const visibility=()=>{if(document.visibilityState!=='visible')pause();};document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',pause);return()=>{pause();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('blur',pause);}},[]);
 useEffect(()=>{if(preview&&!assets.some(a=>a.id===preview.id))setPreview(null);},[assets,preview]);
 return <section className="editor-media-bin space-y-3" aria-label="Project media bin">
  <div className="rounded-xl border border-sky-400/20 bg-sky-400/[0.05] p-3">
   <div className="flex items-center gap-2 text-sm font-semibold text-white"><Layers size={16} className="text-sky-300"/> Project media</div>
   <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">Add local video and audio you own or have permission to edit. Imported assets stay with this project so saved revisions keep working.</p>
   <div className="mt-3 grid grid-cols-2 gap-2">
    <button type="button" className="media-bin-import" disabled={!!busy} onClick={()=>onUpload('video')}><Film size={16}/><span>{busy==='video'?'Importing…':'Import video'}</span><UploadCloud size={13}/></button>
    <button type="button" className="media-bin-import" disabled={!!busy} onClick={()=>onUpload('audio')}><AudioLines size={16}/><span>{busy==='audio'?'Importing…':'Import audio'}</span><UploadCloud size={13}/></button>
   </div>
   <p className="mt-2 text-[10px] text-zinc-500">Up to 200 MiB/video or 60 MiB/audio, 10 minutes per file, 20 assets and 500 MiB per project.</p>
  </div>
  {blocked&&<div role="status" className="rounded-lg border border-amber-400/25 bg-amber-400/10 p-2 text-[11px] text-amber-100">{blocked}</div>}
  {!active&&<button type="button" disabled={!!blocked||!!busy} className="w-full rounded-lg bg-white py-2 text-xs font-semibold text-black disabled:opacity-40" onClick={onEnable}>Edit sequence &amp; speed</button>}
  {error&&<div role="alert" className="rounded-lg border border-rose-400/25 p-2 text-[11px] text-rose-200">{error} <button type="button" className="ml-1 underline" onClick={onReload}>Refresh bin</button></div>}
  <div className="flex items-center justify-between text-[11px] text-zinc-400"><span>Imported assets</span><span>{assets.length}/20</span></div>
  {loading?<p className="text-xs text-zinc-400">Loading project media…</p>:assets.length===0?<div className="rounded-xl border border-dashed border-white/15 p-5 text-center text-xs text-zinc-400">Import a video or an audio file to begin.</div>:<ul className="space-y-2">
  {assets.map(asset=><li key={asset.id} className="rounded-lg border border-white/10 bg-white/[0.025] p-2">
    <div className="flex min-w-0 items-center gap-2">
     <div className={'grid h-10 w-10 shrink-0 place-items-center rounded-lg '+(asset.kind==='video'?'bg-sky-400/15 text-sky-300':'bg-teal-400/15 text-teal-300')}>{asset.kind==='video'?<Film size={20}/>:<AudioLines size={20}/>}</div>
     <div className="min-w-0 flex-1"><p title={asset.name} className="truncate text-xs font-semibold text-white">{asset.name}</p><p className="text-[10px] text-zinc-400">{asset.kind==='video'?'Video':'Audio'} · {asset.duration.toFixed(2)}s {asset.width&&asset.height?'· '+asset.width+'×'+asset.height:''}</p></div>
     <button type="button" aria-label={'Preview '+asset.name} onClick={()=>{media.current?.pause();setPreview(asset)}} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-zinc-300"><Play size={14}/></button>
    </div>
    <button type="button" disabled={!!blocked||!!busy} onClick={()=>onAdd(asset)} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/[0.08] py-2 text-[11px] font-semibold text-white disabled:opacity-40"><Plus size={14}/>{asset.kind==='video'?'Add video to end':'Add audio at output playhead'}</button>
  </li>)}
  </ul>}
  {preview&&<div className="rounded-xl border border-white/15 p-2">
   <div className="flex items-center justify-between mb-2"><p className="truncate text-xs text-zinc-300">{preview.name}</p><button type="button" aria-label="Close asset preview" className="p-1" onClick={()=>{media.current?.pause();setPreview(null)}}><X size={15}/></button></div>
   {preview.kind==='video'?<video key={preview.id} ref={el=>{media.current=el}} src={preview.preview_url} controls preload="metadata" playsInline className="max-h-40 w-full rounded-lg bg-black" onPlay={e=>{if(document.visibilityState!=='visible'||(window.clipper&&!document.hasFocus()))e.currentTarget.pause()}}/>:<audio key={preview.id} ref={el=>{media.current=el}} src={preview.preview_url} controls preload="metadata" className="w-full" onPlay={e=>{if(document.visibilityState!=='visible'||(window.clipper&&!document.hasFocus()))e.currentTarget.pause()}}/>}
   <p className="mt-1 text-[10px] text-zinc-500">Asset preview, not the combined edit.</p>
  </div>}
 </section>;
}
