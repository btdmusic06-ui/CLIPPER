import { useEffect, useRef, useState } from 'react';
import { Cable, Copy, ShieldCheck } from 'lucide-react';
import type { ReviewStatus } from '../../../shared/assistantReview';
import { listProjects, getClips, exportZip, downloadBlob } from '../lib/api';
import type { ProjectSummary } from '../lib/types';
import { assistantConfig, REVIEW_CLIENTS, type ReviewClient } from '../../../shared/assistantConfig';

const button='rounded-lg border border-white/15 px-3 py-2 text-sm disabled:opacity-40';
export function AssistantReviewPanel() {
  const bridge=window.clipper?.assistantReview;
  const [shown,open]=useState(false),[projects,setProjects]=useState<ProjectSummary[]>([]),[pid,choose]=useState('');
  const [state,setState]=useState<ReviewStatus>({active:false}),[client,setClient]=useState<ReviewClient>('Claude Code');
  const [msg,note]=useState(''),[busy,lock]=useState(false),[count,setCount]=useState(0);
  const version=useRef(0), locked=useRef(false);
  useEffect(()=>{if(!shown || !bridge)return; let live=true;
    void listProjects().then(p=>{if(live)setProjects(p);}).catch(()=>{if(live)note('Could not load projects for this account.');});
    let polling=false;
    const t=setInterval(()=>{if(polling)return;polling=true;
      void bridge.status().then(s=>{if(live)setState(s);}).catch(()=>{if(live)setState({active:false});}).finally(()=>{polling=false;});
    },900);
    return ()=>{live=false;version.current++;clearInterval(t);void bridge.stop().catch(()=>{});};
  },[shown,bridge]);
  async function run(f: (ticket:number)=>Promise<void>) {
    if(locked.current)return;locked.current=true;lock(true);note('');const ticket=version.current;
    try{await f(ticket);}catch(e){if(version.current===ticket)note(e instanceof Error?e.message:'Could not finish the action.');}
    finally{locked.current=false;lock(false);}
  }
  const config=state.launcher && assistantConfig(client,state.launcher);
  if(!bridge)return null;
  return <section className="rounded-2xl border border-teal-400/25 bg-layer-1 p-6 space-y-4">
    <div className="flex items-center justify-between gap-2"><div><p className="text-xs uppercase tracking-widest text-teal-300">Desktop · private session</p>
    <h3 className="mt-1 flex items-center gap-2 text-lg font-semibold"><Cable size={18}/> Connect an AI assistant</h3></div>
    <button className={button} onClick={()=>{if(shown){version.current++;setState({active:false});note('');}open(!shown);}}>{shown?'Close review':'Set up'}</button></div>
    <p className="text-sm text-zinc-400">Ask your assistant to rank clips or suggest an export. Choose one timeline; nothing is shared by default.</p>
    {shown&&<div className="space-y-4 border-t border-white/10 pt-4">
      {!state.active?<><label className="block text-sm">Project to review<select className="mt-2 block w-full rounded-lg bg-zinc-900 p-2" value={pid} disabled={busy} onChange={e=>choose(e.target.value)}>
        <option value="">Choose one of your projects</option>{projects.map((p,i)=><option key={p.id} value={p.id}>{p.title||'Project '+(i+1)}</option>)}</select></label>
        <p className="text-xs text-zinc-400">Only clip numbers, times and existing scores are shared (up to 60). No frames, names, transcript, credentials or other projects. Your assistant may send the summary to its AI provider. Exports need your approval here.</p>
        <button className={button} disabled={!pid||busy} onClick={()=>void run(async ticket=>{
          const clips=await getClips(pid);if(ticket!==version.current)return;const data=clips.slice(0,60).map((c,i)=>({clip:i+1,start:c.start,end:c.end,score:Number.isFinite(c.score)?c.score!:null}));
          if(!data.length)throw Error('Generate clips for this project first.');setCount(data.length);
          const s=await bridge.start(data);if(ticket===version.current)setState(s);else await bridge.stop();
        })}>Open 15-minute review</button></>:<>
        <div className="flex items-center justify-between gap-2"><span className="text-sm text-teal-300"><ShieldCheck size={15} className="inline"/> {state.connected?'Assistant paired':'Waiting for pairing'} · {count} clips</span>
        <button className={button} onClick={()=>{version.current++;void bridge.stop().then(()=>{setState({active:false});note('Review ended. The old connection cannot reconnect.');}).catch(()=>note('Close this panel to end access.'));}}>End access</button></div>
        <p className="text-xs text-zinc-400">Keep this panel open. Each session has a new setup and expires after 15 minutes. Ending a share stops future reads; it cannot erase information already seen by your assistant.</p>
        {config&&<><label className="block text-sm">Your assistant<select className="ml-3 rounded bg-zinc-900 p-2" value={client} onChange={e=>setClient(e.target.value as ReviewClient)}>{REVIEW_CLIENTS.map(c=><option key={c}>{c}</option>)}</select></label>
        <p className="text-xs text-zinc-400">{config.hint} CLIPEX does not edit your settings.</p>
        <pre className="max-h-40 overflow-auto rounded-lg bg-black/40 p-3 text-xs select-text">{config.snippet}</pre>
        <button className={button} onClick={()=>void run(async()=>{await navigator.clipboard.writeText(config.snippet);note('Setup copied. No credentials were included.');})}><Copy size={14} className="inline"/> Copy setup</button></>}
        {!state.connected&&<p className="text-sm">In your assistant, ask: “Run review_status and show me the pairing code.”</p>}
        {state.pairCode&&<div className="space-y-2 rounded-lg border border-amber-400/30 p-3 text-sm">Only pair if your assistant shows <strong>{state.pairCode}</strong>.
          <div className="flex gap-2">{[true,false].map(yes=><button key={String(yes)} className={button} onClick={()=>void run(async()=>setState(await bridge.pair(state.pairCode!,yes)))}>{yes?'Codes match · pair':'Reject'}</button>)}</div></div>}
        {state.connected&&<p className="text-sm">Try “Rank the clips by score,” “Give me a cut list,” or “Request an export of clips 1 and 2.”</p>}
        {state.request&&<div className="space-y-2 rounded-lg border border-amber-400/30 p-3 text-sm">Save MP4 clips {state.request.clips.join(', ')} in a local ZIP? No media goes to the assistant.
          <div className="flex gap-2">{[true,false].map(yes=><button key={String(yes)} className={button} disabled={busy} onClick={()=>void run(async ticket=>{
            const choice=await bridge.decide(state.request!.id,yes);if(choice && ticket===version.current){
              const archive=await exportZip(pid,choice.clips);if(ticket===version.current){downloadBlob(archive,'clipex-selected-clips.zip');note('Your ZIP download has started.');}
            }else if(!yes)note('Export declined.');
          })}>{yes?'Approve & save ZIP':'Decline'}</button>)}</div></div>}
      </>}
      {msg&&<p role="status" className="text-sm text-amber-200">{msg}</p>}
    </div>}
  </section>;
}
