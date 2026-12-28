'use client';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MonitorSmartphone, ShieldCheck, XCircle } from 'lucide-react';
import { clearPairReturn, decidePhone, getPhoneRequest, isPairCode, isQrOrigin, QrRequestError, rememberPairReturn, type PairState, type PhonePending } from '../lib/qrSignIn';
type Screen='loading'|'login'|'restricted'|'error'|PairState;
export function PhonePairApproval({pairId}:{pairId:string}){
  const [screen,setScreen]=useState<Screen>('loading');
  const [pending,setPending]=useState<PhonePending|null>(null),[code,setCode]=useState('');
  const [now,setNow]=useState(()=>Date.now()),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const request=useRef<AbortController|null>(null),attempt=useRef(0),submitting=useRef(false);
  const pairPath='/pair/'+pairId;
  function finish(state:Screen,message=''){setPending(null);setCode('');setScreen(state);setNotice(message);}
  async function load(){
    if (!isQrOrigin(window.location.origin)) { finish('restricted'); return; }
    const epoch=++attempt.current;request.current?.abort();const controller=new AbortController();request.current=controller;
    setScreen('loading');setNotice('');setPending(null);setCode('');
    try{
      const result=await getPhoneRequest(pairId,controller.signal);
      if(epoch!==attempt.current||controller.signal.aborted)return;
      if(result.status!=='pending'){finish(result.status);return;}
      if(result.expires_at*1000<=Date.now()){finish('expired');return;}
      setPending(result);setNow(Date.now());setScreen('pending');
    }catch(error){
      if(epoch!==attempt.current||controller.signal.aborted)return;
      if(error instanceof QrRequestError&&error.status===401)finish('login');
      else if(error instanceof QrRequestError&&error.status===403)finish('restricted');
      else if(error instanceof QrRequestError&&(error.status===404||error.status===410))finish('expired');
      else finish('error');
    }finally{if(request.current===controller)request.current=null;}
  }
  useEffect(()=>{clearPairReturn();void load();return()=>{attempt.current++;request.current?.abort();};},[pairId]);
  useEffect(()=>{
    if(!pending)return;
    const timer=setInterval(()=>{const current=Date.now();setNow(current);if(current>=pending.expires_at*1000&&!submitting.current)finish('expired');},500);
    return()=>clearInterval(timer);
  },[pending]);
  async function act(decision:'approve'|'deny'){
    if(!pending||submitting.current||Date.now()>=pending.expires_at*1000){if(pending&&Date.now()>=pending.expires_at*1000)finish('expired');return;}
    if(decision==='approve'&&!isPairCode(code)){setNotice('Enter the six-digit code displayed on the computer you are signing in to.');return;}
    submitting.current=true;setBusy(true);setNotice('');const epoch=attempt.current;const controller=new AbortController();request.current=controller;
    try{
      const status=await decidePhone(pairId,pending.csrf,decision,code,controller.signal);
      if(epoch!==attempt.current||controller.signal.aborted)return;
      if(status==='pending'){setNotice('The request is still pending. Check the code and try again.');return;}
      finish(status);
    }catch(error){
      if(epoch!==attempt.current||controller.signal.aborted)return;
      if(error instanceof QrRequestError&&error.status===401)finish('login');
      else if(error instanceof QrRequestError&&(error.status===404||error.status===410))finish('expired');
      else if(error instanceof QrRequestError&&error.status===429)setNotice('Too many attempts. Return to your computer and start a fresh sign-in.');
      else if(error instanceof QrRequestError&&(error.status===409||error.status===423))void load();
      else if(decision==='approve'&&error instanceof QrRequestError&&[400,403,422].includes(error.status)){setCode('');setNotice('That code was not accepted. Compare the six digits on your computer, or return there and start a new sign-in.');}
      else setNotice('Could not send your response. Check your connection and try again.');
    }finally{if(request.current===controller)request.current=null;submitting.current=false;setBusy(false);}
  }
  const seconds=pending?Math.max(0,Math.ceil((pending.expires_at*1000-now)/1000)):0;
  const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  const success=screen==='approved'||screen==='consumed'||screen==='signed_in',refused=screen==='denied'||screen==='cancelled';
  const button='inline-flex min-h-12 items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed disabled:opacity-40';
  return <main className="grid min-h-screen place-items-center bg-[#080d18] px-4 py-8 text-slate-100">
    <section className="w-full max-w-[440px] rounded-3xl border border-slate-700/80 bg-[#111724] p-5 shadow-2xl sm:p-7" aria-labelledby="pair-title">
      <div className="mb-5 flex items-center gap-3"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-sky-300/20 bg-sky-400/10 text-sky-300"><MonitorSmartphone className="h-6 w-6" aria-hidden="true"/></div><div><p className="text-xs font-semibold tracking-widest text-sky-300">CLIPEX</p><h1 id="pair-title" className="text-xl font-semibold">Approve browser sign-in</h1></div></div>
      {screen==='loading'&&<p role="status" className="flex items-center gap-2 py-10 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>Checking this sign-in request…</p>}
      {screen==='login'&&<div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-300">Sign in to your CLIPEX account on this phone first. You will return here to review and approve the computer. Signing in alone does <strong>not</strong> approve another device.</p>
        <a href={'/login?next='+encodeURIComponent(pairPath)} data-testid="pair-login" onClick={()=>rememberPairReturn(pairPath)} className={button+' w-full bg-sky-300 text-slate-950 hover:bg-sky-200'}>Sign in on this phone</a>
        <p className="text-xs leading-relaxed text-slate-400">If your sign-in provider takes you to Studio, re-open the same QR code on this phone. No approval is automatic.</p>
      </div>}
      {screen==='pending'&&pending&&<form onSubmit={event=>{event.preventDefault();void act('approve');}} className="space-y-4">
        <div className="rounded-2xl border border-slate-700 bg-black/20 p-4"><p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Signed in as</p>
          {pending.account.display_name&&<p className="mt-1 break-words font-medium text-slate-100">{pending.account.display_name}</p>}
          <p data-testid="pair-account" className="break-all text-sm text-slate-200">{pending.account.email}</p>
          <p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-slate-400">Request from (reported device)</p>
          <p data-testid="pair-device" className="mt-1 break-words text-sm text-slate-100">{pending.device}</p>
          <p className="mt-2 text-xs text-slate-400">Expires in <span className="font-mono text-slate-200" data-testid="pair-countdown">{clock}</span></p>
        </div>
        <div className="flex gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-100"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>Only approve a sign-in you started on a computer you control. Never scan codes sent by another person or support.</div>
        <label className="block text-sm font-semibold" htmlFor="phone-pair-code">Verification code from your computer</label>
        <p className="-mt-2 text-xs text-slate-400">Enter the six digits displayed next to the QR on the computer you are signing in to.</p>
        <input id="phone-pair-code" data-testid="pair-code-input" value={code} type="text" inputMode="numeric" autoComplete="off" maxLength={6} pattern="[0-9]{6}" onChange={event=>{setCode(event.target.value.replace(/\D/g,'').slice(0,6));setNotice('');}} disabled={busy||seconds===0} placeholder="000000" className="w-full rounded-xl border border-slate-600 bg-slate-950/65 px-3 py-3 text-center font-mono text-2xl tracking-[0.3em] text-slate-50 placeholder:text-slate-600 focus:border-sky-300 focus:outline-none"/>
        {notice&&<p role="alert" data-testid="pair-notice" className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs text-amber-100">{notice}</p>}
        <button type="submit" data-testid="pair-approve" disabled={!isPairCode(code)||busy||seconds===0} className={button+' w-full bg-sky-300 text-slate-950 hover:bg-sky-200'}>{busy?'Sending response…':'Approve sign-in'}</button>
        <button type="button" data-testid="pair-deny" disabled={busy||seconds===0} onClick={()=>void act('deny')} className={button+' w-full border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'}>Deny request</button>
      </form>}
      {success&&<div role="status" data-testid="pair-result" className="space-y-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4"><CheckCircle2 className="h-7 w-7 text-emerald-300" aria-hidden="true"/><h2 className="font-semibold text-emerald-200">{screen==='approved'?'Sign-in approved':'Request completed'}</h2><p className="text-sm leading-relaxed text-slate-300">Return to the computer that displayed the QR code. You can close this page when it has finished signing in.</p></div>}
      {refused&&<div role="status" data-testid="pair-result" className="space-y-2 rounded-xl border border-slate-600 bg-black/20 p-4"><XCircle className="h-6 w-6 text-slate-300" aria-hidden="true"/><h2 className="font-semibold">{screen==='denied'?'Sign-in denied':'Request cancelled'}</h2><p className="text-sm text-slate-300">No sign-in was approved. If you need access, start a new request on your computer.</p></div>}
      {screen==='expired'&&<p role="status" data-testid="pair-result" className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-100">This sign-in code is no longer valid. Request a new QR code on your computer.</p>}
      {screen==='restricted'&&<p role="status" data-testid="pair-result" className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-100">Phone sign-in is unavailable for this account or request. Use the regular CLIPEX sign-in on your computer.</p>}
      {screen==='error'&&<div className="space-y-3"><p role="alert" className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-sm text-amber-100">Could not check this sign-in request. Verify the QR came from CLIPEX and try again.</p><button type="button" onClick={()=>void load()} className={button+' w-full border border-slate-600 text-slate-200 hover:bg-slate-800'}>Retry</button></div>}
      <a href="/" className="mt-6 block text-center text-xs text-slate-400 hover:text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">Back to CLIPEX</a>
    </section>
  </main>;
}

