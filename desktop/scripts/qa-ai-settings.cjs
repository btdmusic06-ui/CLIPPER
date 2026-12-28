// Offline Chromium interaction test. No real accounts, secrets, models or external requests.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const desktop=path.resolve(__dirname,'..'), scratch=fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR||os.tmpdir(),'ai-settings-'));
const write=(k,v)=>fs.writeFileSync(path.join(scratch,k),v);
const app=`
import React from 'react';import {createRoot} from 'react-dom/client';import {AiSettings} from './src/renderer/src/views/AiSettings';
let current={highlights:'rules',captions:'whisper'}, fail=false, saves=0, visits=[];
const fake={status:async()=>({routes:current,social:{youtube:'none',tiktok:'attention'}}),picture:async()=>({available:false,engine:'SDXL-Turbo'}),save:async r=>{saves++;if(fail)throw Error();return current={...r}}};
const root=createRoot(document.getElementById('root'));
root.render(<AiSettings services={fake} caps={null} onNavigate={v=>visits.push(v)}/>);
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
const wait=async f=>{for(let i=0;i<200;i++){if(f())return;await new Promise(r=>setTimeout(r,15))}throw Error('Timeout '+f)};
const tests=[];function check(v,label){if(!v)throw Error(label);tests.push(label)}
window.run=async()=>{await wait(()=>document.body.textContent.includes('Using saved preferences'));
let [h,c]=document.querySelectorAll('select');const change=(select,v)=>{select.value=v;select.dispatchEvent(new Event('change',{bubbles:true}))};
check(h.value==='rules'&&c.value==='whisper'&&button('Save preferences').disabled,'confirmed account defaults');
change(h,'ollama');await wait(()=>!button('Save preferences').disabled);check(saves===0,'no write before explicit save');
change(c,'manual');await wait(()=>document.body.textContent.includes('manual editing'));button('Save preferences').click();
await wait(()=>document.body.textContent.includes('Saved for your next video import'));check(saves===1&&current.highlights==='ollama'&&current.captions==='manual','both choices persisted');
button('Refresh status').click();await wait(()=>document.body.textContent.includes('Using saved preferences'));check(h.value==='ollama'&&c.value==='manual','read-back reflects saved settings');
check(document.body.textContent.includes('Not linked')&&document.body.textContent.includes('Check connection'),'distinct social states');
check(document.body.textContent.includes('not ready on this PC'),'missing image runtime not shown as ready');
check(!document.querySelector('input,textarea')&&!localStorage.length,'no raw key input or renderer storage');
button('Open Faceless Studio').click();button('Manage connected accounts').click();check(visits.join(',')==='faceless,socials','working routes to picture and social tools');
fail=true;change(h,'rules');await wait(()=>!button('Save preferences').disabled);button('Save preferences').click();await wait(()=>document.body.textContent.includes('Not saved.'));
check(current.highlights==='ollama','failed write leaves prior selection active');check(document.documentElement.scrollWidth<=window.innerWidth,'phone-width layout fits');
return tests;};
`;
require('esbuild').buildSync({stdin:{contents:app,resolveDir:desktop,sourcefile:'fixture.tsx',loader:'tsx'},bundle:true,jsx:'automatic',outfile:path.join(scratch,'fixture.js'),logLevel:'silent',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_CLIPPER_API_URL':'""'}});
write('index.html',`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'"><style></style><link rel=stylesheet href=fixture.css><div id=root></div><script src=fixture.js></script>`);
write('main.cjs',`const {app,BrowserWindow,session}=require('electron'),fs=require('node:fs'),path=require('node:path');
app.setPath('userData',path.join(__dirname,'profile'));app.setPath('crashDumps',path.join(__dirname,'crashes'));app.disableHardwareAcceleration();app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{try{let net=0;session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{net++;cb({cancel:true})});const w=new BrowserWindow({width:365,height:780,show:false,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});await w.loadFile(path.join(__dirname,'index.html'));const checks=await w.webContents.executeJavaScript("Promise.resolve().then(()=>window.run()).catch(e=>({err:String(e),where:String(e.stack)}))",true);if(checks.err)throw Error(checks.err+' '+checks.where);if(net)throw Error('unexpected network request');fs.writeFileSync(path.join(__dirname,'report.json'),JSON.stringify({checks,net}));app.exit(0)}catch(e){fs.writeFileSync(path.join(__dirname,'error.txt'),String(e.stack));app.exit(1)}});`);
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const ret=spawnSync(require('electron'),[path.join(scratch,'main.cjs')],{cwd:scratch,env,encoding:'utf8',timeout:45000,windowsHide:true});
if(ret.status!==0)throw Error(fs.existsSync(path.join(scratch,'error.txt'))?fs.readFileSync(path.join(scratch,'error.txt'),'utf8'):String(ret.error||ret.stderr));console.log(fs.readFileSync(path.join(scratch,'report.json'),'utf8'));
