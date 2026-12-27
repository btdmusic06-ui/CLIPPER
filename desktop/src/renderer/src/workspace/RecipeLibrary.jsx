import React,{useEffect,useRef,useState} from 'react';
import {Button,Group,Range,useStudio} from './ui';
import {title,ratios} from './model';
import {ExportStrip} from '../effects/ExportStrip';
import {effectsBridge} from '../effects/exporter';
import {EFFECTS,NEW_EFFECT_IDS,loadLibrary,savedEffects,storeLibrary,recipeFor,recipeKeys,validateRecipe,recipePreview,soundFile} from './effectRecipes';
export const recipeTabs={Transitions:'transitions',Effects:'overlays',Filters:'looks',Text:'titles',Audio:'sounds'};
export const recipeCategories=['CLIPEX Library','New effects','Favorite effects','Saved effects'];
function Poster({item,recipe}) {
  const ref=useRef(),[error,setError]=useState(false);
  useEffect(()=>{
    if(item.kind==='sounds')return;
    const run=()=>{try{recipePreview(ref.current,recipe,item.kind)}catch{setError(true)}};
    if(!('IntersectionObserver' in window)){run();return;}
    const watcher=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){run();watcher.disconnect();}});
    watcher.observe(ref.current);return ()=>watcher.disconnect();
  },[item.id,JSON.stringify(recipe)]);
  if(item.kind==='sounds')return <div><span aria-hidden="true">♫</span></div>;
  return <div>{error?<small>Preview unavailable</small>:<canvas ref={ref} width={176} height={99} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}</div>;
}
function Params({effect,params,change}) {
  return effect.params.map(d=><div key={d.key} style={{padding:'6px 0'}}>
    <label style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',fontSize:12}}>
      <span>{d.label}</span>
      {d.type==='range'?<output>{Number(params[d.key]).toFixed(d.step<0.1?2:1)}{d.unit||''}</output>:null}
      {d.type==='text'?<input aria-label={d.label} value={params[d.key]} maxLength={200} onChange={e=>change(d.key,e.target.value)} style={{width:'58%',background:'#16191f',color:'inherit',border:'1px solid #444',borderRadius:5,padding:5}}/>:null}
      {d.type==='color'?<input aria-label={d.label} type="color" value={params[d.key]} onChange={e=>change(d.key,e.target.value)}/>:null}
      {d.type==='choice'?<select aria-label={d.label} value={params[d.key]} onChange={e=>change(d.key,e.target.value)} style={{maxWidth:'60%',background:'#16191f',color:'inherit'}}>{d.options.map(x=><option key={x}>{x}</option>)}</select>:null}
    </label>
    {d.type==='range'&&<Range label={d.label} min={d.min} max={d.max} step={d.step} value={params[d.key]} set={v=>change(d.key,v)}/>}
  </div>);
}
function AssetExport({effect,params}) {
  const {project,toast,capturing}=useStudio();
  const [expanded,setExpanded]=useState(false),[quality,setQuality]=useState('1080p'),[fps,setFps]=useState(30),[aspect,setAspect]=useState(project.ratio||'9:16');
  const rendered=effect.kind!=='looks'&&effect.kind!=='sounds';
  const format=rendered?'Transparent MOV':effect.kind==='sounds'?'WAV audio':'3D LUT (.cube)';
  return <div className="recipe-asset-export" style={{marginTop:8}}>
    <Button className="subtle full" icon="Download" onClick={()=>setExpanded(!expanded)}>Export asset · {format}</Button>
    {expanded&&(!effectsBridge()?<p className="note">Individual {format} asset export requires the installed Windows app. Use the editor's normal Export button for your complete composition.</p>:
      <div style={{padding:'8px 0'}}>
        {rendered&&<div className="row gap8" style={{flexWrap:'wrap',paddingBottom:8}}>
          <label>Shape <select value={aspect} onChange={e=>setAspect(e.target.value)}>{ratios.map(r=><option key={r}>{r}</option>)}</select></label>
          <label>Quality <select value={quality} onChange={e=>setQuality(e.target.value)}>{['1080p','4K'].map(r=><option key={r}>{r}</option>)}</select></label>
          <label>FPS <select value={fps} onChange={e=>setFps(Number(e.target.value))}>{[24,25,30,60].map(r=><option key={r}>{r}</option>)}</select></label>
        </div>}
        <ExportStrip effect={effect} params={params} output={{aspect,quality,fps}} busy={!!capturing} onNotify={toast}/>
      </div>)}
  </div>;
}
export function RecipeLibrary({category,query}) {
  const {tab,chosen,seq,project,patch,choose,addLayer,timeNow,total,importFiles,playing}=useStudio();
  const kind=recipeTabs[tab], [library,update]=useState(loadLibrary), [sound,setSound]=useState(null), [error,setError]=useState(''), player=useRef(null);
  const stop=()=>{if(player.current){player.current.audio.pause();URL.revokeObjectURL(player.current.url);player.current=null;}};
  useEffect(()=>{const refresh=()=>update(loadLibrary());window.addEventListener('clipex:effects-library',refresh);return()=>{window.removeEventListener('clipex:effects-library',refresh);stop()};},[]);
  useEffect(()=>{setSound(null);stop();setError('');},[kind]);
  useEffect(()=>{if(playing)stop()},[playing]);
  function save(next){update(next);if(!storeLibrary(next))setError('This browser could not save the effect library.')}
  const items=[...EFFECTS,...savedEffects(library)].filter(e=>e.kind===kind &&
    (category!=='New effects'||NEW_EFFECT_IDS.has(e.id))&&(category!=='Favorite effects'||library.favorites.includes(e.id))&&
    (category!=='Saved effects'||library.saved.some(v=>v.id===e.id))&&(!query||[e.name,...e.tags].join(' ').toLowerCase().includes(query)));
  const target=chosen?.kind==='video'?chosen:null;
  function apply(item,recipe){
    setError('');
    try {
      if(kind==='sounds'){stop();setSound({item,recipe});return;}
      const probe=document.createElement('canvas');probe.width=16;probe.height=16;recipePreview(probe,recipe,kind);
      if(kind==='titles'){
        const t=title(recipe.params.line1||item.name,Math.max(0,Math.min(timeNow,total-.5)),recipe.params.duration,'Classic');
        addLayer({...t,titleRecipe:recipe},'Recipe');return;
      }
      if(!target||project.locked.video){setError('Select an unlocked video clip first.');return;}
      if(kind==='transitions'&&!seq[target.index+1]){setError('Add another video clip after this one to use a transition.');return;}
      const change={ [recipeKeys[kind]]:recipe };
      if(kind==='transitions')Object.assign(change,{transition:item.name,transLength:recipe.params.duration});
      if(kind==='looks')change.filter='Original';
      if(kind==='overlays')change.effect='None';
      patch(target.id,change); choose(target.id,'Recipe',true,false);
    }catch(e){setError(e.message)}
  }
  async function addSound(){try{stop();await importFiles([soundFile(sound.recipe)],{audio:true,bus:'sound',effectSound:true},true,timeNow);setSound(null);}catch(e){setError(e.message)}}
  function listen(){try{stop();const url=URL.createObjectURL(soundFile(sound.recipe));const audio=new Audio(url);player.current={audio,url};audio.play().catch(e=>{setError(e.message);stop()});}catch(e){setError(e.message)}}
  return <>
    <p className="note">{items.length} {kind} · {kind==='sounds'?'Original audio effects':kind==='titles'?'Add editable animated titles':kind==='transitions'?'Apply a cover transition between clips':'Apply to selected clip'}</p>
    {error&&<p role="alert" className="note">{error}</p>}
    {sound&&<Group name={sound.item.name}><Params effect={sound.item} params={sound.recipe.params} change={(key,value)=>{stop();setSound({...sound,recipe:{...sound.recipe,params:{...sound.recipe.params,[key]:value}}})}}/><div className="row gap8"><Button icon="Play" onClick={listen}>Preview</Button><Button icon="Pause" onClick={stop}>Stop</Button><Button icon="Plus" onClick={addSound}>Add to timeline</Button></div><AssetExport effect={sound.item} params={sound.recipe.params}/></Group>}
    <div className="tile-grid looks-grid">{items.map(item=>{
      let recipe;try{recipe=recipeFor(item,library)}catch{return null}
      const fav=library.favorites.includes(item.id);
      return <div key={item.id} style={{position:'relative',minWidth:0}}>
        <button type="button" className="look" style={{width:'100%'}} title={item.name} onClick={()=>apply(item,recipe)}>
          <Poster item={item} recipe={recipe}/><span>{item.name}{NEW_EFFECT_IDS.has(item.id)?' · New':''}</span>
        </button>
        <button type="button" aria-label={(fav?'Unfavorite ':'Favorite ')+item.name} onClick={()=>save({...library,favorites:fav?library.favorites.filter(v=>v!==item.id):[...library.favorites,item.id]})} style={{position:'absolute',top:3,right:4,border:0,borderRadius:5,background:'#13151c',color:fav?'#ffd36b':'white',cursor:'pointer',padding:'2px 6px'}}>{fav?'★':'☆'}</button>
      </div>
    })}</div>
    {!items.length&&<p className="note">No matching effects.</p>}
  </>;
}
export function RecipeInspector({c}) {
  const {patch}=useStudio(); const [notice,setNotice]=useState('');
  return <>{Object.entries(recipeKeys).filter(([kind,key])=>c[key]).map(([kind,key])=>{
    let validated;try{validated=validateRecipe(c[key],kind)}catch(e){return <p role="alert" key={key}>{e.message}</p>}
    const {effect,params}=validated;
    function change(name,value){
      const updated={id:effect.id,params:{...params,[name]:value}};
      const next={[key]:updated};
      if(kind==='transitions'&&name==='duration')next.transLength=value;
      if(kind==='titles'&&name==='duration')next.span=value*(c.speed||1);
      if(kind==='titles'&&name==='line1')next.text=value;
      patch(c.id,next);
    }
    function save(){
      const library=loadLibrary(), id='saved/'+globalThis.crypto.randomUUID();
      const ok=storeLibrary({...library,saved:[...library.saved,{id,name:effect.name+' (custom)',base:effect.id,params}]});
      if(ok)window.dispatchEvent(new Event('clipex:effects-library'));
      setNotice(ok?'Custom effect saved.':'Could not save this effect.');
    }
    function remove(){const next={[key]:null}; if(kind==='transitions')next.transition='None';patch(c.id,next);}
    return <Group key={key} name={effect.name}><Params effect={effect} params={params} change={change}/><div className="row gap8"><Button icon="Save" onClick={save}>Save custom</Button>{kind!=='titles'&&<Button icon="X" onClick={remove}>Remove</Button>}</div><AssetExport effect={effect} params={params}/></Group>
  })}{notice&&<p role="status" className="note">{notice}</p>}</>;
}
