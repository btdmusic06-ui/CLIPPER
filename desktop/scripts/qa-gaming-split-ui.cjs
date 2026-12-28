/* Hidden native Inspector click-through. Input images are original synthetic
   fixtures emitted by tests/test_gaming_split.py, no real user media or HTTP.
   CLIPEX_QA_GAMING_PROOF points at the backend gaming-proof.json. */
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const desktop=path.resolve(__dirname,'..'),scratch=fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR,'gaming-ui-'));
const write=(k,v)=>fs.writeFileSync(path.join(scratch,k),v);
const proof=JSON.parse(fs.readFileSync(process.env.CLIPEX_QA_GAMING_PROOF,'utf8'));
const pictures={raw:fs.readFileSync(proof.raw).toString('base64'),preview:fs.readFileSync(proof.preview).toString('base64')};
const fixture=`
import React from 'react';import {createRoot} from 'react-dom/client';
import {Editor} from './src/renderer/src/workspace/ui';
import {Inspector} from './src/renderer/src/workspace/Inspector';
import {Dialogs} from './src/renderer/src/workspace/Player';
import {useStudioState} from './src/renderer/src/workspace/studio';
import {clip} from './src/renderer/src/workspace/model.js';
const pictures=${JSON.stringify(pictures)};
const a={id:'source',name:'Original fixture',duration:10,width:320,height:128,kind:'video',src:'fixture.webm',remote:true};
const original=Object.assign(clip(a),{span:3,in:2});
const project={clips:[original],layers:[],hidden:{},locked:{},markers:[],groups:{},captions:{},ratio:'9:16',name:'Synthetic'};
const rev='a'.repeat(32),pid='b'.repeat(32),url='/projects/'+pid+'/edits/'+rev+'/download';
const account={creative_owner_id:'a'.repeat(64)};
const session={pid,index:1,source:{start:10,end:20,words:[],caption_mode:'generate'},assets:{source:a},initial:project,project,
 features:{source_framing_revision_v1:true,gaming_split_v1:true},aligned:true,clean:true,urls:new Set,blocked:true,key:null,presets:[],favorites:[],account,allowedResolutions:['1080p']};
const root=createRoot(document.getElementById('root'));
let requests=[],owner=account,frameRequests=[];
window.fetch=async(path,opt={})=>{
 const respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
 if(path==='/auth/session')return respond({authenticated:true,account:owner});
 if(path.startsWith('/projects/'+pid+'/clips/1/gaming-frame?')){
   const query=new URLSearchParams(path.split('?')[1]);frameRequests.push({offset:query.get('offset'),layout:query.has('layout')?JSON.parse(query.get('layout')):null});
   const bytes=Uint8Array.from(atob(pictures[query.has('layout')?'preview':'raw']),c=>c.charCodeAt(0));
   return new Response(bytes,{headers:{'content-type':'image/png'}});
 }
 if(path==='/projects/'+pid+'/clips/1/edits'&&opt.method==='POST'){
   requests.push(JSON.parse(opt.body));return respond({revision:rev,download:url});
 }
 throw Error('Unexpected request: '+path);
};
function Fixture(){const s=useStudioState(false,session,{});window.latest=s;return <Editor.Provider value={s}><Inspector/><Dialogs/><output>{s.message}</output></Editor.Provider>}
const wait=async(f)=>{for(let i=0;i<240;i++){if(f())return;await new Promise(r=>setTimeout(r,25))}throw Error('Timed out: '+f+' '+document.body.innerText)};
const button=txt=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===txt);
const $=s=>document.querySelector(s), checks=[];
const check=(v,k)=>{if(!v)throw Error(k);checks.push(k)};
async function click(txt){await wait(()=>button(txt));button(txt).click();await new Promise(r=>setTimeout(r,35))}
function selectRegion(x,y,w,h){
 const el=$('.gaming-source'),r=el.getBoundingClientRect();
 // Electron synthetic events cannot register OS pointer capture. The actual
 // handler and its coordinate conversion still run on the real DOM element.
 el.setPointerCapture=()=>{};
 for(const [type,px,py] of [['pointerdown',x,y],['pointermove',x+w,y+h],['pointerup',x+w,y+h]])
   el.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:r.left+px*r.width,clientY:r.top+py*r.height}));
}
const tick=()=>new Promise(r=>setTimeout(r,75));
window.run=async()=>{
 root.render(<Fixture/>);await click('Tracking');
 const open=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('Gaming Split')&&x.textContent.includes('facecam'));
 check(!!open,'Gaming Split is reachable from native Tracking inspector');open.click();
 await click('Load original frame');await wait(()=>$('.gaming-source img')?.naturalWidth>0);await tick();
 check(frameRequests[0].offset==='2'&&frameRequests[0].layout===null,'original source frame requested at exact trim clock');
 check(button('Render exact layout preview').disabled,'no assumed regions or automatic face detection');
 selectRegion(.05,.1,.3,.4);await tick();
 check($('.gaming-rect.facecam')!=null,'owner drew independent facecam rectangle');
 selectRegion(.45,.2,.5,.6);await tick();
 check($('.gaming-rect.gameplay')!=null,'owner drew independent gameplay rectangle');
 check(button('Save Gaming Split revision').disabled,'saved revision waits for actual layout preview');
 await click('Render exact layout preview');await wait(()=>$('.gaming-result img')?.naturalWidth===360);await tick();
 check(frameRequests[1].layout.facecam.x===.05&&frameRequests[1].layout.gameplay.x===.45&&frameRequests[1].layout.facecam_share===.35,
   'manual regions plus adjustable height sent to actual preview contract');
 check(!button('Save Gaming Split revision').disabled,'real decoded FFmpeg layout enables saving');
 // Revoke fixture identity and verify old raw/preview pixels disappear.
 owner={creative_owner_id:'f'.repeat(64)};await click('Load original frame');
 await wait(()=>document.querySelector('[role=alert]')?.textContent.includes('account changed'));
 check(!$('.gaming-source img')&&!$('.gaming-result img'),'account change clears all private frame previews');
 owner=account;await click('Load original frame');await wait(()=>$('.gaming-source img')?.naturalWidth>0);await tick();
 await click('Render exact layout preview');await wait(()=>$('.gaming-result img')?.naturalWidth===360);
 await wait(()=>!button('Save Gaming Split revision').disabled);
 await click('Save Gaming Split revision');await wait(()=>requests.length===1&&$('.asset-modal video'));
 check(requests[0].start===12&&requests[0].end===15&&requests[0].caption_mode==='generate'&&requests[0].reframe.mode==='gaming_split',
   'existing revision route received original trim and caption policy');
 check(JSON.stringify(requests[0].reframe.gaming)===JSON.stringify(frameRequests.at(-1).layout),'identical layout preview/export configuration');
 check($('.asset-modal video').getAttribute('src')===url&&$('.asset-modal a[download]').getAttribute('href')===url,'saved native preview and download use same MP4 endpoint');
 check(window.latest.project===project&&window.latest.project.clips.length===1,'original timeline unchanged');
 return checks;
};
`;
require('esbuild').buildSync({stdin:{contents:fixture,loader:'tsx',resolveDir:desktop},bundle:true,jsx:'automatic',outfile:path.join(scratch,'fixture.js'),logLevel:'silent',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}','process.env.NEXT_PUBLIC_CLIPPER_API_URL':'""'}});
write('style.css',fs.readFileSync(path.resolve(desktop,'..','web','public','workspace.css'),'utf8')+'\n'+fs.readFileSync(path.join(desktop,'src','renderer','src','workspace','gaming-split.css'),'utf8'));
write('index.html','<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src blob: data:; media-src blob:; connect-src \'none\'"><link rel="stylesheet" href="style.css"><div id="root"></div><script src="fixture.js"></script>');
write('main.cjs',`const {app,BrowserWindow,session}=require('electron'),fs=require('fs'),p=require('path');
app.setPath('userData',p.join(__dirname,'profile'));app.setPath('crashDumps',p.join(__dirname,'crashes'));
app.disableHardwareAcceleration();app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{try{let net=0;session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{net++;cb({cancel:true})});const w=new BrowserWindow({width:1100,height:850,show:false,webPreferences:{backgroundThrottling:false,contextIsolation:true,sandbox:true}});
await w.loadFile(p.join(__dirname,'index.html'));const result=await w.webContents.executeJavaScript('window.run().catch(e=>({failure:String(e.stack||e)}))',true);if(result.failure)throw Error(result.failure);if(net)throw Error('Network requests outside fixture');
fs.writeFileSync(p.join(__dirname,'result.txt'),JSON.stringify(result));app.exit(0)}catch(e){fs.writeFileSync(p.join(__dirname,'error.txt'),String(e.stack||e));app.exit(1)}});`);
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const result=spawnSync(require('electron'),[path.join(scratch,'main.cjs')],{cwd:scratch,env,timeout:45000,windowsHide:true,encoding:'utf8'});
if(result.status!==0)throw Error((fs.existsSync(path.join(scratch,'error.txt'))?fs.readFileSync(path.join(scratch,'error.txt'),'utf8'):(result.error||result.stderr||'Electron failed'))+'; '+scratch);
console.log(fs.readFileSync(path.join(scratch,'result.txt'),'utf8'));
