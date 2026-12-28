/* Run with the desktop dependencies: node scripts/qa-phone-frame.cjs
   Optional CLIPEX_QA_TMPDIR selects scratch storage. The fixture is a silent,
   generated 160x90 VP8 color chart; no media, accounts or network are needed. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const desktop = path.resolve(__dirname, '..');
const scratch = fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR || os.tmpdir(), 'phone-frame-'));
const write = (name, data) => fs.writeFileSync(path.join(scratch, name), data);
const sample = fs.readFileSync(path.join(__dirname, 'fixtures', 'phone-frame.webm')).toString('base64');
const app = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {PhoneFrameCheck} from './src/renderer/src/components/PhoneFrameCheck';
const bytes=Uint8Array.from(atob('${sample}'), c=>c.charCodeAt(0));
const a=new File([bytes],'one.webm',{type:'video/webm'});
const b=new File([bytes],'two.webm',{type:'video/webm'});
const bad=new File(['not a movie'],'bad.webm',{type:'video/webm'});
const root=createRoot(document.getElementById('root'));
let submitted=0, issued=0, revoked=0;
const create=URL.createObjectURL.bind(URL), revoke=URL.revokeObjectURL.bind(URL);
URL.createObjectURL=(obj)=>{issued++; return create(obj)};
URL.revokeObjectURL=(s)=>{revoked++; return revoke(s)};
function render(file,mode='auto',style='karaoke') {
  root.render(<form onSubmit={e=>{e.preventDefault();submitted++}}><PhoneFrameCheck file={file} captionMode={mode} captionStyle={style}/></form>);
}
const wait=async(f)=>{for(let i=0;i<200;i++){if(f())return;await new Promise(r=>setTimeout(r,25))}throw Error('Timed out: '+String(f))};
const checks=[];
function ok(c,label){if(!c)throw Error(label);checks.push(label)}
const $=s=>document.querySelector(s), toggle=()=>$('.pfc-toggle').click();
window.run=async()=>{
  render(a);await wait(()=>$('.pfc-toggle'));ok(issued===0&&!$('video'),'no bytes opened until user asks');
  toggle();await wait(()=>Math.round($('video')?.duration)===2 && $('.pfc-caption'));
  const v=$('video');ok(v.videoWidth===160&&v.videoHeight===90&&v.muted&&v.src.startsWith('blob:'),'real silent local fixture decoded');
  const box=$('.pfc-frame').getBoundingClientRect();ok(Math.abs(box.width/box.height-9/16)<0.02,'vertical frame geometry');
  ok(getComputedStyle(v).objectFit==='cover'&&!!$('.pfc-guide'),'center crop and safe-area guide');
  ok(document.documentElement.scrollWidth<=window.innerWidth,'phone layout has no horizontal overflow');
  $('.pfc-settings input[type=checkbox]').click();await wait(()=>!$('.pfc-guide'));
  ok(!$('.pfc-guide'),'guide toggle works');
  $('.pfc-transport button').click();await wait(()=>v.currentTime>0.1);ok(!v.paused,'muted playback advances');
  $('.pfc-transport button').click();await wait(()=>v.paused);
  const slider=$('[aria-label="Preview position"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'1.2');
  slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}));
  await wait(()=>Math.abs(v.currentTime-1.2)<0.15);ok(true,'seek moves actual video');
  render(a,'source');await wait(()=>!$('.pfc-caption'));ok(!document.body.innerText.includes('Show sample caption'),'source-only mode never adds sample captions');
  render(a,'generate','clean');await wait(()=>$('.pfc-caption')&&document.body.innerText.includes('Clean'));ok(true,'selected style changes sample');
  [...document.querySelectorAll('label')].find(l=>l.textContent.includes('sample caption')).querySelector('input').click();
  await wait(()=>!$('.pfc-caption'));ok(true,'caption overlay can be hidden');
  render(b);await wait(()=>issued===2&&revoked===1&&Math.round($('video')?.duration)===2);ok(true,'replacing file releases old URL');
  render(bad);await wait(()=>$('.pfc-fallback'));ok($('.pfc-transport button').disabled,'unsupported file leaves clear recoverable notice');
  toggle();await wait(()=>revoked===issued);ok(submitted===0&&!$('video'),'closing releases URL and no control submits clipping form');
  return checks;
};
`;
require('esbuild').buildSync({stdin:{contents:app,resolveDir:desktop,sourcefile:'fixture.tsx',loader:'tsx'},
  bundle:true,jsx:'automatic',outfile:path.join(scratch,'fixture.js'),logLevel:'silent',define:{'process.env.NODE_ENV':'"production"'}});
write('index.html','<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; media-src blob:; connect-src \'none\'"><link rel="stylesheet" href="fixture.css"><div id=root></div><script src="fixture.js"></script>');
write('main.cjs',`
const {app,BrowserWindow,session}=require('electron'), path=require('node:path'),fs=require('node:fs');
app.setPath('userData',path.join(__dirname,'profile'));app.setPath('crashDumps',path.join(__dirname,'crashes'));
app.disableHardwareAcceleration();app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{
  let w,requests=0;
  try {
    session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>{requests++;cb({cancel:true})});
    w=new BrowserWindow({width:365,height:780,show:false,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    await w.loadFile(path.join(__dirname,'index.html'));
    const checks=await w.webContents.executeJavaScript('window.run()',true);
    if(requests!==0)throw Error('Unexpected network request');
    fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify({checks,requests}));app.exit(0);
  }catch(e){fs.writeFileSync(path.join(__dirname,'error.txt'),String(e.stack||e));app.exit(1)}
}).catch(()=>app.exit(1));`);
const env={...process.env}; delete env.ELECTRON_RUN_AS_NODE;
const child=spawnSync(require('electron'),[path.join(scratch,'main.cjs')],{cwd:scratch,env,encoding:'utf8',timeout:45000,windowsHide:true});
if(child.status!==0)throw Error((fs.existsSync(path.join(scratch,'error.txt'))?fs.readFileSync(path.join(scratch,'error.txt'),'utf8'):(child.error||child.stderr||'Electron QA failed'))+'; scratch: '+scratch);
console.log(fs.readFileSync(path.join(scratch,'result.json'),'utf8'));
