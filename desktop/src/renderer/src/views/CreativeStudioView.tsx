import {useState,useRef,useEffect,useMemo,type PointerEvent as ReactPointerEvent,type ReactNode} from 'react';
import {ArrowLeft,ImagePlus,ImageIcon,Type,Square,Plus,Copy,Trash2,Undo2,Redo2,Download,ChevronUp,ChevronDown,Film,LayoutGrid} from 'lucide-react';
import {blankDesign,blankPage,changeFormat,clearDecodedImages,clonePage,CREATIVE_TEMPLATES,decodeOwnedImage,DESIGN_FORMATS,drawDesignPage,exportDesignPage,FONTS,makeLayer,MAX_LAYERS,MAX_PAGES,missingImages,preloadPage,pruneUnusedAssetData,rotatedHit,templateDesign,canAddAsset,type DesignDocument,type DesignFormat,type DesignLayer,type DesignPage} from '../lib/creativeDesign';
import {listLocalDesigns,saveLocalDesign,deleteLocalDesign} from '../lib/creativeStorage';
import {zipImages} from '../lib/creativeZip';
import {creativeVideoMedia,listCreativeVideos,makeCreativeVideo,openCreativeVideo,readCreativeVideo,type CreativeVideoJob,type CreativeVideoSettings} from '../lib/creativeVideo';
import * as api from '../lib/api';
const field='w-full min-w-0 rounded-lg border border-white/10 bg-layer-2 px-2.5 py-2 text-sm text-white outline-none focus:border-[#c7ff43]/70';
const btn='inline-flex min-w-0 min-h-9 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-layer-2 px-3 py-2 text-xs font-medium text-zinc-100 hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-40';
const primary='inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#c7ff43] px-4 py-2.5 text-sm font-bold text-black hover:opacity-90 disabled:opacity-40';
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
function Label({title,children}:{title:string;children:ReactNode}){return <label className="block min-w-0 space-y-1 text-[11px] text-zinc-300"><span className="font-medium">{title}</span>{children}</label>;}
function Numeric({label,value,min,max,onChange,step=1}:{label:string;value:number;min:number;max:number;step?:number;onChange:(n:number)=>void}){
 return <Label title={label}><input aria-label={label} type="number" className={field} min={min} max={max} step={step} value={Math.round(value*100)/100}
   onChange={e=>{if(e.target.value!==''&&Number.isFinite(Number(e.target.value)))onChange(clamp(Number(e.target.value),min,max));}}/></Label>;
}
function Range({label,value,min,max,onChange}:{label:string;value:number;min:number;max:number;onChange:(n:number)=>void}){
 return <Label title={label+' Â· '+Math.round(value)}><input aria-label={label} type="range" min={min} max={max} value={value}
 onChange={e=>onChange(Number(e.target.value))} className="w-full accent-[#c7ff43]"/></Label>;
}
function Swatch({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 return <Label title={label}><div className="flex items-center gap-2"><input aria-label={label} type="color" value={value} onChange={e=>onChange(e.target.value)} className="h-9 w-12 shrink-0 rounded-md bg-black"/>
 <span className="font-mono text-xs text-zinc-400">{value}</span></div></Label>;
}
function MiniCanvas({doc,page,className=''}:{doc:DesignDocument;page:DesignPage;className?:string}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{let active=true;void preloadPage(page,doc.assets).then(images=>{if(active&&ref.current)drawDesignPage(ref.current,doc,page,images,undefined,360);}).catch(()=>undefined);return()=>{active=false;};},[doc,page]);
 return <canvas aria-label={page.name+' preview'} ref={ref} className={className}/>;
}
function TemplateCard({template,onOpen}:{template:typeof CREATIVE_TEMPLATES[number];onOpen:()=>void}){
 const sample=useMemo(()=>templateDesign(template.id),[template.id]);
 return <button type="button" onClick={onOpen} className="overflow-hidden rounded-2xl border border-white/10 bg-layer-1 text-left transition hover:border-[#c7ff43]/60 focus-visible:outline focus-visible:outline-[#c7ff43]">
   <div className="grid aspect-[4/3] place-items-center overflow-hidden bg-[#121719] p-3"><MiniCanvas doc={sample} page={sample.pages[0]!} className="block max-h-full max-w-full object-contain shadow-xl" /></div>
   <div className="space-y-1 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold text-white">{template.name}</span><span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] text-[#c7ff43]">{sample.pages.length} {sample.pages.length===1?'page':'pages'}</span></div>
   <p className="text-[11px] text-zinc-400">{template.note}</p></div>
 </button>;
}
type Drag={base:DesignDocument;pageId:string;layer:DesignLayer;startX:number;startY:number;resize:boolean;latest:DesignDocument};
export function CreativeStudioView({owner,onOpenClip,onNotify}:{owner?:string;onOpenClip:(id:string,index:number)=>void;onNotify?:(message:string,tone?:'info'|'success'|'error')=>void}){
 const persistent=typeof owner==='string'&&/^[a-f0-9]{64}$/.test(owner);
 const [projects,setProjects]=useState<DesignDocument[]>([]);
 const [loading,setLoading]=useState(persistent);
 const [doc,setDoc]=useState<DesignDocument|null>(null),docRef=useRef<DesignDocument|null>(null);
 const [pageId,setPageId]=useState(''),[selected,setSelected]=useState('');
 const [past,setPast]=useState<DesignDocument[]>([]),[future,setFuture]=useState<DesignDocument[]>([]);
 const [dragDoc,setDragDoc]=useState<DesignDocument|null>(null),drag=useRef<Drag|null>(null);
 const [status,setStatus]=useState(''),[saveStatus,setSaveStatus]=useState(''),[busy,setBusy]=useState(false),[confirmDelete,setConfirmDelete]=useState('');
 const [stageError,setStageError]=useState('');
 const [newFormat,setNewFormat]=useState<DesignFormat>('portrait'),[filter,setFilter]=useState('All');
 const [videoSettings,setVideoSettings]=useState<CreativeVideoSettings>({aspect_ratio:'9:16',motion:'zoom_in',transition:'crossfade',fit:'contain',seconds_per_photo:3});
 const [videoJob,setVideoJob]=useState<CreativeVideoJob|null>(null),[videoAvailable,setVideoAvailable]=useState(false);
 const [videoPanel,setVideoPanel]=useState(false);
 const [videoJobs,setVideoJobs]=useState<CreativeVideoJob[]>([]);
 const mounted=useRef(true),queue=useRef<Promise<void>>(Promise.resolve());
 const canvasRef=useRef<HTMLCanvasElement>(null),fileRef=useRef<HTMLInputElement>(null),logoRef=useRef<HTMLInputElement>(null);
 const display=dragDoc||doc;
 const currentPage=display?.pages.find(p=>p.id===pageId)||display?.pages[0];
 const currentLayer=currentPage?.layers.find(l=>l.id===selected);
 useEffect(()=>{
   mounted.current=true;clearDecodedImages();let active=true;
   if(persistent&&owner)void listLocalDesigns(owner).then(rows=>{if(active)setProjects(rows);}).catch(()=>{if(active)setSaveStatus('Local storage unavailable. Export before leaving.');}).finally(()=>{if(active)setLoading(false);});
   else setLoading(false);
   void api.request<{available:boolean}>('/api/creative/video/status').then(async r=>{if(active&&r?.available===true){setVideoAvailable(true);const jobs=await listCreativeVideos();if(active)setVideoJobs(jobs);}}).catch(()=>undefined);
   return()=>{active=false;mounted.current=false;clearDecodedImages();};
 },[owner,persistent]);
 function persist(next:DesignDocument){
   setProjects(rows=>[next,...rows.filter(d=>d.id!==next.id)]);
   if(!persistent||!owner){setSaveStatus('Session only - export before leaving');return;}
   setSaveStatus('Saving on this device...');
   queue.current=queue.current.catch(()=>undefined).then(()=>saveLocalDesign(owner,next)).then(()=>{if(mounted.current)setSaveStatus('Saved on this device');},()=>{if(mounted.current)setSaveStatus('Not saved - local storage full or unavailable. Export before leaving.');});
 }
 const replaceDocument=(next:DesignDocument)=>{const updated={...next,updatedAt:Date.now()};docRef.current=updated;setDoc(updated);persist(updated);};
 function open(next:DesignDocument){setPageId(next.pages[0]!.id);setSelected('');setPast([]);setFuture([]);setDragDoc(null);drag.current=null;setVideoJob(null);setVideoPanel(false);setStatus('');replaceDocument(next);}
 function commit(next:DesignDocument){const current=docRef.current;if(!current||current.id!==next.id)return;setPast(p=>[...p.slice(-23),current]);setFuture([]);replaceDocument(next);}
 function undo(){const current=docRef.current,last=past.at(-1);if(!current||!last||busy)return;setPast(p=>p.slice(0,-1));setFuture(f=>[current,...f].slice(0,24));replaceDocument(last);}
 function redo(){const current=docRef.current,next=future[0];if(!current||!next||busy)return;setFuture(f=>f.slice(1));setPast(p=>[...p,current].slice(-24));replaceDocument(next);}
 function back(){drag.current=null;setDragDoc(null);docRef.current=null;setDoc(null);setSelected('');setVideoJob(null);setVideoPanel(false);setStatus('');}
 useEffect(()=>{
   if(!display||!currentPage||!canvasRef.current)return;let active=true;
   void preloadPage(currentPage,display.assets).then(images=>{if(active&&canvasRef.current){drawDesignPage(canvasRef.current,display,currentPage,images,selected);setStageError('');}}).catch(()=>{if(active)setStageError('A photo could not be decoded. Replace that image.');});
   return()=>{active=false;};
 },[display,currentPage,selected]);
 useEffect(()=>{
   if(!doc||videoJob?.status!=='queued'&&videoJob?.status!=='running')return;
   let active=true;const jobId=videoJob.id;
   const timer=window.setTimeout(()=>void readCreativeVideo(jobId).then(next=>{if(active)setVideoJob(next);}).catch(err=>{if(active)setStatus(err instanceof Error?err.message:'Could not check animation progress.');}),1200);
   return()=>{active=false;clearTimeout(timer);};
 },[doc?.id,videoJob]);
 useEffect(()=>{if(doc||!videoAvailable)return;let active=true;const refresh=()=>void listCreativeVideos().then(jobs=>{if(active)setVideoJobs(jobs);}).catch(()=>undefined);refresh();const timer=window.setInterval(refresh,2600);return()=>{active=false;clearInterval(timer);};},[doc,videoAvailable]);
 const patchPage=(fn:(page:DesignPage)=>DesignPage)=>{const d=docRef.current;if(!d||!currentPage||busy)return;commit({...d,pages:d.pages.map(p=>p.id===currentPage.id?fn(p):p)});};
 const patchLayer=(patch:Partial<DesignLayer>)=>{if(!currentLayer)return;patchPage(p=>({...p,layers:p.layers.map(l=>l.id===currentLayer.id?{...l,...patch}:l)}));};
 function addLayer(kind:DesignLayer['kind']){
   if(!doc||!currentPage||currentPage.layers.length>=MAX_LAYERS)return;
   const dim=DESIGN_FORMATS[doc.format],w=dim.width*.58,h=kind==='text'?dim.height*.15:dim.height*.32;
   const l=makeLayer(kind,{x:(dim.width-w)/2,y:(dim.height-h)/2,width:w,height:h});
   patchPage(p=>({...p,layers:[...p.layers,l]}));setSelected(l.id);
 }
 function selectPage(id:string){setPageId(id);setSelected('');}
 function addPage(){if(!doc||doc.pages.length>=MAX_PAGES)return;const p=blankPage('Page '+(doc.pages.length+1),currentPage?.background);commit({...doc,pages:[...doc.pages,p]});selectPage(p.id);}
 function duplicatePage(){if(!doc||!currentPage||doc.pages.length>=MAX_PAGES)return;const p=clonePage(currentPage);const pages=[...doc.pages];pages.splice(pages.findIndex(x=>x.id===currentPage.id)+1,0,p);commit({...doc,pages});selectPage(p.id);}
 function removePage(){if(!doc||!currentPage||doc.pages.length<=1)return;const pages=doc.pages.filter(p=>p.id!==currentPage.id);commit(pruneUnusedAssetData({...doc,pages}));selectPage(pages[0]!.id);}
 function reorderLayer(direction:number){if(!currentLayer||!currentPage)return;patchPage(p=>{const ls=[...p.layers],i=ls.findIndex(x=>x.id===currentLayer.id),j=i+direction;if(j<0||j>=ls.length)return p;[ls[i],ls[j]]=[ls[j]!,ls[i]!];return{...p,layers:ls};});}
 function removeLayer(){if(!currentLayer||!doc||!currentPage)return;const pages=doc.pages.map(p=>p.id===currentPage.id?{...p,layers:p.layers.filter(l=>l.id!==selected)}:p);commit(pruneUnusedAssetData({...doc,pages}));setSelected('');}
 async function upload(file:File|null,logo=false){
   const initial=docRef.current,id=pageId||currentPage?.id,target=selected;if(!file||!initial||!id)return;
   setBusy(true);setStatus('');
   try{
    const asset=await decodeOwnedImage(file);const d=docRef.current;
    if(!mounted.current||!d||d.id!==initial.id)return;
    const page=d.pages.find(p=>p.id===id);if(!page)return;
    const existing=!logo?page.layers.find(l=>l.id===target&&l.kind==='image'):undefined;
    if(!existing&&page.layers.length>=MAX_LAYERS)throw new Error('This page already has the maximum number of layers.');
    const dim=DESIGN_FORMATS[d.format];const w=logo?dim.width*.2:dim.width*.65,h=Math.min(logo?dim.height*.22:dim.height*.55,w*asset.height/asset.width);
    const layer={...(existing||makeLayer('image',{name:logo?'Brand logo':asset.name,x:logo?dim.width-w-60:(dim.width-w)/2,y:logo?60:(dim.height-h)/2,width:w,height:Math.max(40,h),fit:'contain'})),assetId:asset.id};
    const pages=d.pages.map(p=>p.id===id?{...p,layers:existing?p.layers.map(l=>l.id===existing.id?layer:l):[...p.layers,layer]}:p);
    const next=pruneUnusedAssetData({...d,pages,assets:[...d.assets,asset]});
    if(!canAddAsset({...next,assets:next.assets.filter(a=>a.id!==asset.id)},asset))throw new Error('This designâ€™s image storage limit is reached. Remove an image first.');
    commit(next);setSelected(layer.id);
   }catch(e){if(mounted.current)setStatus(e instanceof Error?e.message:'Could not import photo.');}
   finally{if(mounted.current)setBusy(false);}
 }
 function coords(e:ReactPointerEvent<HTMLCanvasElement>,format:DesignFormat){const rect=e.currentTarget.getBoundingClientRect(),dim=DESIGN_FORMATS[format];return{x:(e.clientX-rect.left)*dim.width/rect.width,y:(e.clientY-rect.top)*dim.height/rect.height};}
 function down(e:ReactPointerEvent<HTMLCanvasElement>){
  if(e.button!==0||busy||!doc||!currentPage)return;
  const p=coords(e,doc.format),dim=DESIGN_FORMATS[doc.format],tolerance=dim.width/200;
  let hit:DesignLayer|undefined,resize=false;
  if(currentLayer){const l=currentLayer,a=l.rotation*Math.PI/180,cx=l.x+l.width/2,cy=l.y+l.height/2,hx=cx+(l.width/2)*Math.cos(a)-(l.height/2)*Math.sin(a),hy=cy+(l.width/2)*Math.sin(a)+(l.height/2)*Math.cos(a);
    const rect=e.currentTarget.getBoundingClientRect();const hitRadius=Math.max(tolerance,dim.width/rect.width*20);
    if(Math.hypot(p.x-hx,p.y-hy)<=hitRadius){hit=l;resize=true;}}
  if(!hit)hit=[...currentPage.layers].reverse().find(l=>rotatedHit(l,p.x,p.y));
  setSelected(hit?.id||'');if(!hit)return;
  drag.current={base:doc,pageId:currentPage.id,layer:{...hit},startX:p.x,startY:p.y,resize,latest:doc};
  e.currentTarget.setPointerCapture(e.pointerId);
 }
 function move(e:ReactPointerEvent<HTMLCanvasElement>){
  const d=drag.current;if(!d)return;const p=coords(e,d.base.format),dx=p.x-d.startX,dy=p.y-d.startY,l=d.layer,dim=DESIGN_FORMATS[d.base.format];
  let patch:Partial<DesignLayer>;
  if(d.resize){const a=-l.rotation*Math.PI/180,rw=dx*Math.cos(a)-dy*Math.sin(a),rh=dx*Math.sin(a)+dy*Math.cos(a);patch={width:clamp(l.width+rw,40,dim.width*2),height:clamp(l.height+rh,40,dim.height*2)};}
  else patch={x:clamp(l.x+dx,-l.width+24,dim.width-24),y:clamp(l.y+dy,-l.height+24,dim.height-24)};
  d.latest={...d.base,pages:d.base.pages.map(page=>page.id===d.pageId?{...page,layers:page.layers.map(l=>l.id===d.layer.id?{...l,...patch}:l)}:page)};
  setDragDoc(d.latest);
 }
 function finish(cancel=false){const d=drag.current;drag.current=null;setDragDoc(null);if(!cancel&&d&&d.latest!==d.base)commit(d.latest);}
 async function download(format:'png'|'jpg'|'zip'){
  const d=docRef.current;if(!d||!currentPage||busy)return;
  if(missingImages(format==='zip'?d:{...d,pages:[currentPage]})){setStatus('Replace or remove all photo placeholders on the pages you want to export.');return;}
  setBusy(true);setStatus('');
  try{
   const name=d.title.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'')||'clipex-design';
   if(format==='zip'){const entries=[];for(let i=0;i<d.pages.length;i++)entries.push({name:'page-'+String(i+1).padStart(2,'0')+'.png',blob:await exportDesignPage(d,d.pages[i]!)});api.downloadBlob(await zipImages(entries),name+'.zip');}
   else api.downloadBlob(await exportDesignPage(d,currentPage,format==='png'?'image/png':'image/jpeg'),name+'-'+(d.pages.findIndex(p=>p.id===currentPage.id)+1)+'.'+format);
   setStatus('Your export is ready.');onNotify?.('Design exported.','success');
  }catch(e){setStatus(e instanceof Error?e.message:'Could not export.');}finally{setBusy(false);}
 }
 async function startVideo(){
   if(!doc||busy||!videoAvailable)return;if(missingImages(doc)){setStatus('Replace or remove photo placeholders before rendering.');return;}
   setBusy(true);setStatus('');
   try{setVideoJob(await makeCreativeVideo(doc,videoSettings));}catch(e){setStatus(e instanceof Error?e.message:'Could not start video rendering.');}finally{setBusy(false);}
 }
 async function erase(d:DesignDocument){
  if(confirmDelete!==d.id){setConfirmDelete(d.id);return;}
  setBusy(true);try{await queue.current.catch(()=>undefined);if(persistent&&owner)await deleteLocalDesign(owner,d.id);setProjects(ps=>ps.filter(p=>p.id!==d.id));setConfirmDelete('');}
  catch(e){setStatus('Could not delete the local design. Try again.');}finally{setBusy(false);}
 }
 if(!doc||!currentPage){const categories=['All',...new Set(CREATIVE_TEMPLATES.map(t=>t.category))];return (
 <div className="mx-auto max-w-[1300px] space-y-7 pb-16">
  <header className="rounded-3xl border border-white/10 bg-layer-1 px-5 py-7 sm:px-8 sm:py-9">
   <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#c7ff43]/30 bg-[#c7ff43]/10 px-3 py-1 text-[11px] font-semibold text-[#c7ff43]"><LayoutGrid className="h-3.5 w-3.5"/> CLIPEX Creative Studio</div>
   <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">Make something worth sharing.</h1>
   <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-400">Design posts, stories, covers and carousels using your photos and original layouts. Edit every layer, download real images and keep your designs on this device.</p>
   <div className="mt-5 flex flex-wrap items-center gap-2"><select aria-label="New design size" className={field+' max-w-[250px]'} value={newFormat} onChange={e=>setNewFormat(e.target.value as DesignFormat)}>{Object.entries(DESIGN_FORMATS).map(([v,f])=><option value={v} key={v}>{f.label}</option>)}</select><button type="button" className={primary} onClick={()=>open(blankDesign(newFormat))}><Plus className="h-4 w-4"/> New blank design</button></div>
   <p className="mt-3 text-xs text-zinc-500">{persistent?'Local autosave is scoped to your signed-in account on this browser/device. Not synced to the server.':'Session-only workspace: export before leaving this screen. Sign in with an updated engine for local autosave.'}</p>
  </header>
  {status&&<p role="status" className="rounded-lg border border-amber-400/25 p-3 text-xs text-amber-200">{status}</p>}
  {saveStatus&&<p className="text-xs text-zinc-400">{saveStatus}</p>}
  <section className="space-y-3"><div className="flex items-baseline justify-between"><h2 className="text-xl font-bold text-white">Your designs</h2><span className="text-xs text-zinc-500">{projects.length} on this device</span></div>
   {loading?<p className="text-sm text-zinc-400">Loading local designs...</p>:projects.length?<div className="grid grid-cols-2 gap-3 md:grid-cols-4">{projects.map(d=><div key={d.id} className="overflow-hidden rounded-2xl border border-white/10 bg-layer-1"><button type="button" onClick={()=>open(d)} className="block w-full text-left"><div className="grid aspect-[4/3] place-items-center bg-black/50 p-2"><MiniCanvas doc={d} page={d.pages[0]!} className="block max-h-full max-w-full object-contain"/></div><span className="block truncate px-3 pt-2 text-sm font-semibold text-white">{d.title}</span><span className="block px-3 pb-2 text-[10px] text-zinc-500">{d.pages.length} pages Â· {DESIGN_FORMATS[d.format].label}</span></button><button type="button" onClick={()=>void erase(d)} disabled={busy} className="mx-3 mb-2 text-[11px] text-rose-300 underline">{confirmDelete===d.id?'Confirm delete':'Delete local design'}</button>{confirmDelete===d.id&&<button type="button" className="mb-2 text-[11px] text-zinc-400" onClick={()=>setConfirmDelete('')}>Cancel</button>}</div>)}</div>:<p className="rounded-xl border border-dashed border-white/12 p-4 text-sm text-zinc-400">Your designs will appear here. Start blank or pick a layout below.</p>}
  </section>
  {videoAvailable&&videoJobs.length>0&&<section className="space-y-3"><h2 className="text-xl font-bold text-white">Your rendered videos</h2>
   <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{videoJobs.map(job=><div key={job.id} className="space-y-2 rounded-xl border border-white/10 bg-layer-1 p-3"><span className="text-xs text-zinc-300">Photo video · {job.status} · {job.progress_pct||0}%</span>{job.status==='complete'?<><video controls playsInline src={creativeVideoMedia(job.id)} className="max-h-44 max-w-full rounded-lg"/><div className="flex flex-wrap gap-2"><a className={btn} href={creativeVideoMedia(job.id,true)} download>Download MP4</a><button type="button" className={btn} onClick={()=>void openCreativeVideo(job.id).then(result=>onOpenClip(result.project_id,result.clip_index)).catch(e=>setStatus(e.message))}>Open in editor</button></div></>:<p className="text-xs text-zinc-400">{job.error||job.message||'Rendering'}</p>}</div>)}</div>
  </section>}
  <section className="space-y-3"><h2 className="text-xl font-bold text-white">Start from an original template</h2><div className="flex flex-wrap gap-2">{categories.map(c=><button key={c} type="button" onClick={()=>setFilter(c)} aria-pressed={filter===c} className={btn+(filter===c?' !border-[#c7ff43]/60 !text-[#c7ff43]':'')}>{c}</button>)}</div>
   <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{CREATIVE_TEMPLATES.filter(t=>filter==='All'||t.category===filter).map(t=><TemplateCard key={t.id} template={t} onOpen={()=>open(templateDesign(t.id))}/>)}</div>
  </section>
 </div>);}
 const dim=DESIGN_FORMATS[doc.format];const activeIndex=doc.pages.findIndex(p=>p.id===currentPage.id);
 return (
 <div className="mx-auto max-w-[1500px] space-y-3 pb-12">
   <header className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-layer-1 p-2.5">
    <button type="button" className={btn} onClick={back} disabled={busy}><ArrowLeft className="h-4 w-4"/> Designs</button>
    <input aria-label="Design name" value={doc.title} maxLength={70} onChange={e=>commit({...doc,title:e.target.value})} className={field+' max-w-[220px] flex-1'}/>
    <span className="min-w-0 flex-1 text-[10px] text-zinc-400">{saveStatus}</span>
    <button type="button" className={btn} disabled={!past.length||busy} title="Undo" onClick={undo}><Undo2 className="h-4 w-4"/> Undo</button>
    <button type="button" className={btn} disabled={!future.length||busy} title="Redo" onClick={redo}><Redo2 className="h-4 w-4"/> Redo</button>
    <button type="button" disabled={busy} className={btn} onClick={()=>void download('png')}><Download className="h-3.5 w-3.5"/> PNG</button>
    <button type="button" disabled={busy} className={btn} onClick={()=>void download('jpg')}>JPG</button>
    <button type="button" disabled={busy} className={primary} onClick={()=>void download('zip')}>All pages ZIP</button>
   </header>
   <section className="grid min-w-0 gap-3 xl:grid-cols-[210px_minmax(0,1fr)_290px]">
    <aside className="order-2 space-y-3 rounded-2xl border border-white/10 bg-layer-1 p-3 xl:order-none">
      <h2 className="text-sm font-bold text-white">Add to page</h2>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose image file" onChange={e=>{const f=e.target.files?.[0]||null;e.target.value='';void upload(f);}}/>
      <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose logo file" onChange={e=>{const f=e.target.files?.[0]||null;e.target.value='';void upload(f,true);}}/>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
       <button type="button" className={btn} disabled={busy} onClick={()=>fileRef.current?.click()}><ImagePlus className="h-4 w-4"/>{currentLayer?.kind==='image'?'Replace photo':'Add photo'}</button>
       <button type="button" className={btn} disabled={busy||currentPage.layers.length>=MAX_LAYERS} onClick={()=>addLayer('text')}><Type className="h-4 w-4"/> Add text</button>
       <button type="button" className={btn} disabled={busy||currentPage.layers.length>=MAX_LAYERS} onClick={()=>addLayer('shape')}><Square className="h-4 w-4"/> Add shape</button>
       <button type="button" className={btn} disabled={busy} onClick={()=>logoRef.current?.click()}><ImageIcon className="h-4 w-4"/> Upload logo</button>
      </div>
      <Label title="Canvas size"><select className={field} aria-label="Canvas size" value={doc.format} onChange={e=>commit(changeFormat(doc,e.target.value as DesignFormat))}>{Object.entries(DESIGN_FORMATS).map(([key,f])=><option key={key} value={key}>{f.label}</option>)}</select></Label>
      <Swatch label="Page background" value={currentPage.background} onChange={background=>patchPage(p=>({...p,background}))}/>
      <div className="space-y-2 border-t border-white/10 pt-3"><h3 className="text-xs font-semibold text-white">Layers</h3>
       {currentPage.layers.length===0&&<p className="text-xs text-zinc-500">Empty canvas. Add a photo, text or shape.</p>}
       <div className="max-h-60 space-y-1 overflow-y-auto">{[...currentPage.layers].reverse().map(l=><button key={l.id} type="button" onClick={()=>setSelected(l.id)} className={btn+' w-full justify-start truncate '+(l.id===selected?'!border-[#c7ff43]/60':'')} aria-pressed={l.id===selected}><span className="truncate">{l.name}</span></button>)}</div>
       {currentLayer&&<div className="flex flex-wrap gap-1"><button type="button" className={btn} title="Move forward" onClick={()=>reorderLayer(1)}><ChevronUp className="h-3.5 w-3.5"/>Up</button><button type="button" className={btn} title="Move backward" onClick={()=>reorderLayer(-1)}><ChevronDown className="h-3.5 w-3.5"/>Down</button><button type="button" className={btn+' !text-rose-300'} onClick={removeLayer}><Trash2 className="h-3.5 w-3.5"/>Remove</button></div>}
      </div>
    </aside>
    <main className="order-1 min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e12] p-3 xl:order-none">
     <div className="flex items-center justify-between gap-2 pb-2 text-[11px] text-zinc-400"><span>Page {activeIndex+1} / {doc.pages.length}</span><span>{dim.width} Ã— {dim.height}</span></div>
     <div className="grid min-h-[300px] place-items-center overflow-hidden rounded-xl border border-white/5 bg-[#11171c] p-2 sm:min-h-[480px]">
      <canvas ref={canvasRef} aria-label="Editable design canvas" className="block max-h-[60dvh] max-w-full touch-none cursor-move bg-black shadow-2xl" style={{aspectRatio:dim.width+'/'+dim.height,width:'auto',height:'auto'}} onPointerDown={down} onPointerMove={move} onPointerUp={()=>finish()} onPointerCancel={()=>finish(true)}/>
     </div>
     <p className="mt-2 text-center text-[11px] text-zinc-400">Tap a layer to select. Drag to move; drag its lime corner to resize. Use the inspector for rotation and precise settings.</p>
     {stageError&&<p role="alert" className="mt-2 text-xs text-rose-300">{stageError}</p>}
     <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3"><button className={btn} type="button" disabled={busy||doc.pages.length>=MAX_PAGES} onClick={addPage}><Plus className="h-3.5 w-3.5"/> Add page</button><button type="button" className={btn} disabled={busy||doc.pages.length>=MAX_PAGES} onClick={duplicatePage}><Copy className="h-3.5 w-3.5"/> Duplicate</button><button type="button" className={btn} disabled={busy||doc.pages.length<=1} onClick={removePage}><Trash2 className="h-3.5 w-3.5"/> Remove page</button></div>
     <div className="mt-2 flex gap-2 overflow-x-auto pb-2">{doc.pages.map((page,i)=><button type="button" key={page.id} onClick={()=>selectPage(page.id)} aria-pressed={currentPage.id===page.id} className={'shrink-0 rounded-lg border p-1.5 text-left '+(currentPage.id===page.id?'border-[#c7ff43]':'border-white/10')}><MiniCanvas doc={doc} page={page} className="block h-20 w-20 object-contain"/><span className="text-[10px] text-zinc-400">Page {i+1}</span></button>)}</div>
    </main>
    <aside className="order-3 min-w-0 space-y-3 rounded-2xl border border-white/10 bg-layer-1 p-3 xl:order-none">
     <h2 className="text-sm font-bold text-white">{currentLayer?currentLayer.name:'Layer inspector'}</h2>
     {!currentLayer?<p className="text-xs text-zinc-400">Select an item on the canvas or in the layer list.</p>:<>
       <div className="grid grid-cols-2 gap-2"><Numeric label="Left" min={-dim.width*2} max={dim.width*2} value={currentLayer.x} onChange={x=>patchLayer({x})}/><Numeric label="Top" min={-dim.height*2} max={dim.height*2} value={currentLayer.y} onChange={y=>patchLayer({y})}/><Numeric label="Width" min={40} max={dim.width*2} value={currentLayer.width} onChange={width=>patchLayer({width})}/><Numeric label="Height" min={40} max={dim.height*2} value={currentLayer.height} onChange={height=>patchLayer({height})}/><Numeric label="Rotation (deg)" min={-180} max={180} value={currentLayer.rotation} onChange={rotation=>patchLayer({rotation})}/><Numeric label="Opacity %" min={5} max={100} value={currentLayer.opacity*100} onChange={v=>patchLayer({opacity:v/100})}/></div>
       {currentLayer.kind==='text'&&<>
         <Label title="Text"><textarea aria-label="Layer text" className={field+' resize-y'} rows={4} maxLength={2000} value={currentLayer.text||''} onChange={e=>patchLayer({text:e.target.value})}/></Label>
         <Label title="Font"><select aria-label="Font" value={currentLayer.font||'Arial'} className={field} onChange={e=>patchLayer({font:e.target.value})}>{FONTS.map(f=><option key={f}>{f}</option>)}</select></Label>
         <Numeric label="Font size" min={12} max={250} value={currentLayer.fontSize||64} onChange={fontSize=>patchLayer({fontSize})}/>
         <label className="flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={!!currentLayer.bold} onChange={e=>patchLayer({bold:e.target.checked})}/> Bold</label>
         <Label title="Alignment"><select aria-label="Text alignment" className={field} value={currentLayer.align||'left'} onChange={e=>patchLayer({align:e.target.value as 'left'|'center'|'right'})}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></Label>
         <Swatch label="Text color" value={currentLayer.color} onChange={color=>patchLayer({color})}/>
       </>}
       {currentLayer.kind==='shape'&&<><Label title="Shape"><select aria-label="Shape kind" className={field} value={currentLayer.shape||'rectangle'} onChange={e=>patchLayer({shape:e.target.value as 'ellipse'|'rectangle'})}><option value="rectangle">Rectangle</option><option value="ellipse">Ellipse</option></select></Label><Swatch label="Shape color" value={currentLayer.color} onChange={color=>patchLayer({color})}/></>}
       {currentLayer.kind==='image'&&<>
         <button type="button" className={btn+' w-full'} disabled={busy} onClick={()=>fileRef.current?.click()}>Replace photo</button>
         <Label title="Image fit"><select aria-label="Image fit" className={field} value={currentLayer.fit||'cover'} onChange={e=>patchLayer({fit:e.target.value as 'cover'|'contain'})}><option value="cover">Fill / crop</option><option value="contain">Fit whole photo</option></select></Label>
         <Range label="Crop zoom %" min={100} max={300} value={(currentLayer.zoom??1)*100} onChange={v=>patchLayer({zoom:v/100})}/>
         <Range label="Crop horizontal" min={0} max={100} value={currentLayer.cropX??50} onChange={cropX=>patchLayer({cropX})}/>
         <Range label="Crop vertical" min={0} max={100} value={currentLayer.cropY??50} onChange={cropY=>patchLayer({cropY})}/>
         <Range label="Brightness" min={50} max={150} value={currentLayer.brightness??100} onChange={brightness=>patchLayer({brightness})}/>
         <Range label="Contrast" min={50} max={150} value={currentLayer.contrast??100} onChange={contrast=>patchLayer({contrast})}/>
         <Range label="Saturation" min={0} max={200} value={currentLayer.saturation??100} onChange={saturation=>patchLayer({saturation})}/>
       </>}
     </>}
    </aside>
   </section>
   {status&&<p role="status" className="rounded-xl border border-white/10 bg-layer-1 p-3 text-sm text-zinc-200">{status}</p>}
   {videoAvailable&&<section className="space-y-3 rounded-2xl border border-white/10 bg-layer-1 p-4">
     <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-bold text-white">Animate your pages</h2><p className="text-xs text-zinc-400">Render your designed pages into a real silent MP4 with pan, zoom and transitions.</p></div><button type="button" className={btn} onClick={()=>setVideoPanel(p=>!p)}><Film className="h-4 w-4"/>{videoPanel?'Hide settings':'Video settings'}</button></div>
     {videoPanel&&<div className="space-y-3"><div className="grid grid-cols-2 gap-2 md:grid-cols-5">
       <Label title="Video aspect"><select className={field} value={videoSettings.aspect_ratio} onChange={e=>setVideoSettings(s=>({...s,aspect_ratio:e.target.value as CreativeVideoSettings['aspect_ratio']}))}>{['9:16','1:1','16:9'].map(x=><option key={x}>{x}</option>)}</select></Label>
       <Label title="Motion"><select className={field} value={videoSettings.motion} onChange={e=>setVideoSettings(s=>({...s,motion:e.target.value as CreativeVideoSettings['motion']}))}>{[['none','Static'],['zoom_in','Zoom in'],['zoom_out','Zoom out'],['pan_left','Pan left'],['pan_right','Pan right']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Label>
       <Label title="Transition"><select className={field} value={videoSettings.transition} onChange={e=>setVideoSettings(s=>({...s,transition:e.target.value as CreativeVideoSettings['transition']}))}><option value="cut">Cut</option><option value="crossfade">Crossfade</option></select></Label>
       <Label title="Frame fit"><select className={field} value={videoSettings.fit} onChange={e=>setVideoSettings(s=>({...s,fit:e.target.value as CreativeVideoSettings['fit']}))}><option value="contain">Fit whole page</option><option value="cover">Fill / crop</option></select></Label>
       <Numeric label="Seconds / page" min={1} max={6} step={.1} value={videoSettings.seconds_per_photo} onChange={seconds_per_photo=>setVideoSettings(s=>({...s,seconds_per_photo}))}/>
     </div>
     <button type="button" className={primary} disabled={busy||videoJob?.status==='queued'||videoJob?.status==='running'} onClick={()=>void startVideo()}>Render MP4</button>
     {videoJob&&<div className="space-y-2"><p role="status" className="text-sm text-zinc-300">{videoJob.status} Â· {videoJob.progress_pct||0}% {videoJob.error||videoJob.message||''}</p>{videoJob.status==='complete'&&<><video controls playsInline src={creativeVideoMedia(videoJob.id)} className="max-h-64 max-w-full rounded-xl"/><div className="flex gap-2"><a href={creativeVideoMedia(videoJob.id,true)} download className={btn}>Download MP4</a><button type="button" className={btn} onClick={()=>void openCreativeVideo(videoJob.id).then(result=>onOpenClip(result.project_id,result.clip_index)).catch(e=>setStatus(e.message))}>Open in video editor</button></div></>}</div>}
     </div>}
   </section>}
 </div>);
}
