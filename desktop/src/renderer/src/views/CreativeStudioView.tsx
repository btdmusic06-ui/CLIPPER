import {useState,useRef,useEffect,useMemo,type PointerEvent as ReactPointerEvent,type ReactNode} from 'react';
import {ArrowLeft,ImagePlus,ImageIcon,Type,Square,Plus,Copy,Trash2,Undo2,Redo2,Download,ChevronUp,ChevronDown,Film,LayoutGrid,Layers,SlidersHorizontal,FileImage,PanelsTopLeft,Smartphone,Clapperboard,Home,FolderOpen,Grid2X2,X,Check,MoreHorizontal} from 'lucide-react';
import {blankDesign,blankPage,changeFormat,clearDecodedImages,clonePage,CREATIVE_TEMPLATES,decodeOwnedImage,DESIGN_FORMATS,drawDesignPage,exportDesignPage,FONTS,makeLayer,MAX_LAYERS,MAX_PAGES,missingImages,preloadPage,pruneUnusedAssetData,rotatedHit,reorderDesignPage,canAddAsset,type DesignDocument,type DesignFormat,type DesignLayer,type DesignPage} from '../lib/creativeDesign';
import {listLocalDesigns,saveLocalDesign,deleteLocalDesign} from '../lib/creativeStorage';
import {zipImages} from '../lib/creativeZip';
import {creativeVideoMedia,listCreativeVideos,makeCreativeVideo,openCreativeVideo,readCreativeVideo,supportedMotionPresets,supportedVideoAspects,DESIGN_VIDEO_ASPECT,type CreativeVideoAspect,type CreativeVideoStatus,type MotionPreset,type CreativeVideoJob,type CreativeVideoSettings} from '../lib/creativeVideo';
import * as api from '../lib/api';
import {creativeArtwork,illustratedTemplate} from '../lib/templateArtwork';
const field='cs-field';
const btn='cs-action';
const primary='cs-primary';
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
function Label({title,children}:{title:string;children:ReactNode}){return <label className="cs-label"><span className="font-medium">{title}</span>{children}</label>;}
function Numeric({label,value,min,max,onChange,step=1}:{label:string;value:number;min:number;max:number;step?:number;onChange:(n:number)=>void}){
 return <Label title={label}><input aria-label={label} type="number" className={field} min={min} max={max} step={step} value={Math.round(value*100)/100}
   onChange={e=>{if(e.target.value!==''&&Number.isFinite(Number(e.target.value)))onChange(clamp(Number(e.target.value),min,max));}}/></Label>;
}
function Range({label,value,min,max,onChange}:{label:string;value:number;min:number;max:number;onChange:(n:number)=>void}){
 return <Label title={label+'  |  '+Math.round(value)}><input aria-label={label} type="range" min={min} max={max} value={value}
 onChange={e=>onChange(Number(e.target.value))} className="cs-range"/></Label>;
}
function Swatch({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 return <Label title={label}><div className="flex items-center gap-2"><input aria-label={label} type="color" value={value} onChange={e=>onChange(e.target.value)} className="cs-swatch"/>
 <span className="cs-mono">{value}</span></div></Label>;
}
function MiniCanvas({doc,page,className=''}:{doc:DesignDocument;page:DesignPage;className?:string}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{let active=true;void preloadPage(page,doc.assets).then(images=>{if(active&&ref.current)drawDesignPage(ref.current,doc,page,images,undefined,360);}).catch(()=>undefined);return()=>{active=false;};},[doc,page]);
 return <canvas aria-label={page.name+' preview'} ref={ref} className={className}/>;
}
function TemplateCard({template,onOpen}:{template:typeof CREATIVE_TEMPLATES[number];onOpen:()=>void}){
 const sample=useMemo(()=>illustratedTemplate(template.id),[template.id]);
 return <button type="button" onClick={onOpen} className="cs-template">
   <div className={'cs-thumbnail cs-thumb-'+template.id}>{sample.assets[0]&&<img className="kinetic-thumbnail-backdrop" src={sample.assets[0].data} alt="" aria-hidden="true"/>}<MiniCanvas doc={sample} page={sample.pages[0]!} className="cs-template-art"/>{sample.pages.length>1&&<span className="cs-pages-badge"><Layers size={12}/>{sample.pages.length}</span>}</div>
   <div className="cs-template-caption"><span>{template.name}</span><small>{template.category} <span aria-hidden="true">/</span> {sample.pages.length>1?sample.pages.length+' pages':DESIGN_FORMATS[sample.format].label.split('|')[0]?.trim()}</small></div>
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
 const [aspectOverride,setAspectOverride]=useState<CreativeVideoAspect|null>(null);
 const [availableAspects,setAvailableAspects]=useState<CreativeVideoAspect[]>([]);
 const [videoSettings,setVideoSettings]=useState<Omit<CreativeVideoSettings,'aspect_ratio'>>({motion:'zoom_in',transition:'crossfade',fit:'contain',seconds_per_photo:3});
 const [videoJob,setVideoJob]=useState<CreativeVideoJob|null>(null),[videoAvailable,setVideoAvailable]=useState(false);
 const [videoPanel,setVideoPanel]=useState(false);
 const [motionPresets,setMotionPresets]=useState<MotionPreset[]>([]);
 const [mobilePanel,setMobilePanel]=useState<'none'|'add'|'layers'|'style'|'pages'|'video'|'export'>('none');
 const [inspectorOpen,setInspectorOpen]=useState(true),[exportOpen,setExportOpen]=useState(false);
 const [homeNav,setHomeNav]=useState<'create'|'templates'|'projects'>('create');
 const galleryRef=useRef<HTMLDivElement>(null),projectRef=useRef<HTMLElement>(null),templateRef=useRef<HTMLElement>(null);
 const showPanel=(p:typeof mobilePanel)=>{if(p!=='export')setExportOpen(false);setMobilePanel(v=>v===p?'none':p);};
 const [videoJobs,setVideoJobs]=useState<CreativeVideoJob[]>([]);
 const mounted=useRef(true),queue=useRef<Promise<void>>(Promise.resolve());
 const canvasRef=useRef<HTMLCanvasElement>(null),fileRef=useRef<HTMLInputElement>(null),logoRef=useRef<HTMLInputElement>(null);
 const display=dragDoc||doc;
 const canvasAspect=DESIGN_VIDEO_ASPECT[doc?.format??'story'];
 const exportAspect=aspectOverride??canvasAspect;
 const aspectAvailable=availableAspects.includes(exportAspect);
 const currentPage=display?.pages.find(p=>p.id===pageId)||display?.pages[0];
 const currentLayer=currentPage?.layers.find(l=>l.id===selected);
 useEffect(()=>{
   mounted.current=true;clearDecodedImages();let active=true;
   if(persistent&&owner)void listLocalDesigns(owner).then(rows=>{if(active)setProjects(rows);}).catch(()=>{if(active)setSaveStatus('Local storage unavailable. Export before leaving.');}).finally(()=>{if(active)setLoading(false);});
   else setLoading(false);
   void api.request<CreativeVideoStatus>('/api/creative/video/status').then(async r=>{if(active&&r?.available===true){const presets=supportedMotionPresets(r);const aspects=supportedVideoAspects(r);setAvailableAspects(aspects);setMotionPresets(presets);if(!presets.length||!aspects.length)return;setVideoAvailable(true);setVideoSettings(s=>presets.some(p=>p.id===s.motion)?s:{...s,motion:presets[0]!.id});const jobs=await listCreativeVideos();if(active)setVideoJobs(jobs);}}).catch(()=>undefined);
   return()=>{active=false;mounted.current=false;clearDecodedImages();};
 },[owner,persistent]);
 function persist(next:DesignDocument){
   setProjects(rows=>[next,...rows.filter(d=>d.id!==next.id)]);
   if(!persistent||!owner){setSaveStatus('Session only - export before leaving');return;}
   setSaveStatus('Saving on this device...');
   queue.current=queue.current.catch(()=>undefined).then(()=>saveLocalDesign(owner,next)).then(()=>{if(mounted.current)setSaveStatus('Saved on this device');},()=>{if(mounted.current)setSaveStatus('Not saved - local storage full or unavailable. Export before leaving.');});
 }
 const replaceDocument=(next:DesignDocument)=>{const updated={...next,updatedAt:Date.now()};docRef.current=updated;setDoc(updated);persist(updated);};
 function open(next:DesignDocument){setAspectOverride(null);setPageId(next.pages[0]!.id);setSelected('');setPast([]);setFuture([]);setDragDoc(null);drag.current=null;setVideoJob(null);setVideoPanel(false);setMobilePanel('none');setInspectorOpen(true);setExportOpen(false);setStatus('');replaceDocument(next);}
 function commit(next:DesignDocument){const current=docRef.current;if(!current||current.id!==next.id)return;setPast(p=>[...p.slice(-23),current]);setFuture([]);replaceDocument(next);}
 function undo(){const current=docRef.current,last=past.at(-1);if(!current||!last||busy)return;setPast(p=>p.slice(0,-1));setFuture(f=>[current,...f].slice(0,24));replaceDocument(last);}
 function redo(){const current=docRef.current,next=future[0];if(!current||!next||busy)return;setFuture(f=>f.slice(1));setPast(p=>[...p,current].slice(-24));replaceDocument(next);}
 function back(){drag.current=null;setDragDoc(null);docRef.current=null;setDoc(null);setSelected('');setVideoJob(null);setVideoPanel(false);setMobilePanel('none');setExportOpen(false);setStatus('');}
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
   patchPage(p=>({...p,layers:[...p.layers,l]}));setSelected(l.id);setInspectorOpen(true);setMobilePanel('style');
 }
 function selectPage(id:string){setPageId(id);setSelected('');}
 function addPage(){if(!doc||doc.pages.length>=MAX_PAGES)return;const p=blankPage('Page '+(doc.pages.length+1),currentPage?.background);commit({...doc,pages:[...doc.pages,p]});selectPage(p.id);}
 function movePage(step:-1|1){if(!doc||!currentPage||busy)return;const next=reorderDesignPage(doc,currentPage.id,step);if(next!==doc)commit(next);}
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
    if(!canAddAsset({...next,assets:next.assets.filter(a=>a.id!==asset.id)},asset))throw new Error('This design image storage limit is reached. Remove an image first.');
    commit(next);setSelected(layer.id);setInspectorOpen(true);setMobilePanel('style');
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
  setSelected(hit?.id||'');if(!hit)return;setInspectorOpen(true);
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
   if(!doc||busy||!videoAvailable||!aspectAvailable||!motionPresets.some(p=>p.id===videoSettings.motion))return;if(missingImages(doc)){setStatus('Replace or remove photo placeholders before rendering.');return;}
   setBusy(true);setStatus('');
   try{setVideoJob(await makeCreativeVideo(doc,{...videoSettings,aspect_ratio:exportAspect}));}catch(e){setStatus(e instanceof Error?e.message:'Could not start video rendering.');}finally{setBusy(false);}
 }
 async function erase(d:DesignDocument){
  if(confirmDelete!==d.id){setConfirmDelete(d.id);return;}
  setBusy(true);try{await queue.current.catch(()=>undefined);if(persistent&&owner)await deleteLocalDesign(owner,d.id);setProjects(ps=>ps.filter(p=>p.id!==d.id));setConfirmDelete('');}
  catch(e){setStatus('Could not delete the local design. Try again.');}finally{setBusy(false);}
 }
 if(!doc||!currentPage){const categories=['All',...new Set(CREATIVE_TEMPLATES.map(t=>t.category))];
 const tools=[{label:'Post design',icon:FileImage,desc:'4:5 feed',open:()=>open(blankDesign('portrait'))},{label:'Stories',icon:Smartphone,desc:'9:16 vertical',open:()=>open(blankDesign('story'))},{label:'Photo editor',icon:ImageIcon,desc:'Edit and crop',open:()=>{open(blankDesign('square'));setMobilePanel('add');}},{label:'Carousel',icon:Layers,desc:'Multi-page',open:()=>open(illustratedTemplate('carousel'))},{label:'Thumbnail',icon:PanelsTopLeft,desc:'16:9 cover',open:()=>open(illustratedTemplate('cover'))},...(videoAvailable?[{label:'Photo video',icon:Film,desc:'Animate pages',open:()=>{open(illustratedTemplate('mosaic'));setVideoPanel(true);setMobilePanel('video');}}]:[])];
 return <div ref={galleryRef} className="creative-studio cs-home">
  <header className="cs-home-header"><div className="cs-brand"><span className="cs-brand-icon"><Clapperboard size={20}/></span><span>CLIPEX <em>Creative</em></span></div><button className="cs-quiet" type="button" onClick={()=>projectRef.current?.scrollIntoView({behavior:'smooth'})}><FolderOpen size={18}/><span>My designs</span></button></header>
  <section className="cs-welcome kinetic-hero"><div className="kinetic-hero-copy"><span className="cs-eyebrow">CREATIVE STUDIO</span><h1>New project</h1><p>Turn your photos and ideas into beautiful, moving stories.</p><div className="cs-create-actions"><select aria-label="New design size" className={field} value={newFormat} onChange={e=>setNewFormat(e.target.value as DesignFormat)}>{Object.entries(DESIGN_FORMATS).map(([v,f])=><option value={v} key={v}>{f.label}</option>)}</select><button type="button" className={primary} onClick={()=>open(blankDesign(newFormat))}><Plus size={18}/> New blank design</button></div></div><div className="kinetic-hero-art" aria-hidden="true"><div className="kinetic-glow"/><div className="kinetic-swoosh"/><div className="kinetic-float"><div className="kinetic-photo kinetic-photo-perfume"><img src={creativeArtwork.perfume.data} alt=""/></div><div className="kinetic-photo kinetic-photo-coast"><img src={creativeArtwork.coast.data} alt=""/></div><div className="kinetic-photo kinetic-photo-fashion"><img src={creativeArtwork.fashion.data} alt=""/></div><div className="kinetic-filmstrip"><span/><span/><span><Film size={25}/></span><span/></div></div><div className="kinetic-glint"/></div></section>
  <section className="cs-tool-section"><div className="cs-section-title"><h2>Create with tools</h2><span>Your creative toolkit</span></div><div className="cs-tools">{tools.map(t=><button type="button" key={t.label} className="cs-tool" onClick={t.open}><span className="cs-tool-icon"><t.icon size={23} strokeWidth={1.7}/></span><span>{t.label}</span><small>{t.desc}</small></button>)}</div></section>
  {status&&<p role="status" className="cs-status">{status}</p>}
  <section ref={templateRef} className="cs-templates-section"><div className="cs-section-title"><div><h2>Featured templates</h2><p>Original campaign artwork, ready to make your own.</p></div><span>{CREATIVE_TEMPLATES.length} originals</span></div><div className="cs-tabs">{categories.map(c=><button key={c} type="button" onClick={()=>setFilter(c)} aria-pressed={filter===c}>{c}</button>)}</div><div className="cs-template-grid">{[...CREATIVE_TEMPLATES].sort((a,b)=>['event','product','cover','mosaic','velvet','carousel','before','quote','story'].indexOf(a.id)-['event','product','cover','mosaic','velvet','carousel','before','quote','story'].indexOf(b.id)).filter(t=>filter==='All'||t.category===filter).map(t=><TemplateCard key={t.id} template={t} onOpen={()=>open(illustratedTemplate(t.id))}/>)}</div></section>
  <section ref={projectRef} className="cs-recent-section"><div className="cs-section-title"><h2>Your designs</h2><span>{projects.length} on this device</span></div>
   {loading?<p className="cs-muted">Loading local designs...</p>:projects.length?<div className="cs-template-grid">{projects.map(d=><div key={d.id} className="cs-local-card"><button type="button" className="cs-template" onClick={()=>open(d)}><div className="cs-thumbnail"><MiniCanvas doc={d} page={d.pages[0]!} className="cs-template-art"/></div><div className="cs-template-caption"><span>{d.title}</span><small>{d.pages.length} pages / {DESIGN_FORMATS[d.format].label}</small></div></button><button type="button" onClick={()=>void erase(d)} disabled={busy} className="cs-delete">{confirmDelete===d.id?'Confirm delete':'Delete local design'}</button>{confirmDelete===d.id&&<button type="button" className="cs-quiet" onClick={()=>setConfirmDelete('')}>Cancel</button>}</div>)}</div>:<p className="cs-empty"><FolderOpen size={19}/> Your new projects will appear here as you create them.</p>}
   <p className="cs-muted cs-storage-note">{persistent?'Saved to this device, separately for your signed-in account. Designs are not synced to the server.':'Session-only workspace. Export before leaving; sign in with an updated engine for local autosave.'} {saveStatus}</p>
  </section>
  {videoAvailable&&videoJobs.length>0&&<section className="cs-recent-section"><div className="cs-section-title"><h2>Your rendered videos</h2></div><div className="cs-video-jobs">{videoJobs.map(job=><div key={job.id} className="cs-video-job"><span className="cs-muted">Photo video / {job.status} / {job.progress_pct||0}%</span>{job.status==='complete'?<><video controls playsInline src={creativeVideoMedia(job.id)}/><div className="cs-inline"><a className={btn} href={creativeVideoMedia(job.id,true)} download>Download MP4</a><button type="button" className={btn} onClick={()=>void openCreativeVideo(job.id).then(result=>onOpenClip(result.project_id,result.clip_index)).catch(e=>setStatus(e.message))}>Open in editor</button></div></>:<p className="cs-muted">{job.error||job.message||'Rendering'}</p>}</div>)}</div></section>}
  <nav className="cs-home-nav" aria-label="Creative navigation"><button type="button" className={homeNav==='create'?'cs-nav-current':''} onClick={()=>{setHomeNav('create');galleryRef.current?.scrollIntoView({behavior:'smooth'})}}><Home size={21}/><span>Create</span></button><button type="button" className={homeNav==='templates'?'cs-nav-current':''} onClick={()=>{setHomeNav('templates');templateRef.current?.scrollIntoView({behavior:'smooth'})}}><Grid2X2 size={21}/><span>Templates</span></button><button type="button" className={homeNav==='projects'?'cs-nav-current':''} onClick={()=>{setHomeNav('projects');projectRef.current?.scrollIntoView({behavior:'smooth'})}}><FolderOpen size={21}/><span>Projects</span></button></nav>
 </div>;}
 const dim=DESIGN_FORMATS[doc.format],activeIndex=doc.pages.findIndex(p=>p.id===currentPage.id);
 const sheetClose=<button type="button" className="cs-sheet-close" onClick={()=>{setMobilePanel('none');setExportOpen(false)}} aria-label="Close properties"><X size={20}/></button>;
 const addButtons=<div className="cs-add-grid"><button type="button" className={btn} disabled={busy} onClick={()=>fileRef.current?.click()}><ImagePlus size={18}/><span>{currentLayer?.kind==='image'?'Replace photo':'Add photo'}</span></button><button type="button" className={btn} disabled={busy||currentPage.layers.length>=MAX_LAYERS} onClick={()=>addLayer('text')}><Type size={18}/><span>Add text</span></button><button type="button" className={btn} disabled={busy||currentPage.layers.length>=MAX_LAYERS} onClick={()=>addLayer('shape')}><Square size={18}/><span>Add shape</span></button><button type="button" className={btn} disabled={busy} onClick={()=>logoRef.current?.click()}><ImageIcon size={18}/><span>Upload logo</span></button></div>;
 const pageTools=<div className="cs-inline"><button type="button" className={btn} disabled={busy||activeIndex===0} onClick={()=>movePage(-1)}>Move earlier</button><button type="button" className={btn} disabled={busy||activeIndex===doc.pages.length-1} onClick={()=>movePage(1)}>Move later</button><button className={btn} type="button" disabled={busy||doc.pages.length>=MAX_PAGES} onClick={addPage}><Plus size={15}/> Add page</button><button type="button" className={btn} disabled={busy||doc.pages.length>=MAX_PAGES} onClick={duplicatePage}><Copy size={15}/> Duplicate</button><button type="button" className={btn} disabled={busy||doc.pages.length<=1} onClick={removePage}><Trash2 size={15}/> Remove page</button></div>;
 const layerControls=<><div className="cs-layer-list">{currentPage.layers.length===0&&<p className="cs-muted">Empty canvas. Add a photo, text or shape.</p>}{[...currentPage.layers].reverse().map(l=><button key={l.id} type="button" onClick={()=>{setSelected(l.id);setInspectorOpen(true);setMobilePanel('style');}} className="cs-layer" aria-pressed={l.id===selected}>{l.kind==='image'?<ImageIcon size={17}/>:l.kind==='text'?<Type size={17}/>:<Square size={17}/>}<span>{l.name}</span>{l.id===selected&&<Check size={14}/>}</button>)}</div>{currentLayer&&<div className="cs-inline"><button type="button" className={btn} title="Move forward" onClick={()=>reorderLayer(1)}><ChevronUp size={15}/>Up</button><button type="button" className={btn} title="Move backward" onClick={()=>reorderLayer(-1)}><ChevronDown size={15}/>Down</button><button type="button" className={btn+' cs-danger'} onClick={removeLayer}><Trash2 size={15}/>Remove</button></div>}</>;
 const formatControls=<div className="cs-format-controls"><Label title="Canvas size"><select className={field} aria-label="Canvas size" value={doc.format} onChange={e=>commit(changeFormat(doc,e.target.value as DesignFormat))}>{Object.entries(DESIGN_FORMATS).map(([key,f])=><option key={key} value={key}>{f.label}</option>)}</select></Label><Swatch label="Page background" value={currentPage.background} onChange={background=>patchPage(p=>({...p,background}))}/></div>;
 return <div className="creative-studio cs-editor" data-sheet={mobilePanel!=='none'||exportOpen} data-inspector={inspectorOpen?'open':'closed'}>
   <header className="cs-editor-header"><button type="button" className="cs-back" onClick={back} disabled={busy} title="Back to designs" aria-label="Designs"><ArrowLeft size={21}/><span>Designs</span></button><div className="cs-editor-title"><input aria-label="Design name" value={doc.title} maxLength={70} onChange={e=>commit({...doc,title:e.target.value})}/><span>{saveStatus}</span></div><div className="cs-editor-actions"><button type="button" className="cs-icon-action" disabled={!past.length||busy} title="Undo" aria-label="Undo" onClick={undo}><Undo2 size={19}/><span>Undo</span></button><button type="button" className="cs-icon-action" disabled={!future.length||busy} title="Redo" aria-label="Redo" onClick={redo}><Redo2 size={19}/><span>Redo</span></button><button type="button" className="cs-icon-action cs-desktop-only" title="Toggle inspector" aria-label="Toggle inspector" onClick={()=>setInspectorOpen(p=>!p)}><SlidersHorizontal size={19}/></button><button type="button" className={primary} onClick={()=>{setExportOpen(p=>!p);showPanel('export')}} aria-expanded={exportOpen||mobilePanel==='export'}><Download size={17}/> Export</button><div className="cs-export-menu" data-open={exportOpen||mobilePanel==='export'}><div className="cs-sheet-heading"><h3>Export design</h3>{sheetClose}</div><p className="cs-muted">Download the selected page or the complete design.</p><button type="button" disabled={busy} className={btn} onClick={()=>void download('png')}>PNG</button><button type="button" disabled={busy} className={btn} onClick={()=>void download('jpg')}>JPG</button><button type="button" disabled={busy} className={btn} onClick={()=>void download('zip')}>All pages ZIP</button></div></div></header>
   <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose image file" onChange={e=>{const f=e.target.files?.[0]||null;e.target.value='';void upload(f);}}/><input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose logo file" onChange={e=>{const f=e.target.files?.[0]||null;e.target.value='';void upload(f,true);}}/>
   <div className="cs-editor-grid">
    <aside className="cs-left-rail"><section className="cs-add-panel cs-mobile-sheet" data-active={mobilePanel==='add'}><div className="cs-sheet-heading"><h2>Add to page</h2>{sheetClose}</div>{addButtons}</section><section className="cs-format-panel cs-desktop-only"><h3>Canvas</h3>{formatControls}</section><section className="cs-layers-panel cs-mobile-sheet" data-active={mobilePanel==='layers'}><div className="cs-sheet-heading"><h2>Layers <small>{currentPage.layers.length}</small></h2>{sheetClose}</div>{layerControls}</section></aside>
    <main className="cs-stage"><div className="cs-stage-meta"><span>Page {activeIndex+1} / {doc.pages.length}</span><span>{dim.width} x {dim.height}</span></div><div className="cs-stage-area"><canvas ref={canvasRef} aria-label="Editable design canvas" className="cs-main-canvas" style={{aspectRatio:dim.width+'/'+dim.height,width:'auto',height:'auto'}} onPointerDown={down} onPointerMove={move} onPointerUp={()=>finish()} onPointerCancel={()=>finish(true)}/></div><p className="cs-stage-hint">Select a layer to edit. Drag to move or resize.</p>{stageError&&<p role="alert" className="cs-error">{stageError}</p>}
    <div className="cs-pages"><div className="cs-pages-head"><h3>Pages <span>{activeIndex+1}/{doc.pages.length}</span></h3><div className="cs-desktop-only">{pageTools}</div><button className="cs-icon-action cs-phone-only" onClick={()=>showPanel('pages')} title="Page options" aria-label="Page options"><MoreHorizontal size={19}/></button></div><div className="cs-page-strip">{doc.pages.map((page,i)=><button type="button" key={page.id} onClick={()=>selectPage(page.id)} aria-pressed={currentPage.id===page.id} className="cs-page-card"><MiniCanvas doc={doc} page={page} className="cs-page-art"/><span>Page {i+1}</span></button>)}<button type="button" onClick={addPage} disabled={busy||doc.pages.length>=MAX_PAGES} className="cs-page-add" aria-label="Add page"><Plus size={22}/></button></div></div>
    </main>
    <aside className="cs-right-rail cs-mobile-sheet" data-active={mobilePanel==='style'}><div className="cs-sheet-heading"><h2>{currentLayer?currentLayer.name:'Properties'}</h2>{sheetClose}</div><div className="cs-inspector-body">
     {!currentLayer?<p className="cs-muted">Select an item on the canvas or in the layer list.</p>:<>
       {currentLayer.kind==='text'&&<>
         <Label title="Text"><textarea aria-label="Layer text" className={field+' resize-y'} rows={4} maxLength={2000} value={currentLayer.text||''} onChange={e=>patchLayer({text:e.target.value})}/></Label>
         <Label title="Font"><select aria-label="Font" value={currentLayer.font||'Arial'} className={field} onChange={e=>patchLayer({font:e.target.value})}>{FONTS.map(f=><option key={f}>{f}</option>)}</select></Label>
         <Numeric label="Font size" min={12} max={250} value={currentLayer.fontSize||64} onChange={fontSize=>patchLayer({fontSize})}/>
         <label className="flex items-center gap-2 cs-muted"><input type="checkbox" checked={!!currentLayer.bold} onChange={e=>patchLayer({bold:e.target.checked})}/> Bold</label>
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
       <h3 className="cs-transform-title">Transform</h3>
       <div className="grid grid-cols-2 gap-2"><Numeric label="Left" min={-dim.width*2} max={dim.width*2} value={currentLayer.x} onChange={x=>patchLayer({x})}/><Numeric label="Top" min={-dim.height*2} max={dim.height*2} value={currentLayer.y} onChange={y=>patchLayer({y})}/><Numeric label="Width" min={40} max={dim.width*2} value={currentLayer.width} onChange={width=>patchLayer({width})}/><Numeric label="Height" min={40} max={dim.height*2} value={currentLayer.height} onChange={height=>patchLayer({height})}/><Numeric label="Rotation (deg)" min={-180} max={180} value={currentLayer.rotation} onChange={rotation=>patchLayer({rotation})}/><Numeric label="Opacity %" min={5} max={100} value={currentLayer.opacity*100} onChange={v=>patchLayer({opacity:v/100})}/></div>
     </>}

    </div></aside>
   </div>
   <section className="cs-phone-page-sheet cs-mobile-sheet" data-active={mobilePanel==='pages'}><div className="cs-sheet-heading"><h2>Page options</h2>{sheetClose}</div>{pageTools}{formatControls}</section>
   {status&&<p role="status" className="cs-status">{status}</p>}
   {videoAvailable&&<section className="cs-animation cs-mobile-sheet" data-active={mobilePanel==='video'}><div className="cs-sheet-heading"><div><h2>Motion Studio</h2><p className="cs-muted">Real 2D and available 2.5D-style effects rendered as silent MP4.</p></div>{sheetClose}<button type="button" className={btn+' cs-desktop-only'} onClick={()=>setVideoPanel(p=>!p)}><Film size={17}/>{videoPanel?'Hide settings':'Video settings'}</button></div>
     {videoPanel&&<div className="space-y-3"><div className="kinetic-motion-heading"><h3>Motion presets</h3><span>Actual preview after rendering</span></div><div className="kinetic-motion-presets" aria-label="Motion presets">{[...motionPresets].sort((a,b)=>['slide_reveal','floating_card','perspective_reveal','zoom_in','zoom_out','pan_left','pan_right','none'].indexOf(a.id)-['slide_reveal','floating_card','perspective_reveal','zoom_in','zoom_out','pan_left','pan_right','none'].indexOf(b.id)).map(p=><button type="button" key={p.id} aria-pressed={videoSettings.motion===p.id} className="kinetic-motion-preset" title={p.description} onClick={()=>setVideoSettings(s=>({...s,motion:p.id}))}><span className={'kinetic-motion-symbol kinetic-motion-'+p.id} aria-hidden="true"><span/><span/></span><strong>{p.label}</strong><small>{p.kind}</small></button>)}</div><p className="cs-muted kinetic-motion-description">{motionPresets.find(p=>p.id===videoSettings.motion)?.description} {motionPresets.find(p=>p.id===videoSettings.motion)?.kind==='2.5D look'?'Simulated depth, not a 3D model.':''}</p><div className="cs-video-grid">
       <Label title="Video aspect"><select aria-label="Video aspect" className={field} value={aspectOverride??'canvas'} onChange={e=>setAspectOverride(e.target.value==='canvas'?null:e.target.value as CreativeVideoAspect)}><option value="canvas">Match canvas ({canvasAspect})</option>{availableAspects.map(x=><option key={x} value={x}>{x}</option>)}</select></Label>
       <Label title="Motion"><select aria-label="Motion" className={field} value={videoSettings.motion} onChange={e=>setVideoSettings(s=>({...s,motion:e.target.value as CreativeVideoSettings['motion']}))}>{motionPresets.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></Label>
       <Label title="Transition"><select className={field} value={videoSettings.transition} onChange={e=>setVideoSettings(s=>({...s,transition:e.target.value as CreativeVideoSettings['transition']}))}><option value="cut">Cut</option><option value="crossfade">Crossfade</option></select></Label>
       <Label title="Frame fit"><select className={field} value={videoSettings.fit} onChange={e=>setVideoSettings(s=>({...s,fit:e.target.value as CreativeVideoSettings['fit']}))}><option value="contain">Fit whole page</option><option value="cover">Fill / crop</option></select></Label>
       <Numeric label="Seconds / page" min={1} max={6} step={.1} value={videoSettings.seconds_per_photo} onChange={seconds_per_photo=>setVideoSettings(s=>({...s,seconds_per_photo}))}/>
     </div>
     {!aspectAvailable&&<p role="status" className="cs-muted">This engine cannot export {exportAspect}. Choose an available video aspect.</p>}
     <button type="button" className={primary} disabled={busy||!aspectAvailable||videoJob?.status==='queued'||videoJob?.status==='running'} onClick={()=>void startVideo()}>Render MP4</button>
     {videoJob&&<div className="space-y-2"><p role="status" className="cs-muted">{videoJob.status}  |  {videoJob.progress_pct||0}% {videoJob.error||videoJob.message||''}</p>{videoJob.status==='complete'&&<><h3 className="kinetic-render-title">Last rendered MP4</h3><p className="cs-muted">Render again to include later edits.</p><video controls playsInline src={creativeVideoMedia(videoJob.id)} className="max-h-64 max-w-full rounded-xl"/><div className="flex gap-2"><a href={creativeVideoMedia(videoJob.id,true)} download className={btn}>Download MP4</a><button type="button" className={btn} onClick={()=>void openCreativeVideo(videoJob.id).then(result=>onOpenClip(result.project_id,result.clip_index)).catch(e=>setStatus(e.message))}>Open in video editor</button></div></>}</div>}
     </div>}

   </section>}
   <nav className="cs-editor-nav" aria-label="Creative editor tools"><button type="button" aria-pressed={mobilePanel==='add'} onClick={()=>showPanel('add')}><Plus size={22}/><span>Add</span></button><button type="button" aria-pressed={mobilePanel==='layers'} onClick={()=>showPanel('layers')}><Layers size={21}/><span>Layers</span></button><button type="button" aria-pressed={mobilePanel==='style'} onClick={()=>showPanel('style')}><SlidersHorizontal size={21}/><span>Edit</span></button><button type="button" aria-pressed={mobilePanel==='pages'} onClick={()=>showPanel('pages')}><LayoutGrid size={21}/><span>Pages</span></button>{videoAvailable&&<button type="button" aria-pressed={mobilePanel==='video'} onClick={()=>{setVideoPanel(true);showPanel('video');}}><Film size={21}/><span>Animate</span></button>}</nav>
 </div>;
}
