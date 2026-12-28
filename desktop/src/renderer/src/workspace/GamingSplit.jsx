import React, { useEffect, useRef, useState } from 'react';
import { Button, useStudio } from './ui';
import { gamingFramePath, validGamingLayout, verifyFramingOwner, gamingSelectionKey } from './framingTake.mjs';
import * as api from '../lib/api';

// Pointer coordinates describe the real full-frame still, not the existing
// cropped editor player. Never infer a face or copy a crop from tracking data.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = v => Math.round(v * 10000) / 10000;
function rectFrom(a, b) {
  return {x:rnd(Math.min(a.x,b.x)), y:rnd(Math.min(a.y,b.y)), w:rnd(Math.abs(a.x-b.x)), h:rnd(Math.abs(a.y-b.y))};
}

export default function GamingSplit({ c }) {
  const { session, saveFramingTake, framingPending } = useStudio();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="subtle full" disabled={framingPending} onClick={() => setOpen(v => !v)}>{open ? 'Close Gaming Split' : 'Gaming Split · facecam + gameplay'}</Button>
      {open && <GamingRegions key={gamingSelectionKey(session, c)} c={c} session={session}
        saving={framingPending} save={layout => saveFramingTake(c, 'gaming_split', layout)} />}
    </>
  );
}

function GamingRegions({ c, session, saving, save }) {
  const [facecam, setFacecam] = useState(null), [gameplay, setGameplay] = useState(null);
  const [which, setWhich] = useState('facecam'), [share, setShare] = useState(.35);
  const [raw, setRaw] = useState(''), [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const [clock, setClock] = useState(0), [loadedClock, setLoadedClock] = useState(null);
  const [proof, setProof] = useState(''), [composedReady,setComposedReady] = useState(false);
  const [dragRect, setDragRect] = useState(null);
  const dragging = useRef(null), active = useRef(null), rawUrl = useRef(''), previewUrl = useRef('');
  const [loaded, setLoaded] = useState(false);
  const layout = {facecam, gameplay, facecam_share: share};
  const layoutKey = JSON.stringify(layout);
  const valid = validGamingLayout(layout);
  const within = Number.isFinite(clock) && clock >= 0 && clock < c.span;
  const exactPreview = !!preview && proof === layoutKey && loadedClock === clock;
  useEffect(() => () => {
    const controller=active.current; active.current=null; controller?.abort();
    if (rawUrl.current) URL.revokeObjectURL(rawUrl.current);
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);
  const setRect = (target, value) => {
    (target === 'facecam' ? setFacecam : setGameplay)(value);
    setProof('');
  };
  function point(e) {
    const box = e.currentTarget.getBoundingClientRect();
    return {x:clamp((e.clientX-box.left)/box.width,0,1),y:clamp((e.clientY-box.top)/box.height,0,1)};
  }
  function begin(e) {
    if (!loaded || busy || saving || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = {start:point(e), which, id:e.pointerId};
    setDragRect(null);
  }
  function move(e) {
    const d = dragging.current;
    if (d?.id === e.pointerId) setDragRect(rectFrom(d.start,point(e)));
  }
  function end(e) {
    const d = dragging.current;
    if (d?.id !== e.pointerId) return;
    dragging.current = null;
    setDragRect(null);
    const box = rectFrom(d.start,point(e));
    if (box.w < .03 || box.h < .03) {
      setError('Draw a rectangle at least 3% of the frame in both directions.');
      return;
    }
    setRect(d.which,box);
    setError('');
    if (d.which === 'facecam' && !gameplay) setWhich('gameplay');
  }
  async function frame(composed) {
    if (!within || (composed && (!valid || raw === '' || loadedClock !== clock))) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(composed ? 'Rendering layout…' : 'Reading original frame…'); setError('');
    setProof('');setComposedReady(false);
    const timeout = setTimeout(() => controller.abort(), 28000);
    try {
      await verifyFramingOwner(api,session,controller.signal);
      const path = gamingFramePath(session,c,clock,composed ? layout : null);
      const response = await fetch(path,{credentials:'include',cache:'no-store',signal:controller.signal});
      if (!response.ok || !(response.headers.get('content-type')||'').includes('image/png')) {
        const detail = await response.json().catch(() => null);
        throw Error(typeof detail?.detail === 'string' ? detail.detail : 'Could not load a private source frame.');
      }
      const blob = await response.blob();
      if (!blob.size || blob.size > 3*1024*1024) throw Error('Unexpected layout preview size.');
      await verifyFramingOwner(api,session,controller.signal);
      if (active.current !== controller || controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      if (composed) {
        if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
        previewUrl.current=url;setPreview(url);setProof(layoutKey);
      } else {
        if (rawUrl.current) URL.revokeObjectURL(rawUrl.current);
        rawUrl.current=url;setLoaded(false);setRaw(url);setLoadedClock(clock);
      }
    } catch (e) {
      if (active.current !== controller) return;
      // Do not retain earlier account media or stale proof after a failed auth
      // or a timeout. The user can retry with the next verified frame.
      for (const ref of [rawUrl,previewUrl]) {
        if (ref.current) URL.revokeObjectURL(ref.current);
        ref.current='';
      }
      setRaw('');setPreview('');setProof('');setLoaded(false);setLoadedClock(null);
      setError(controller.signal.aborted ? 'Frame request timed out. Try again.' : e.message);
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) {active.current=null;setBusy('');}
    }
  }
  async function saveVerified() {
    const ok=await save(layout);
    if (ok) return;
    for (const ref of [rawUrl,previewUrl]) {
      if (ref.current) URL.revokeObjectURL(ref.current);
      ref.current='';
    }
    setRaw('');setPreview('');setProof('');setLoaded(false);setLoadedClock(null);
  }
  const clockMax = Math.max(0,c.span-.04);
  const changedClock = loadedClock !== clock;
  return (
    <section className="gaming-split" aria-label="Gaming Split">
      <p className="note">Select two non-overlapping parts of the original recording. Facecam goes on top; gameplay below. This is manual framing, not face detection.</p>
      <label className="gaming-clock">Frame within this trim (seconds)
        <input aria-label="Gaming preview time" type="number" min="0" max={clockMax} step=".1" value={Number.isFinite(clock)?clock:''}
          disabled={!!busy||saving} onChange={e=>{setClock(e.target.valueAsNumber);setProof('');}} />
      </label>
      <Button className="subtle full" disabled={!within||!!busy||saving} onClick={()=>frame(false)}>{busy && !raw ? busy : 'Load original frame'}</Button>
      {raw && (
        <>
          <div className="row gap8">
            <Button className="grow subtle" active={which==='facecam'} aria-pressed={which==='facecam'} onClick={()=>setWhich('facecam')}>1. Facecam</Button>
            <Button className="grow subtle" active={which==='gameplay'} aria-pressed={which==='gameplay'} onClick={()=>setWhich('gameplay')}>2. Gameplay</Button>
          </div>
          <div className="gaming-source" aria-label="Draw source regions" onPointerDown={begin} onPointerMove={move}
            onPointerUp={end} onPointerCancel={()=>{dragging.current=null;setDragRect(null);}}>
            <img src={raw} alt="Full original source frame for region selection" draggable="false" onLoad={()=>setLoaded(true)}
              onError={()=>{setLoaded(false);setProof('');setError('Could not decode the original frame. Retry.');}} />
            {[['facecam',facecam],['gameplay',gameplay],['drag',dragRect]].map(([name, r]) => r && ['x','y','w','h'].every(k=>Number.isFinite(r[k])) && (
              <span className={'gaming-rect '+name} key={name}
                style={{left:r.x*100+'%',top:r.y*100+'%',width:r.w*100+'%',height:r.h*100+'%'}}>{name==='drag'?'':name}</span>
            ))}
          </div>
          {changedClock && <p className="note">Load the new frame time before previewing or saving.</p>}
          <fieldset className="gaming-numbers" disabled={!!busy||saving}>
            <legend>Selected {which} region (%)</legend>
            {['x','y','w','h'].map(key=>{
              const r=which==='facecam'?facecam:gameplay;
              return <label key={key}>{({x:'Left',y:'Top',w:'Width',h:'Height'})[key]}
                <input aria-label={which+' '+key+' percent'} type="number" min={key==='w'||key==='h'?3:0} max="100" step="1"
                  value={r && Number.isFinite(r[key]) ? Math.round(r[key]*10000)/100 : ''}
                  onChange={e=>setRect(which,{...(r||{x:0,y:0,w:.25,h:.25}),[key]:e.target.valueAsNumber/100})}/>
              </label>;
            })}
          </fieldset>
          <label className="gaming-clock">Facecam height: {Math.round(share*100)}%
            <input aria-label="Facecam panel height" type="range" min="20" max="65" step="1" value={Math.round(share*100)}
              disabled={!!busy||saving} onChange={e=>{setShare(Number(e.target.value)/100);setProof('');}}/>
          </label>
          <p className="note">Both selected regions fit without stretching or cutting off their edges; any remaining space is black. The source audio and normal caption policy are retained in the saved MP4. Baked text outside the selected regions is cropped; timeline layers stay in your draft.</p>
          {!valid && <p className="note">Draw two valid, separate regions (minimum 3% width and height).</p>}
          <Button className="subtle full" disabled={!valid||!loaded||changedClock||!!busy||saving} onClick={()=>frame(true)}>{busy&&raw ? busy : 'Render exact layout preview'}</Button>
          {exactPreview && <div className="gaming-result">
            <img src={preview} alt="FFmpeg layout preview: facecam above gameplay" onLoad={()=>setComposedReady(true)} onError={()=>{setProof('');setError('Preview could not be decoded. Retry.');}} />
            <p className="note">Layout preview, same FFmpeg crop and panel sizes as export. Captions and audio are applied on Save.</p>
          </div>}
          <Button className="primary full" disabled={!valid||!exactPreview||!composedReady||!!busy||saving} onClick={saveVerified}>{saving?'Saving Gaming Split…':'Save Gaming Split revision'}</Button>
        </>
      )}
      {error && <p role="alert" className="note gaming-error">{error}</p>}
    </section>
  );
}
