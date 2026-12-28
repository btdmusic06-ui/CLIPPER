import { useEffect, useRef, useState } from 'react';
import { Download, ImagePlus } from 'lucide-react';
import * as api from '../lib/api';
import { PICTURE_IDEAS, SHAPES, type Shape } from '../lib/facelessPlan';

type Ready={available:boolean;reason:string;engine:string};
export default function FacelessPicture({offline}:{offline:boolean}) {
  const [prompt,setPrompt]=useState(''),[shape,setShape]=useState<Shape>('9:16');
  const [ready,setReady]=useState<Ready|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [asset,setAsset]=useState<{blob:Blob;url:string;source:string;shape:Shape}|null>(null);
  const [own,setOwn]=useState<File|null>(null),[probe,setProbe]=useState(0);
  const input=useRef<HTMLInputElement>(null), epoch=useRef(0);
  useEffect(()=>()=>{epoch.current++},[]);
  useEffect(()=>()=>{if(asset)URL.revokeObjectURL(asset.url)},[asset]);
  useEffect(()=>{let active=true;setReady(null);
    if(!offline)void api.request<Ready>('/api/faceless/picture/status').then(r=>{if(active)setReady(r)}).catch(()=>{if(active)setReady({available:false,engine:'SDXL-Turbo',reason:'The local picture service could not be reached.'})});
    return()=>{active=false};
  },[offline,probe]);
  function accept(blob:Blob,source:string,ratio:Shape,token:number){if(token===epoch.current)setAsset({blob,url:URL.createObjectURL(blob),source,shape:ratio})}
  async function importPicture(file:File|null,ratio:Shape){
    if(!file)return;const token=++epoch.current;setError('');setBusy(true);
    try{
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('Choose a PNG, JPEG or WebP under 12 MB.');
      const bitmap=await createImageBitmap(file);
      try{
        const size=SHAPES.find(s=>s.id===ratio)!;
        if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>48_000_000)throw Error('Choose a picture smaller than 48 megapixels.');
        const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
        const ctx=canvas.getContext('2d');if(!ctx)throw Error('Your device cannot prepare this picture.');
        const scale=Math.min(size.width/bitmap.width,size.height/bitmap.height);
        ctx.fillStyle='#15171d';ctx.fillRect(0,0,size.width,size.height);
        ctx.drawImage(bitmap,(size.width-bitmap.width*scale)/2,(size.height-bitmap.height*scale)/2,bitmap.width*scale,bitmap.height*scale);
        const blob=await new Promise<Blob>((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('Could not export this image.')),'image/png'));
        if(token===epoch.current){setOwn(file);accept(blob,'Imported image • fitted without cropping',ratio,token)}
      }finally{bitmap.close()}
    }catch(e){if(token===epoch.current)setError(e instanceof Error?e.message:'Could not open picture.')}
    finally{if(token===epoch.current)setBusy(false)}
  }
  async function generate(){
    if(!ready?.available||offline||prompt.trim().length<4||busy)return;
    const token=++epoch.current;setBusy(true);setError('');
    try{
      const res=await fetch('/api/faceless/picture',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:prompt.trim(),shape})});
      if(!res.ok){const msg=await res.json().catch(()=>({}));throw Error(typeof msg.detail==='string'?msg.detail:'The local picture worker could not finish.')}
      if(!res.headers.get('content-type')?.startsWith('image/png'))throw Error('No PNG came back from the local worker.');
      const b=await res.blob();if(token===epoch.current){setOwn(null);accept(b,'Generated on this computer',shape,token)}
    }catch(e){if(token===epoch.current)setError(e instanceof Error?e.message:'Local picture generation failed.')}
    finally{if(token===epoch.current)setBusy(false)}
  }
  return <section className="fd-picture" aria-label="One picture workspace">
    <div className="fd-card"><p className="fd-kicker">STILL WORKSHOP</p><h2>Compose one frame</h2>
      <label htmlFor="fd-picture-prompt">What should be in the frame?</label>
      <textarea id="fd-picture-prompt" rows={4} maxLength={600} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Describe the subject, setting and light."/>
      <div className="fd-chips">{PICTURE_IDEAS.map(v=><button type="button" key={v} onClick={()=>setPrompt(v)}>{v}</button>)}</div>
      <fieldset><legend>Picture shape</legend><div className="fd-chips">{SHAPES.map(s=><button type="button" key={s.id} aria-pressed={shape===s.id} disabled={busy} onClick={()=>{setShape(s.id);if(own)void importPicture(own,s.id)}}>{s.name} · {s.id}</button>)}</div></fieldset>
      <p className="fd-status" role="status">{offline?'Desktop engine offline. Import a picture to work without it.':ready?.reason||'Checking the local picture engine…'}</p>
      <div className="fd-actions"><button type="button" className="fd-primary" disabled={busy||offline||!ready?.available||prompt.trim().length<4} onClick={()=>void generate()}>{busy?'Preparing picture…':'Generate locally'}</button>
      <button type="button" disabled={busy} onClick={()=>input.current?.click()}><ImagePlus size={16}/> Import a picture</button>
      <button type="button" disabled={offline||busy} onClick={()=>setProbe(p=>p+1)}>Recheck engine</button></div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose your picture" onChange={e=>{const f=e.target.files?.[0]??null;e.target.value='';void importPicture(f,shape)}}/>
      {error&&<p role="alert" className="fd-error">{error}</p>}
    </div>
    <div className="fd-card"><p className="fd-kicker">OUTPUT</p><h2>Picture preview</h2>
      {asset?<><img className="fd-preview-img" src={asset.url} alt="Your finished picture"/><p className="fd-status">{asset.source} · {asset.shape}</p><button className="fd-primary" type="button" onClick={()=>api.downloadBlob(asset.blob,'clipex-picture-'+asset.shape.replace(':','x')+'.png')}><Download size={15}/> Save PNG</button></>
      :<p className="fd-empty">Your picture will appear here after you generate one or choose a file. No sample image is substituted.</p>}
    </div>
  </section>
}
