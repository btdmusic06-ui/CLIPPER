/* Exercises the real FacelessView with backend-advertised palette data, not
   AI output. No HTTP, GPU, actual media or user profile is used.
   CLIPEX_QA_THEMES_JSON: JSON array of public theme records from get_options().
   CLIPEX_QA_TMPDIR: disposable QA scratch root.
*/
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const desktop = path.resolve(__dirname, '..');
const scratch = fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR, 'themes-ui-'));
const themes = JSON.parse(fs.readFileSync(process.env.CLIPEX_QA_THEMES_JSON, 'utf8'));
if (themes.length !== 15) throw Error('Expected the backend look catalog');
const write = (file, value) => fs.writeFileSync(path.join(scratch, file), value);
const fixture = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {FacelessView} from './src/renderer/src/views/FacelessView';
const themes = ${JSON.stringify(themes)};
let payload; const queries=[];
const opt={available:true,themes,voices:[{id:'local:captions',label:'Timed captions'}],
  visual_modes:[{id:'ai_scenes',label:'Local AI scenes',available:true},{id:'ai_motion',label:'Local AI motion',available:true},
    {id:'owned_stills',label:'My own pictures',available:true}],
  caption_styles:['none','karaoke'],highlight_colors:[],aspect_ratios:[{id:'9:16'},{id:'1:1'},{id:'16:9'}]};
window.fetch=async(path,init)=>{
  queries.push(String(path));
  let response;
  if(path==='/api/faceless/options') response=opt;
  else if(path==='/api/faceless/jobs'&&init?.method==='POST'){
    payload=JSON.parse(init.body);response={id:'fixture',script:'demo',status:'complete',has_output:false};
  }else if(path==='/api/faceless/jobs')response={jobs:[]};
  else throw Error('Unexpected request: '+path);
  return new Response(JSON.stringify(response),{headers:{'Content-Type':'application/json'}});
};
createRoot(document.querySelector('#root')).render(<FacelessView offline={false}
  initialScript="A little paper boat floats downstream." onNotify={()=>{}}/>);
const wait=async(f)=>{for(let i=0;i<200;i++){if(f())return;await new Promise(r=>setTimeout(r,25))}
  throw Error('Timed out: '+f)};
const byText=t=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===t);
const btn=t=>[...document.querySelectorAll('button')].find(x=>x.title===t);
const checks=[];
function check(v,k){if(!v)throw Error(k);checks.push(k)}
async function click(label){await wait(()=>byText(label));byText(label).click();await new Promise(r=>setTimeout(r,40))}
window.run=async()=>{
  await wait(()=>queries.includes('/api/faceless/options'));
  await click('4. Look');
  await wait(()=>themes.every(t=>btn(t.description)));
  check(themes.every(t=>btn(t.description).innerText.includes(t.label)&&btn(t.description).innerText.includes(t.description)),'all 15 backend look labels/descriptions present');
  const swatches=themes.map(t=>btn(t.description).querySelector('span[aria-hidden]').style.background);
  check(swatches.every(Boolean)&&new Set(swatches).size===15,'all 15 previews use distinct palette swatches');
  check(document.body.innerText.includes('palette previews, not generated frames'),'palette claims are honest');
  for(const id of ['comic_stickman','hand_drawn_watercolor','vintage_film','cinematic_realism']){
    const selected=themes.find(t=>t.id===id);
    btn(selected.description).click();
    await wait(()=>btn(selected.description).getAttribute('aria-pressed')==='true');
    check(themes.filter(t=>btn(t.description).getAttribute('aria-pressed')==='true').length===1,'selection toggles exactly one ' + id);
  }
  await click('6. Motion');
  [...document.querySelectorAll('button')].find(x=>x.textContent.includes('My own pictures')).click();
  await click('4. Look');
  check(document.body.innerText.includes('animated, not redrawn'),'imported stills honest');
  await click('6. Motion');
  [...document.querySelectorAll('button')].find(x=>x.textContent.includes('Local AI scenes')).click();
  await click('4. Look');
  const stick=themes.find(t=>t.id==='comic_stickman');
  btn(stick.description).click();
  await wait(()=>btn(stick.description).getAttribute('aria-pressed')==='true');
  await click('7. Finish');
  check(document.body.innerText.includes('Comic Stickman'),'selected look survives wizard navigation');
  await wait(()=>!byText('Generate Faceless Video')?.disabled);
  await click('Generate Faceless Video');
  await wait(()=>payload);
  check(payload.theme==='comic_stickman'&&payload.visual_mode==='ai_scenes','real submit sends exact selected ID');
  check(payload.ambient_music===false,'no added soundtrack');
  return checks;
};
`;
require('esbuild').buildSync({
  stdin:{contents:fixture,loader:'tsx',resolveDir:desktop},bundle:true,jsx:'automatic',
  outfile:path.join(scratch,'fixture.js'),logLevel:'silent',
  define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}','process.env.NEXT_PUBLIC_CLIPPER_API_URL':'""'}
});
write('index.html','<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
write('main.cjs',`const {app,BrowserWindow,session}=require('electron'),fs=require('fs'),p=require('path');
app.setPath('userData',p.join(__dirname,'profile'));app.setPath('crashDumps',p.join(__dirname,'crashes'));
app.disableHardwareAcceleration();app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{try{let net=0;session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{net++;cb({cancel:true})});
const w=new BrowserWindow({width:980,height:850,show:false,webPreferences:{backgroundThrottling:false,contextIsolation:true,sandbox:true}});
await w.loadFile(p.join(__dirname,'index.html'));const result=await w.webContents.executeJavaScript('window.run().catch(e=>({failure:String(e.stack||e)}))',true);
if(result.failure)throw Error(result.failure);if(net)throw Error('Network requests outside fixture');
fs.writeFileSync(p.join(__dirname,'result.txt'),JSON.stringify(result));app.exit(0)}catch(e){fs.writeFileSync(p.join(__dirname,'error.txt'),String(e.stack||e));app.exit(1)}});`);
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const result=spawnSync(require('electron'),[path.join(scratch,'main.cjs')],{cwd:scratch,env,timeout:45000,windowsHide:true,encoding:'utf8'});
if(result.status!==0)throw Error((fs.existsSync(path.join(scratch,'error.txt'))?fs.readFileSync(path.join(scratch,'error.txt'),'utf8'):(result.error||result.stderr||'Electron failed'))+'; '+scratch);
console.log(fs.readFileSync(path.join(scratch,'result.txt'),'utf8'));
