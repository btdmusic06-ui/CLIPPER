'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Smartphone, X } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { fetchSession } from '../lib/authClient';
import { cancelQr, fetchQrCapability, isQrOrigin, pollQr, publicChallenge, QrRequestError, startQr, type Challenge, type DisplayChallenge, type QrCapability } from '../lib/qrSignIn';
type Phase = 'starting'|'pending'|'expired'|'denied'|'cancelled'|'consumed'|'error'|'signed_in';
function LocalQr({value}:{value:string}) {
  const {size,path}=useMemo(()=>{
    const qr=qrcode(0,'M'); qr.addData(value,'Byte'); qr.make();
    const count=qr.getModuleCount(); const commands:string[]=[];
    for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(qr.isDark(y,x))commands.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z');
    return {size:count+8,path:commands.join('')};
  },[value]);
  const pixelSize=Math.floor(224/size)*size;
  return <svg data-testid="phone-qr-svg" data-qr-value={value} role="img" aria-label="Scan this one-time CLIPEX sign-in QR code with your phone camera"
    viewBox={'0 0 '+size+' '+size} width={pixelSize} height={pixelSize} className="mx-auto block h-auto max-w-full bg-white" shapeRendering="crispEdges">
    <rect width={size} height={size} fill="white"/><path d={path} fill="#000"/>
  </svg>;
}
const messages:Partial<Record<Phase,string>>={
  expired:'This code expired. Start a new sign-in to try again.',
  denied:'The phone declined this sign-in. Your browser was not signed in.',
  cancelled:'This sign-in was cancelled.',
  consumed:'This code has already been used. Start a new sign-in if you still need access.',
  error:'Phone sign-in could not be completed. Try a new code or use email or another sign-in method.',
};
export function PhoneQrSignIn({onSignedIn}:{onSignedIn:()=>Promise<void>|void}) {
  const [capability,setCapability]=useState<QrCapability|null>(null);
  const [open,setOpen]=useState(false);
  const [phase,setPhase]=useState<Phase>('starting');
  const [display,setDisplay]=useState<DisplayChallenge|null>(null);
  const [status,setStatus]=useState('');
  const [now,setNow]=useState(()=>Date.now());
  const trigger=useRef<HTMLButtonElement>(null), dialog=useRef<HTMLDialogElement>(null);
  // Only this ephemeral ref holds the redeem proof, never storage, URLs, markup, logs or QR.
  const active=useRef<Challenge|null>(null), generation=useRef(0);
  const pendingRequest=useRef<AbortController|null>(null);
  const pollTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const callback=useRef(onSignedIn); callback.current=onSignedIn;
  function stopTimer(){if(pollTimer.current!==null)clearTimeout(pollTimer.current);pollTimer.current=null;}
  function stopAttempt(cancel:boolean,keepalive=false){
    generation.current++;stopTimer();pendingRequest.current?.abort();pendingRequest.current=null;
    const previous=active.current;active.current=null;
    if(cancel&&previous)void cancelQr(previous.pair_id,previous.proof,keepalive).catch(()=>undefined);
  }
  function terminal(next:Phase,message=''){stopAttempt(false);setDisplay(null);setPhase(next);setStatus(message);}
  useEffect(()=>{
    if (!isQrOrigin(window.location.origin)) return;
    const controller=new AbortController();
    void fetchQrCapability(controller.signal).then(value=>{if(!controller.signal.aborted&&value.available)setCapability(value);}).catch(()=>undefined);
    const onPageHide=()=>stopAttempt(true,true);window.addEventListener('pagehide',onPageHide);
    return()=>{controller.abort();window.removeEventListener('pagehide',onPageHide);stopAttempt(true,true);};
  },[]);
  useEffect(()=>{
    if(!open)return;
    const element=dialog.current;if(element&&!element.open)element.showModal();
    const timer=window.setInterval(()=>{
      const currentTime=Date.now();setNow(currentTime);
      if(active.current&&currentTime>=active.current.expires_at*1000)terminal('expired');
    },500);
    return()=>{clearInterval(timer);if(element?.open)element.close();trigger.current?.focus();};
  },[open]);
  async function poll(epoch:number,interval:number){
    const challenge=active.current;
    if(generation.current!==epoch||!challenge)return;
    if(Date.now()>=challenge.expires_at*1000){terminal('expired');return;}
    const controller=new AbortController();pendingRequest.current=controller;
    try{
      const result=await pollQr(challenge.pair_id,challenge.proof,controller.signal);
      if(generation.current!==epoch||controller.signal.aborted)return;
      if(result==='signed_in'){
        active.current=null;stopTimer();
        const session=await fetchSession();
        if(generation.current!==epoch||controller.signal.aborted)return;
        if(!session.authenticated||!session.account){terminal('error','The phone approved, but the browser session could not be verified. Use regular sign-in or try a fresh code.');return;}
        terminal('signed_in');
        try{await callback.current();}catch{setStatus('Signed in, but this page could not refresh. Close this message and reload CLIPEX.');}
        return;
      }
      if(result!=='pending'&&result!=='approved'){terminal(result);return;}
      setStatus(result==='approved'?'Approved. Finishing sign-in…':'Waiting for you to approve on your phone…');
    }catch(error){
      if(generation.current!==epoch||controller.signal.aborted)return;
      if(error instanceof QrRequestError&&error.status===404){terminal('expired');return;}
      if(error instanceof QrRequestError&&(error.status===401||error.status===403)){terminal('error');return;}
      setStatus('Connection interrupted. Retrying while this code is valid…');interval=Math.max(interval,5);
    }finally{if(pendingRequest.current===controller)pendingRequest.current=null;}
    if(generation.current===epoch&&active.current)pollTimer.current=setTimeout(()=>void poll(epoch,interval),interval*1000);
  }
  async function begin(){
    if(!capability?.available)return;
    stopAttempt(true);const epoch=generation.current;setDisplay(null);setPhase('starting');setStatus('');setNow(Date.now());
    const controller=new AbortController();pendingRequest.current=controller;
    try{
      const challenge=await startQr(controller.signal);
      if(generation.current!==epoch||controller.signal.aborted){void cancelQr(challenge.pair_id,challenge.proof,true).catch(()=>undefined);return;}
      active.current=challenge;setDisplay(publicChallenge(challenge));setNow(Date.now());setPhase('pending');setStatus('Waiting for you to approve on your phone…');
      pollTimer.current=setTimeout(()=>void poll(epoch,capability.poll_interval_seconds),capability.poll_interval_seconds*1000);
    }catch(error){
      if(generation.current===epoch&&!controller.signal.aborted)terminal('error',error instanceof QrRequestError&&error.status===429?'Too many attempts. Wait a little before requesting a fresh code.':'');
    }finally{if(pendingRequest.current===controller)pendingRequest.current=null;}
  }
  function close(){stopAttempt(true,true);setDisplay(null);setOpen(false);}
  if(!capability?.available)return null;
  const seconds=display?Math.max(0,Math.ceil((display.expires_at*1000-now)/1000)):0;
  const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  return <>
    <button ref={trigger} type="button" data-testid="phone-signin-open" onClick={()=>{setOpen(true);void begin();}}
      className="flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-sky-300/30 bg-slate-950/85 px-4 py-2.5 text-sm font-medium text-slate-100 shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">
      <Smartphone className="h-4 w-4 text-sky-300" aria-hidden="true"/> Continue with phone
    </button>
    {open&&<dialog ref={dialog} data-testid="phone-qr-dialog" aria-labelledby="phone-qr-title" aria-describedby="phone-qr-help"
      onCancel={event=>{event.preventDefault();close();}} className="fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,28rem)] overflow-y-auto rounded-3xl border border-slate-700 bg-[#111724] p-0 text-slate-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm">
      <div className="flex items-start justify-between gap-3 border-b border-slate-700/70 px-5 py-4">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-sky-300/20 bg-sky-400/10 text-sky-300"><Smartphone className="h-5 w-5" aria-hidden="true"/></div><div><h2 id="phone-qr-title" className="text-base font-semibold">Sign in with your phone</h2><p className="text-xs text-slate-400">CLIPEX secure browser sign-in</p></div></div>
        <button type="button" aria-label="Close phone sign-in" onClick={close} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"><X className="h-5 w-5" aria-hidden="true"/></button>
      </div>
      <div className="space-y-4 p-5">
        <p id="phone-qr-help" className="text-sm leading-relaxed text-slate-300">Scan with your phone camera, sign in on your phone, then enter the code shown here and explicitly approve this browser.</p>
        {phase==='starting'?<div className="grid min-h-40 place-items-center rounded-2xl border border-slate-700/70 bg-black/20 text-sm text-slate-300"><span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>Creating a one-time code…</span></div>
        :phase==='pending'&&display?<><div className="mx-auto rounded-2xl bg-white p-3 shadow-lg w-full max-w-[248px]"><LocalQr value={display.approve_url}/></div>
          <div className="rounded-2xl border border-sky-300/20 bg-sky-300/5 p-3 text-center"><p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Enter this code on your phone</p>
          <p data-testid="qr-pair-code" aria-label={'Verification code '+display.code.split('').join(' ')} className="mt-1 font-mono text-3xl font-semibold tracking-[0.18em] text-sky-100">{display.code.slice(0,3)} {display.code.slice(3)}</p>
          <p className="mt-1 text-xs text-slate-400">Expires in <span data-testid="qr-countdown" className="font-mono text-slate-200">{clock}</span></p></div>
          <p role="status" data-testid="phone-qr-status" className="text-center text-xs text-slate-300">{status}</p></>
        :phase==='signed_in'?<div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center text-sm text-emerald-200" role="status"><CheckCircle2 className="mx-auto mb-2 h-6 w-6" aria-hidden="true"/>Signed in {status?'— '+status:'securely.'}</div>
        :<div role="status" data-testid="phone-qr-status" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{status||messages[phase]||'Phone sign-in is unavailable. Try a new code.'}</div>}
        <p className="rounded-xl border border-slate-700/70 bg-black/20 p-3 text-xs leading-relaxed text-slate-400">Only approve a sign-in you started on a computer you control. Never scan codes sent by another person or support.</p>
        <div className="flex justify-end gap-2"><button type="button" data-testid="phone-qr-cancel" onClick={close} className="min-h-11 rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">{phase==='signed_in'?'Done':'Cancel'}</button>
        {!['starting','pending','signed_in'].includes(phase)&&<button type="button" data-testid="phone-qr-retry" onClick={()=>void begin()} className="min-h-11 rounded-xl bg-sky-300 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">New code</button>}</div>
      </div>
    </dialog>}
  </>;
}

