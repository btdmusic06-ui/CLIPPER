// Smoke a native macOS *test* artifact; never use someone's normal profile or
// alter Gatekeeper/quarantine. Run only on an isolated native host.
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
  throw Error('Run macOS smoke tests on matching native Apple hardware.');
}
const desktop = path.join(import.meta.dirname, '..');
const release = path.join(desktop, 'release-macos');
const archName = process.arch === 'arm64' ? 'arm64' : 'x86_64';
const dirs = fs.readdirSync(release, { withFileTypes: true })
  .filter(item => item.isDirectory() && item.name.startsWith('mac'))
  .map(item => path.join(release, item.name, 'CLIPEX.app'))
  .filter(folder => fs.existsSync(folder));
assert.equal(dirs.length, 1, 'Expected one native app bundle');
const bundle = dirs[0];
const exe = path.join(bundle, 'Contents', 'MacOS', 'CLIPEX');
const version = JSON.parse(fs.readFileSync(path.join(desktop, 'package.json'), 'utf8')).version;
const basename = 'CLIPEX-' + version + '-mac-' + process.arch + '-test';
const dmg = path.join(release, basename + '.dmg'), zip = path.join(release, basename + '.zip');
for (const file of [dmg, zip]) {
  const size = fs.statSync(file).size;
  assert.ok(size > 1e6, 'Artifact missing or implausibly small');
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  console.log(JSON.stringify({artifact:path.basename(file),size,sha256:hash}));
}
const description = execFileSync('/usr/bin/file', ['-b', exe], {encoding:'utf8'});
assert.ok(description.includes('Mach-O') && description.includes(archName), 'Wrong native executable architecture');
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle],{stdio:'inherit'});
execFileSync('/usr/bin/hdiutil',['verify',dmg],{stdio:'inherit',timeout:180000});
execFileSync('/usr/bin/unzip',['-tq',zip],{stdio:'inherit',timeout:180000});
// A test app bundle must never point to a live Windows update feed.
assert.ok(!fs.existsSync(path.join(bundle,'Contents','Resources','app-update.yml')), 'Unexpected update feed in Mac test package');

const root = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(),'clipex-mac-native-'));
const profile = path.join(root,'profile'), engineRoot = path.join(root,'desktop-home');
fs.mkdirSync(profile); fs.mkdirSync(path.join(root,'tmp'));
const env=Object.fromEntries(Object.entries(process.env)
  .filter(([key])=>!/(?:CLIPPER|CLIPEX|SUPABASE|STRIPE|TIKTOK|YOUTUBE|GOOGLE|OPENAI|HUGGINGFACE|HF_|AWS_|GITHUB|GH_|_TOKEN|_SECRET|_API_KEY|_PASSWORD|ELECTRON_RUN_AS_NODE|ELECTRON_RENDERER_URL)/i.test(key)));
Object.assign(env,{
  CLIPPER_DESKTOP_HOME:engineRoot, CLIPPER_SETUP_AUTOSTART:'1',
  CLIPPER_SOCIAL_HUB_URL:'http://127.0.0.1:9', CLIPPER_FACE_CROP:'0',
  CLIPPER_NVENC:'0', CLIPPER_OLLAMA:'0', HF_HUB_OFFLINE:'1',
  TRANSFORMERS_OFFLINE:'1', PYTHONDONTWRITEBYTECODE:'1', HOME:path.join(root,'profile'),
  TMPDIR:path.join(root,'tmp'),
});
// The disposable CI host has already installed native FFmpeg+ffprobe.
const ffmpeg=execFileSync('/usr/bin/which',['ffmpeg'],{encoding:'utf8'}).trim();
env.CLIPPER_BIN=path.dirname(ffmpeg);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function getPort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const n=s.address().port;await new Promise(r=>s.close(r));return n}
const debug=await getPort();
const args=['--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port='+debug,
  '--proxy-server=http://127.0.0.1:9','--disable-background-networking','--start-minimized'];
const child=spawn(exe,args,{env,stdio:'ignore',cwd:path.dirname(exe)});

async function cdp(url,method,params={},timeout=8000){
  const ws=new WebSocket(url);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ws.close();reject(Error('CDP timeout '+method))},timeout);
    ws.onerror=()=>{clearTimeout(timer);ws.close();reject(Error('CDP connection failed'))};
    ws.onopen=()=>ws.send(JSON.stringify({id:1,method,params}));
    ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.id!==1)return;clearTimeout(timer);ws.close();
      if(x.error||x.result?.exceptionDetails)reject(Error(x.result?.exceptionDetails?.exception?.description||x.error?.message||'CDP failure'));
      else resolve(x.result?.result?.value ?? x.result);};
  });
}
async function target(){
  const pages=await fetch('http://127.0.0.1:'+debug+'/json/list',{signal:AbortSignal.timeout(2000)}).then(r=>r.json());
  return pages.find(t=>t.type==='page'&&t.url.startsWith('app://clipper/'));
}
async function call(expression,timeout=8000){
  const page=await target();if(!page)throw Error('Trusted app page not ready');
  return cdp(page.webSocketDebuggerUrl,'Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},timeout);
}
async function poll(fn,label,timeout=30000){
  const end=Date.now()+timeout;let last;
  while(Date.now()<end){
    if(child.exitCode!==null)throw Error('Native app exited '+child.exitCode+' while waiting for '+label);
    try {const v=await fn();if(v)return v;} catch(e){last=e.message;}
    await delay(500);
  }
  throw Error('Timed out: '+label+(last?' ('+last+')':''));
}
let enginePID;
try {
  const ready=await poll(async()=>{
    const result=await call(`(async()=>{if(!window.clipper)return null;
      const [a,e,u]=await Promise.all([window.clipper.info(),window.clipper.engineStatus(),window.clipper.updateStatus()]);
      if(document.body.innerText.length<20)return null;
      return {platform:a.platform,arch:a.arch,version:a.version,isPackaged:a.isPackaged,dataDir:a.dataDir,
        engine:e.state,error:e.error,baseUrl:e.baseUrl,pid:e.pid,updater:u.phase,reason:u.unavailableReason,offline:/Open CLIPEX online/.test(document.body.innerText)};
    })()`);
    if(process.arch==='arm64') return result?.engine==='ready'?result:null;
    return result?.engine==='error'&&result.offline?result:null;
  },'native local startup or explicit Intel fallback',process.arch==='arm64'?900000:60000);
  assert.equal(ready.platform,'darwin');assert.equal(ready.arch,process.arch);assert.equal(ready.version,version);
  assert.ok(ready.isPackaged);assert.equal(path.resolve(ready.dataDir),path.join(engineRoot,'data'));
  assert.equal(ready.updater,'unavailable');assert.match(ready.reason,/Mac test build/);
  console.log(JSON.stringify({nativeApp:true,arch:ready.arch,version:ready.version,localEngine:ready.engine,updater:ready.updater,isolatedData:true}));
  if(process.arch==='x64'){
    assert.match(ready.error,/Intel Mac/);assert.ok(ready.offline);
    assert.ok(!fs.existsSync(path.join(engineRoot,'engine','venv')),'Intel should not download unsupported runtime');
    console.log('Intel native shell verified: user chooses online Studio in browser; local engine intentionally unavailable.');
  }else{
    enginePID=ready.pid;
    assert.ok(ready.baseUrl.startsWith('http://127.0.0.1:'),'Engine must bind loopback');
    // Synthetic local account, never the owner's actual login, on isolated DB.
    const auth=await call(`(async()=>{const p={email:'mac-native-smoke@example.com',password:'SyntheticMacOnly123!',display_name:'Synthetic Mac QA'};
      const post=(path)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p),credentials:'include'});
      const r=await post('/auth/register');const l=await post('/auth/login');const me=await fetch('/auth/me');const a=await me.json();
      return {register:r.status,login:l.status,ownerStrong:/^[a-f0-9]{64}$/.test(a.creative_owner_id||'')};
    })()`);
    assert.equal(auth.register,201);assert.equal(auth.login,200);assert.ok(auth.ownerStrong);
    await call('setTimeout(()=>location.reload(),25);true');
    await poll(()=>call(`[...document.querySelectorAll('button')].some(b=>(b.innerText||b.title||'').trim()==='Creative Studio')`),'Creative navigation');
    await call(`(()=>{[...document.querySelectorAll('button')].find(b=>(b.innerText||b.title||'').trim()==='Creative Studio').click();return true})()`);
    await poll(()=>call(`Boolean(document.querySelector('.kinetic-hero')&&[...document.querySelectorAll('button')].some(b=>/^Photo video/.test(b.innerText.trim())))`),'Kinetic Creative home');
    await call(`(()=>{[...document.querySelectorAll('button')].find(b=>/^Photo video/.test(b.innerText.trim())).click();return true})()`);
    await poll(()=>call(`Boolean(document.querySelector('select[aria-label="Motion"]')&&[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='Render MP4'&&!b.disabled))`),'local motion controls');
    await call(`(()=>{const b=[...document.querySelectorAll('.kinetic-motion-preset')].find(x=>/Floating card/i.test(x.innerText));if(!b)throw Error('Layered motion unavailable');b.click();
      const f=document.querySelector('input[aria-label="Seconds / page"]');if(f){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(f,'1');f.dispatchEvent(new Event('input',{bubbles:true}));}return true})()`);
    await poll(()=>call(`document.querySelector('select[aria-label="Motion"]')?.value==='floating_card'`),'floating card selected');
    await delay(500);
    await call(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Render MP4'&&!x.disabled);if(!b)throw Error('Missing render');b.click();return true})()`);
    const job=await poll(()=>call(`(async()=>{const r=await fetch('/api/creative/video/projects');if(!r.ok)return false;const j=(await r.json()).projects.find(x=>x.motion==='floating_card');return ['complete','failed'].includes(j?.status)?{id:j.id,status:j.status,width:j.width,height:j.height,error:j.error}:false})()`),'actual UI-created local CPU MP4',120000);
    assert.equal(job.status,'complete',job.error);assert.ok(job.width>0&&job.height>0);
    const media=await call(`(async()=>{const r=await fetch('/api/creative/video/projects/'+${JSON.stringify(job.id)}+'/media?variant=output',{headers:{Range:'bytes=0-63'}});const b=new Uint8Array(await r.arrayBuffer());return {status:r.status,size:b.length,ftyp:String.fromCharCode(...b.slice(4,8))}})()`);
    assert.equal(media.status,206);assert.equal(media.size,64);assert.equal(media.ftyp,'ftyp');
    await poll(()=>call(`[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='Open in video editor')`),'render preview');
    await call(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Open in video editor').click();return true})()`);
    const opened=await poll(()=>call(`(async()=>{const r=await fetch('/api/creative/video/projects/'+${JSON.stringify(job.id)});if(!r.ok)return false;const j=await r.json();if(!j.editor_project_id)return false;const c=await fetch('/projects/'+j.editor_project_id+'/clips');if(!c.ok)return false;return (await c.json())[0]?.scoring_mode})()`),'existing editor handoff');
    assert.equal(opened,'creative_photo_video');
    console.log(JSON.stringify({syntheticLocalAuth:true,creativeMotion:'floating_card',render:job.status,width:job.width,height:job.height,range:media.status,editorHandoff:opened}));
  }
  // Native Mac window closing keeps app alive; opening another instance against
  // the same fresh profile should reactivate its trusted window, not quit/restart.
  const page=await target();
  await cdp(page.webSocketDebuggerUrl,'Runtime.evaluate',{expression:'setTimeout(()=>window.close(),50);true',returnByValue:true});
  await poll(async()=>!(await target()),'all Mac windows closed',15000);
  assert.equal(child.exitCode,null,'Mac dock app quit when last window closed');
  const secondary=spawn(exe,args.filter(x=>!x.startsWith('--remote-debugging-port=')),{env,stdio:'ignore',cwd:path.dirname(exe)});
  try{await poll(async()=>Boolean(await target()),'Mac second-instance activation',15000)}
  finally{if(secondary.exitCode===null)secondary.kill()}
  assert.equal(child.exitCode,null);
  console.log('Mac close/reopen native lifecycle passed.');
} finally {
  if(child.exitCode===null){
    try{
      const browser=await fetch('http://127.0.0.1:'+debug+'/json/version',{signal:AbortSignal.timeout(2000)}).then(r=>r.json());
      const ws=new WebSocket(browser.webSocketDebuggerUrl);
      await new Promise(resolve=>{const timer=setTimeout(resolve,1500);ws.onopen=()=>{ws.send(JSON.stringify({id:1,method:'Browser.close'}));clearTimeout(timer);resolve()};ws.onerror=()=>{clearTimeout(timer);resolve()}});
      ws.close();
    }catch{}
    for(let i=0;i<30&&child.exitCode===null;i++)await delay(400);
    if(child.exitCode===null)child.kill();
  }
}
if (enginePID) {
  await delay(800);
  let alive = false; try { process.kill(enginePID, 0); alive = true; } catch {}
  assert.ok(!alive,'Isolated Mac local engine did not stop when the app quit');
}
// Do not publish, upload files, click any online service, or attempt an unsigned update.
