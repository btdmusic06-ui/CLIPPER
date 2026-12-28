import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import * as api from './lib/api';
import type { Account, Capabilities, ProjectSummary, Clip } from './lib/types';
import Workspace from './workspace/Workspace';
import './localBrowser.css';

const safeId=(id:unknown):id is string=>typeof id==='string' && /^[a-f0-9]{32}$/.test(id);
function StudioBrowser(){
  const [account,setAccount]=useState<Account|null>(null),[checking,setChecking]=useState(true);
  const [caps,setCaps]=useState<Capabilities|null>(null),[readinessAttempt,retryReadiness]=useState(0),[readinessError,setReadinessError]=useState(''),[projects,setProjects]=useState<ProjectSummary[]>([]);
  const [clips,setClips]=useState<Clip[]>([]),[pid,setPid]=useState(''),[editing,setEditing]=useState<number|null>(null);
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[join,setJoin]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [file,setFile]=useState<File|null>(null);
  const owner=useRef<string|null>(null), epoch=useRef(0), sessionCheck=useRef(0), authBusy=useRef(false);
  const current=(value:Account|null)=>{
    const id=value?.creative_owner_id || null;
    if(id!==owner.current){
      epoch.current++;owner.current=id;setProjects([]);setClips([]);setPid('');setEditing(null);setCaps(null);setFile(null);
      setEmail('');setPassword('');setJoin(false);setError('');setReadinessError('');
    }
    setAccount(id?value:null);
  };
  async function verify(force=false){
    if(authBusy.current&&!force)return;
    const version=++sessionCheck.current;
    try{
      const s=await api.getSession(AbortSignal.timeout(6000));
      if(version===sessionCheck.current)current(s.authenticated && s.account?.creative_owner_id?s.account:null);
    }catch{if(version===sessionCheck.current){current(null);setError('The local engine or account session could not be verified. Your files stay on this PC.');}}
    finally{if(version===sessionCheck.current)setChecking(false);}
  }
  useEffect(()=>{
    let timer:number|undefined,active=true;
    const run=async()=>{if(!active)return;await verify();if(active)timer=window.setTimeout(run,2500)};
    const focus=()=>{void verify()};
    void run();window.addEventListener('focus',focus);
    return()=>{active=false;window.clearTimeout(timer);window.removeEventListener('focus',focus)};
  },[]);
  useEffect(()=>{
    if(!account?.creative_owner_id)return;
    const token=epoch.current,c=new AbortController();
    const update=async()=>{
      try{
        const list=await api.request<ProjectSummary[]>('/projects',{signal:c.signal});
        if(!c.signal.aborted && token===epoch.current)setProjects(list.filter(p=>safeId(p.id)));
      }catch(e){if(!c.signal.aborted&&token===epoch.current)setError((e as Error).message);}
    };
    setReadinessError('');
    void api.request<Capabilities>('/api/capabilities',{signal:AbortSignal.any([c.signal,AbortSignal.timeout(16000)])}).then(v=>{if(!c.signal.aborted&&token===epoch.current){if(!v?.features?.timeline_media)throw Error('Local video export is unavailable. Restart or repair the local engine.');setCaps(v)}}).catch(()=>{if(!c.signal.aborted&&token===epoch.current)setReadinessError('Could not verify local editing tools. Retry or restart the local engine.')});
    void update();const t=setInterval(update,1500);
    return()=>{c.abort();clearInterval(t)};
  },[account?.creative_owner_id,readinessAttempt]);
  useEffect(()=>{
    if(!pid || !account)return;
    const token=epoch.current,c=new AbortController();
    setClips([]);
    void api.getClips(pid,c.signal).then(result=>{if(!c.signal.aborted&&token===epoch.current)setClips(result)}).catch(e=>{if(!c.signal.aborted&&token===epoch.current)setError(e.message)});
    return()=>c.abort();
  },[pid,account?.creative_owner_id]);
  async function signIn(e:React.FormEvent){
    e.preventDefault();authBusy.current=true;sessionCheck.current++;setBusy(true);setError('');
    try{
      if(join) await api.register(email,password);
      await api.login(email,password);setPassword('');await verify(true);
    }catch(e){setError((e as Error).message)}finally{authBusy.current=false;setBusy(false)}
  }
  async function signOut(){
    authBusy.current=true;sessionCheck.current++;setBusy(true);setError('');current(null);
    try{await api.logout()}
    catch(e){setError((e as Error).message);await verify(true)}finally{authBusy.current=false;setBusy(false)}
  }
  async function upload(e:React.FormEvent){
    e.preventDefault();if(!file)return;setBusy(true);setError('');
    const token=epoch.current;
    try{
      const form=new FormData();form.set('video',file);
      const result=await api.request<{id:string}>('/local-studio/upload',{method:'POST',body:form});
      if(token===epoch.current){if(!safeId(result.id))throw Error('Import response could not be verified.');setFile(null);setPid('');}
    }catch(e){if(token===epoch.current)setError((e as Error).message)}finally{setBusy(false)}
  }
  if(editing!==null&&pid&&account&&caps)return <Workspace projectId={pid} initialClipIndex={editing} caps={caps} account={account} onBack={()=>setEditing(null)} localBrowser/>;
  return <main className="lb-shell">
    <header className="lb-header"><div><strong>CLIPEX</strong><span> / Local Browser Studio</span></div><div className="lb-status">● This computer</div>{account&&<button disabled={busy} onClick={signOut}>Sign out</button>}</header>
    <div className="lb-body">
      <h1>Edit footage on your own PC.</h1>
      <p className="lb-lead">Your installed local engine handles imports, editing and exports. Keep it running while working here. This browser workspace does not connect social accounts, AI providers or cloud storage.</p>
      <p className="lb-lead">Only use files you own or have permission to edit. The manual-import workspace opens the first 120 seconds for editing and preserves the complete original on this computer.</p>
      {error&&<p role="alert" className="lb-error">{error}</p>}
      {checking?<p role="status">Checking your local account…</p>:!account?<form className="lb-card" onSubmit={signIn}>
        <h2>{join?'Create a local PC account':'Sign in to this PC'}</h2>
        <p>Use your existing local CLIPEX account, or create one for this computer. This is not a cloud Google login.</p>
        <label>Email <input aria-label="Local account email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
        <label>Password <input aria-label="Local account password" type="password" autoComplete={join?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} required/></label>
        <button type="submit" disabled={busy}>{join?'Create account & sign in':'Sign in'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={()=>setJoin(!join)}>{join?'Use an existing account':'Create local account'}</button>
      </form>:<>
        <form className="lb-card" onSubmit={upload}>
          <h2>Import video from this computer</h2>
          <p>Manual editing, no internet downloader or automatic cloud transcription.</p>
          <input type="file" accept="video/mp4,video/quicktime,video/x-matroska,video/webm,.avi,.m4v" aria-label="Choose local video" onChange={e=>setFile(e.currentTarget.files?.[0]||null)} required/>
          <button type="submit" disabled={busy||!file}>{busy?'Preparing…':'Prepare local video'}</button>
        </form>
        <section className="lb-card">
          <h2>My local projects</h2>
          {!caps && <p role="status">{readinessError||'Checking local editing tools…'}{readinessError&&<button type="button" className="secondary" onClick={()=>retryReadiness(n=>n+1)}>Retry readiness</button>}</p>}
          {!projects.length&&<p>No clips yet. Import a local video.</p>}
          {projects.map(p=><article key={p.id} className="lb-project"><div><strong>{p.title||p.query||'Local video'}</strong><p>{p.status}</p></div><button disabled={p.status!=='complete'||!caps} onClick={()=>{setError('');setPid(p.id)}}>Open clips</button></article>)}
        </section>
        {pid&&<section className="lb-card"><h2>Clips</h2>{clips.map((c,i)=><article key={i} className="lb-project"><div><strong>{c.title||'Clip '+(i+1)}</strong><p>{Math.round((c.end-c.start)*10)/10}s</p></div><button onClick={()=>setEditing(i+1)} disabled={!caps}>Edit clip</button></article>)}</section>}
      </>}
    </div>
  </main>
}
createRoot(document.getElementById('root')!).render(<StudioBrowser/>);
