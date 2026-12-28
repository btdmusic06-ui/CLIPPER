/* Synthetic-only actual React Music-step QA; hidden Electron, no player/device
   microphone, user media, network, provider calls, or installed app changes. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const desktop=path.resolve(__dirname,'..'),scratch=fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR||os.tmpdir(),'soundtrack-'));
const write=(k,v)=>fs.writeFileSync(path.join(scratch,k),v);
const fixture=String.raw`
import React from 'react';import {createRoot} from 'react-dom/client';import {FacelessView} from './src/renderer/src/views/FacelessView';
const queries=[];let submitted;
const opt={available:true,soundtrack_import_available:true,themes:[{id:'electric_cyber',label:'Electric',accent_hex:'#38BDF8'}],voices:[{id:'local:captions',label:'Timed captions'}],visual_modes:[{id:'ai_scenes',label:'AI scenes',available:false},{id:'owned_stills',label:'My own pictures',available:true}],caption_styles:['karaoke','clean','documentary-subtitles'],highlight_colors:[],aspect_ratios:[{id:'9:16'},{id:'1:1'},{id:'16:9'}]};
window.fetch=async(path,init)=>{
 queries.push(String(path));
 let o={};
 if(path==='/api/faceless/options')o=opt;
 else if(path==='/api/faceless/jobs')o={jobs:[]};
 else if(path==='/api/native/faceless/soundtrack-jobs'){submitted={body:init.body,redirect:init.redirect};o={id:'fixture',script:'demo',status:'complete',has_output:false}}
 else throw Error('Unexpected non-fixture request');
 return new Response(JSON.stringify(o),{headers:{'Content-Type':'application/json'}});
};
createRoot(document.querySelector('#root')).render(<FacelessView offline={false} onNotify={()=>{}}/>);
const $=s=>document.querySelector(s),btn=v=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===v);
const wait=async(f)=>{for(let i=0;i<200;i++){if(f())return;await new Promise(r=>setTimeout(r,25))}throw Error('Timed out: '+f)};
const checks=[];function check(v,k){if(!v)throw Error(k);checks.push(k)};
async function click(label){await wait(()=>btn(label));btn(label).click();await new Promise(r=>setTimeout(r,40));}
function choose(input,file){const d=new DataTransfer();d.items.add(file);input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}));}
function steadyDiagnostic(){
 const sr=24000,n=sr*2,b=new ArrayBuffer(44+n*2),v=new DataView(b);
 const tag=(i,s)=>[...s].forEach((ch,j)=>v.setUint8(i+j,ch.charCodeAt(0)));
 tag(0,'RIFF');v.setUint32(4,b.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n*2,true);
 for(let i=0;i<n;i++)v.setInt16(44+2*i,Math.round(6000*Math.sin(2*Math.PI*1370*i/sr)),true);
 return new File([b],'fixture.wav',{type:'audio/wav'});
}
async function picture(input){const c=document.createElement('canvas');c.width=48;c.height=62;const x=c.getContext('2d');x.fillStyle='#2378ab';x.fillRect(0,0,48,62);const blob=await new Promise(r=>c.toBlob(r));choose(input,new File([blob],'blue.png',{type:'image/png'}));}
const revoked=[];const revoke=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=u=>{revoked.push(u);revoke(u)};
window.run=async()=>{
 await wait(()=>queries.includes('/api/faceless/options'));
 await click('The Quiet Mistake');await click('3. Music');
 const input=$('#faceless-soundtrack');check(Boolean(input),'local soundtrack file input visible');
 choose(input,steadyDiagnostic());await wait(()=>$('audio[src^="blob:"]')?.duration>1.5);
 const original=$('audio[src^="blob:"]').src;check($('audio[src^="blob:"]').paused,'actual Blob audio metadata loads without autoplay');
 const volume=$('#soundtrack-volume');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(volume,'35');volume.dispatchEvent(new Event('input',{bubbles:true}));volume.dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>$('audio[src^="blob:"]').volume===.35);check(document.body.textContent.includes('Background volume: 35%'),'preview slider changes actual audio volume');
 const localSection=input.closest('section'),boxes=()=>[...localSection.querySelectorAll('input[type="checkbox"]')];check(boxes().length===2&&boxes()[0].checked&&!boxes()[1].checked,'ducking enabled, rights unconfirmed');
 await click('Remove soundtrack');await wait(()=>revoked.includes(original));check(!localSection.querySelector('audio'),'remove revokes preview Blob URL');
 choose(input,steadyDiagnostic());await wait(()=>localSection.querySelector('audio')&&boxes().length===2);check(!boxes()[1].checked,'new file requires renewed rights confirmation');
 boxes()[0].click();boxes()[1].click();await new Promise(r=>setTimeout(r,40));
 await click('6. Motion');[...document.querySelectorAll('button')].find(b=>b.textContent.includes('My own pictures')).click();await wait(()=>$('[aria-label="Picture for shot 4"]'));
 for(let i=1;i<=4;i++)await picture($('[aria-label="Picture for shot '+i+'"]'));
 await click('7. Finish');await wait(()=>!btn('Generate Faceless Video').disabled);check(document.body.textContent.includes('Imported soundtrack (35%)'),'finish shows selected soundtrack and volume');
 await click('Generate Faceless Video');await wait(()=>submitted);
 const body=JSON.parse(submitted.body.get('story')),audio=submitted.body.get('soundtrack');
 check(audio instanceof File&&audio.name==='fixture.wav'&&audio.size>44,'exact selected local File transferred at render only');
 check(body.soundtrack_rights===true&&body.soundtrack_volume===35&&body.soundtrack_ducking===false&&body.ambient_music===false,'submitted licensed file settings preserved');
 check(submitted.body.getAll('photos').length===4&&submitted.redirect==='error','local route receives selected shots and blocks redirects');
 check(queries.every(v=>v.startsWith('/api/faceless/')||v==='/api/native/faceless/soundtrack-jobs'),'no external/provider or song requests');
 return checks;
};
`;
require('esbuild').buildSync({stdin:{contents:fixture,loader:'tsx',resolveDir:desktop},bundle:true,jsx:'automatic',outfile:path.join(scratch,'fixture.js'),logLevel:'silent',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}','process.env.NEXT_PUBLIC_CLIPPER_API_URL':'"https://invalid-fixture.test"'}});
write('index.html','<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
write('main.cjs',String.raw`
const {app,BrowserWindow,session,protocol}=require('electron'),fs=require('fs'),p=require('path');
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
app.setPath('userData',p.join(__dirname,'profile'));app.setPath('crashDumps',p.join(__dirname,'crashes'));app.disableHardwareAcceleration();app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{try{
 let blocked=0;session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{blocked++;cb({cancel:true})});
 protocol.handle('app',req=>{const u=new URL(req.url),allowed={'/index.html':'text/html','/fixture.js':'text/javascript','/fixture.css':'text/css'};if(u.hostname!=='clipper'||!allowed[u.pathname])return new Response('',{status:404});let x=p.join(__dirname,u.pathname.slice(1));return new Response(fs.readFileSync(x),{headers:{'content-type':allowed[u.pathname]}})});
 const w=new BrowserWindow({width:980,height:850,show:false,webPreferences:{backgroundThrottling:false,contextIsolation:true,sandbox:true}});
 w.webContents.on('console-message',e=>fs.appendFileSync(p.join(__dirname,'console.txt'),String(e.message)+'\n'));
 await w.loadURL('app://clipper/index.html');
 const result=await w.webContents.executeJavaScript('window.run().catch(e=>({failure:String(e.stack||e)}))',true);
 if(result.failure)throw Error(result.failure);if(blocked)throw Error('External requests blocked: '+blocked);
 fs.writeFileSync(p.join(__dirname,'result.txt'),JSON.stringify(result));app.exit(0);
}catch(e){fs.writeFileSync(p.join(__dirname,'error.txt'),String(e.stack||e));app.exit(1)}});
`);
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const r=spawnSync(require('electron'),[path.join(scratch,'main.cjs')],{cwd:scratch,env,timeout:45000,windowsHide:true,encoding:'utf8'});
if(r.status!==0)throw Error((fs.existsSync(path.join(scratch,'error.txt'))?fs.readFileSync(path.join(scratch,'error.txt'),'utf8'):(r.error||r.stderr||'Electron failed'))+'; '+scratch);
console.log(fs.readFileSync(path.join(scratch,'result.txt'),'utf8'));
