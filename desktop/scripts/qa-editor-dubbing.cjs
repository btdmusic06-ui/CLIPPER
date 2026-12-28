// Native Dubbing dialog contract: synthetic owner/session; no Internet or real accounts.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const desktop=path.resolve(__dirname,'..');
const scratch=fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR||os.tmpdir(),'dub-dialog-'));
const write=(k,s)=>fs.writeFileSync(path.join(scratch,k),s);
const fixture=`
import React from 'react';import {createRoot} from 'react-dom/client';
import {Dialogs} from './src/renderer/src/workspace/Player';import {Editor} from './src/renderer/src/workspace/ui';
const root=createRoot(document.getElementById('root')), checks=[];
function ok(c,label){if(!c)throw Error(label);checks.push(label)}
const wait=async(f)=>{for(let i=0;i<200;i++){if(f())return;await new Promise(r=>setTimeout(r,20))}throw Error('timeout '+String(f))};
const $=s=>document.querySelector(s),btn=t=>[...document.querySelectorAll('button')].find(x=>x.textContent===t);
let posts=[],adds=0,fail=true;
const saved={id:'a'.repeat(32),target_language:'en'};
window.fetch=async (url,opts)=>{
 if(opts.credentials!=='include')throw Error('owner cookie missing');
 if(url==='/projects/qa/clips/1/dubs')return Response.json({dubs:[]});
 if(url==='/projects/qa/clips/1/dub' && opts.method==='POST') {
  posts.push(JSON.parse(opts.body)); return fail ? Response.json({detail:'Local translation unavailable'},{status:503}):Response.json(saved,{status:201});
 }
 throw Error('Unexpected request '+url);
};
function change(el,value){el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))}
window.run=async()=>{
 root.render(<Editor.Provider value={{modal:'dub',dialog:()=>{},session:{pid:'qa',index:1,dubbingReady:true,dubLanguages:{en:{engine:'windows-speech',voice:'windows:Example voice'}},source:{words:[{text:'Good'},{text:'morning.'}]}},addDub:()=>++adds}}><Dialogs/></Editor.Provider>);
 await wait(()=>btn('Generate dubbed MP4'));
 const generate=()=>btn('Generate dubbed MP4');
 ok(generate().disabled && !$('input[type=checkbox]').checked,'No accidental generation or double captions');
 ok($('[aria-label="Voice language"]').options.length===1 && document.body.innerText.includes('Example voice'),'Only installed voice languages');
 change($('[aria-label="Script source"]'),'auto');await wait(()=>!$('textarea')&&!generate().disabled);
 generate().click();await wait(()=>$('[role=alert]'));
 ok(posts[0].translated_text===null && adds===0 && !$('video'),'Failed translation preserves original');
 change($('[aria-label="Script source"]'),'script');await wait(()=>$('textarea'));
 btn('Use original words (no translation)').click();await wait(()=>$('textarea').value==='Good morning.');
 change($('[aria-label="Original audio"]'),'-80');$('input[type=checkbox]').click();await wait(()=>document.body.innerText.includes('already has subtitles'));
 fail=false;generate().click();await wait(()=>!!$('video'));
 const payload=posts.at(-1), url='/projects/qa/dubs/'+saved.id+'/download';
 ok(payload.translated_text==='Good morning.'&&payload.target_language==='en'&&payload.burn_captions&&payload.duck_original_db===-80,'Explicit script, mix and burn sent');
 ok(adds===0&&$('video').controls&&$('video').getAttribute('src')===url&&$('a[download]').getAttribute('href')===url,'Preview and download use owner project URL, never auto-insert');
 btn('Add dubbed clip').click();ok(adds===1,'Only explicit Add inserts');
 return checks;
};
`;
require('esbuild').buildSync({stdin:{contents:fixture,resolveDir:desktop,sourcefile:'fixture.tsx',loader:'tsx'},bundle:true,jsx:'automatic',outfile:path.join(scratch,'fixture.js'),logLevel:'silent',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_CLIPPER_API_URL':'""'}});
write('index.html','<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'unsafe-inline\'; media-src \'none\'; connect-src \'none\'"><div id=root></div><script src="fixture.js"></script>');
write('main.cjs',`
const {app,BrowserWindow,session}=require('electron'),fs=require('node:fs'),path=require('node:path');
app.setPath('userData',path.join(__dirname,'profile'));app.setPath('crashDumps',path.join(__dirname,'crashes'));app.disableHardwareAcceleration();app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{try{let remote=0;session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>{remote++;cb({cancel:true})});
const w=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
await w.loadFile(path.join(__dirname,'index.html'));const checks=await w.webContents.executeJavaScript('window.run()',true);
if(remote)throw Error('Unexpected remote access');fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify({checks,remote}));app.exit(0);
}catch(e){fs.writeFileSync(path.join(__dirname,'error.txt'),String(e.stack||e));app.exit(1);}});
`);
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const child=spawnSync(require('electron'),[path.join(scratch,'main.cjs')],{cwd:scratch,env,encoding:'utf8',timeout:45000,windowsHide:true});
if(child.status!==0)throw Error(fs.existsSync(path.join(scratch,'error.txt'))?fs.readFileSync(path.join(scratch,'error.txt'),'utf8'):String(child.error||child.stderr||'Electron failed'));
console.log(fs.readFileSync(path.join(scratch,'result.json'),'utf8'));
