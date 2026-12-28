// Hidden, offline Electron click-through using the real Inspector, studio state and revision dialog.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const desktop = path.resolve(__dirname, '..');
const scratch = fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR || os.tmpdir(), 'source-framing-'));
const write = (name, data) => fs.writeFileSync(path.join(scratch, name), data);
const app=`
import React from 'react'; import {createRoot} from 'react-dom/client';
import {Editor} from './src/renderer/src/workspace/ui';
import {Inspector} from './src/renderer/src/workspace/Inspector';
import {Dialogs} from './src/renderer/src/workspace/Player';
import {useStudioState} from './src/renderer/src/workspace/studio';
import {clip} from './src/renderer/src/workspace/model.js';
const a={id:'source',name:'Synthetic',duration:10,width:320,height:128,kind:'video',src:'fixture.webm',remote:true};
const original=Object.assign(clip(a),{span:3,in:2});
const project={clips:[original],layers:[],hidden:{},locked:{},markers:[],groups:{},captions:{},ratio:'9:16',name:'Synthetic'};
const rev='a'.repeat(32),pid='sourcefixture',url='/projects/'+pid+'/edits/'+rev+'/download';
const account={creative_owner_id:'a'.repeat(64)};
const session={pid,index:1,source:{start:10,end:20,words:[]},assets:{source:a},initial:project,project,features:{source_framing_revision_v1:true},aligned:true,clean:true,urls:new Set,blocked:true,key:null,presets:[],favorites:[],account,allowedResolutions:['1080p']};
const root=createRoot(document.getElementById('root'));
let requests=[], release, fail=true;
window.fetch=async(path,opt={})=>{
 const respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
 if(path==='/auth/session')return respond({authenticated:true,account});
 if(path==='/projects/'+pid+'/clips/1/edits'&&opt.method==='POST'){
   requests.push(JSON.parse(opt.body)); await new Promise(r=>release=r);
   return fail?respond({detail:'No face was found. Use manual framing instead.'},422):respond({revision:rev,download:url});
 }
 throw Error('Unexpected request: '+path);
};
function Fixture(){const s=useStudioState(false,session,{}); window.latest=s; return <Editor.Provider value={s}><Inspector/><Dialogs/><output>{s.message}</output></Editor.Provider>}
const wait=async(f)=>{for(let i=0;i<240;i++){if(f())return;await new Promise(r=>setTimeout(r,20))}throw Error('Timed out: '+String(f)+' '+document.body.innerText)};
const button=(txt)=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===txt);
const checks=[],ok=(v,k)=>{if(!v)throw Error(k);checks.push(k)};
window.run=async()=>{
 root.render(<Fixture/>); await wait(()=>button('Tracking')); button('Tracking').click();
 await wait(()=>button('Save speaker-focus revision')); button('Save speaker-focus revision').click();
 await wait(()=>requests.length===1 && button('Save two-person split revision')?.disabled && release); release();
 await wait(()=>document.querySelector('output').textContent.includes('No face'));
 ok(!window.latest.modal && !!button('Apply horizontal pan'),'failure leaves manual framing and timeline available');
 fail=false; release=null; button('Save two-person split revision').click(); await wait(()=>requests.length===2 && release);
 ok(requests[0].reframe.mode==='auto'&&requests[1].reframe.mode==='split'&&requests.every(b=>b.start===12&&b.end===15&&b.reframe.require_detected),'Tracking buttons submitted the original source trim and strict modes');
 release();await wait(()=>document.querySelector('.asset-modal video'));
 ok(document.querySelector('.asset-modal video').getAttribute('src')===url&&document.querySelector('.asset-modal a[download]').getAttribute('href')===url,'preview and Download this portrait MP4 refer to the same revision');
 ok(!!button('Add to timeline')&&window.latest.project===project&&window.latest.project.clips.length===1,'new take does not replace the original draft');
 return checks;
};
`;

require('esbuild').buildSync({stdin:{contents:app,resolveDir:desktop,sourcefile:'fixture.tsx',loader:'tsx'},
  bundle:true,jsx:'automatic',outfile:path.join(scratch,'fixture.js'),logLevel:'silent',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_CLIPPER_API_URL':'""','import.meta.env':'{}'}});
write('index.html','<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; media-src blob:; connect-src \'none\'"><div id=root></div><script src="fixture.js"></script>');
write('main.cjs',`
const {app,BrowserWindow,session}=require('electron'), path=require('node:path'),fs=require('node:fs');
app.setPath('userData',path.join(__dirname,'profile'));app.setPath('crashDumps',path.join(__dirname,'crashes'));
app.disableHardwareAcceleration();app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{
  let w,requests=0;
  try {
    session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>{requests++;cb({cancel:true})});
    w=new BrowserWindow({width:1100,height:800,show:false,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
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
