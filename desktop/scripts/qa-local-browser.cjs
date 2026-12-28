// Runs the compiled local-browser shell over actual localhost in an isolated hidden
// Chromium window WITHOUT preload or Electron device/assistant bridge.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const desktop=path.resolve(__dirname,'..'), repo=path.resolve(desktop,'..');
const temp=process.env.CLIPEX_QA_TMPDIR;
if(!temp||!path.resolve(temp).toLowerCase().startsWith('g:\\'))throw Error('Use an isolated G: CLIPEX_QA_TMPDIR.');
if(!process.versions.electron){
 const run=fs.mkdtempSync(path.join(temp,'local-browser-ui-'));
 const env={...process.env,CLIPEX_BROWSER_QA_RUN:run,TEMP:run,TMP:run};delete env.ELECTRON_RUN_AS_NODE;
 const child=cp.spawnSync(require('electron'),[__filename,'--disable-gpu','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--proxy-server=http://127.0.0.1:9'],{env,windowsHide:true,encoding:'utf8',timeout:120000});
 if(child.status!==0)throw Error(fs.existsSync(path.join(run,'failure.txt'))?fs.readFileSync(path.join(run,'failure.txt'),'utf8'):(child.error||child.stderr||'UI test failed'));
 console.log(fs.readFileSync(path.join(run,'proof.json'),'utf8'));
 process.exit(0);
}
const {app,BrowserWindow,session}=require('electron');
const run=process.env.CLIPEX_BROWSER_QA_RUN;
assert(path.resolve(run).startsWith(path.resolve(temp)+path.sep));
const mkdir=p=>{let d=path.join(run,p);fs.mkdirSync(d,{recursive:true});return d};
const profile=mkdir('profile'),data=mkdir('data'),home=mkdir('home'),models=mkdir('models'),tmp=mkdir('tmp');
app.setPath('userData',profile);app.setPath('crashDumps',mkdir('crashes'));app.disableHardwareAcceleration();
const python=process.env.CLIPEX_QA_PYTHON,bin=process.env.CLIPEX_QA_BIN;
assert(python&&bin&&fs.existsSync(python)&&fs.existsSync(path.join(bin,'ffmpeg.exe')));
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/(?:CLIPPER|CLIPEX|SUPABASE|STRIPE|VERCEL|GOOGLE|TIKTOK|YOUTUBE|OPENAI|ANTHROPIC|ELEVENLABS|HUGGINGFACE|HF_|MODAL|AWS_|GITHUB|GH_|_TOKEN|_SECRET|_API_KEY|_PASSWORD|ELECTRON_RUN_AS_NODE|PYTHONPATH)/i.test(k)));
Object.assign(env,{CLIPPER_DATA:data,CLIPPER_HOME:home,CLIPPER_MODELS:models,CLIPPER_BIN:bin,CLIPPER_FREE_MODE:'1',CLIPPER_NVENC:'0',CLIPPER_DISABLE_NVENC_PROBE:'1',CLIPPER_OLLAMA:'0',CLIPPER_NO_REMOTE_AI:'1',CLIPPER_SOCIAL_HUB_URL:'http://127.0.0.1:9',CLIPPER_AUTH_RATELIMIT:'0',CLIPPER_COOKIE_SECURE:'0',CLIPPER_DESKTOP_PORT:'38195',PYTHONDONTWRITEBYTECODE:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HOME:models,CUDA_VISIBLE_DEVICES:'-1',USERPROFILE:profile,HOME:profile,HOMEDRIVE:'G:',HOMEPATH:profile.slice(2),LOCALAPPDATA:mkdir('local'),APPDATA:mkdir('roaming'),TEMP:tmp,TMP:tmp,HTTP_PROXY:'http://127.0.0.1:9',HTTPS_PROXY:'http://127.0.0.1:9',NO_PROXY:'127.0.0.1,localhost'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const poll=async(f,label,ms=20000)=>{let end=Date.now()+ms;while(Date.now()<end){let v=await f();if(v)return v;await wait(80)}throw Error('Timed out: '+label)};
let child,win,origin,requests=[],outside=[],errs=[];
app.whenReady().then(async()=>{
 try{
  const movie=path.join(run,'owned.mp4');let ff=cp.spawnSync(path.join(bin,'ffmpeg.exe'),['-v','error','-y','-f','lavfi','-i','testsrc2=s=320x240:r=24:d=1.5','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-c:v','libx264','-threads','2','-c:a','aac','-shortest',movie],{env,windowsHide:true,timeout:30000});
  assert.equal(ff.status,0);
  child=cp.spawn(python,['-B','-m','clipper.desktop_serve','--watch-pid',String(process.pid),'--browser-studio',path.join(desktop,'out','local-browser')],{cwd:repo,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='';const logs=d=>{log+=d.toString();fs.writeFileSync(path.join(run,'engine.log'),log);let m=/CLIPEX_BROWSER_STUDIO=(http:\/\/127[.]0[.]0[.]1:[0-9]+)\/local-studio\//.exec(log);if(m)origin=m[1]};
  child.stdout.on('data',logs);child.stderr.on('data',logs);
  await poll(()=>origin,'loopback server port');
  await poll(async()=>{try{return (await fetch(origin+'/health',{signal:AbortSignal.timeout(1000)})).ok}catch{return false}},'engine ready');
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(detail,cb)=>{const u=new URL(detail.url);if(u.origin!==origin)outside.push(u.origin);else requests.push(u.pathname);cb({cancel:u.origin!==origin})});
  win=new BrowserWindow({width:1440,height:900,show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
  win.webContents.on('console-message',(_e,d)=>{if(d.level===3)errs.push(d.message)});
  const ev=s=>win.webContents.executeJavaScript(s,true);
  const click=async(label,shadow=false)=>{await poll(()=>ev("(()=>{const r="+(shadow?"document.querySelector('[data-clipex-workspace]')?.shadowRoot":"document")+",a="+JSON.stringify(label)+",e=[...(r?.querySelectorAll('button,a')||[])].find(x=>[x.textContent.trim(),x.getAttribute('aria-label'),x.title].includes(a)&&!x.disabled);if(!e)return false;e.click();return true})()"),'click '+label)};
  const input=async(selector,value)=>ev("(()=>{const i=document.querySelector("+JSON.stringify(selector)+");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,"+JSON.stringify(value)+");i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await win.loadURL(origin+'/local-studio/');
  await poll(()=>ev("document.body.innerText.includes('Sign in to this PC')"),'local login');
  assert(await ev("typeof window.clipper==='undefined'&&typeof window.require==='undefined'"));
  await click('Create local account');await input('[aria-label="Local account email"]','synthetic-browser@example.invalid');await input('[aria-label="Local account password"]','SyntheticBrowserPass123!');await click('Create account & sign in');
  await poll(()=>ev("document.body.innerText.includes('My local projects')"),'browser local account');
  const denied=await ev("(async()=>{let paths=['/api/native/cloud-ai/status','/api/native/cloud-ai%2fkeys','/projects/import-url','/auth/upload-token'];let out=[];for(let p of paths){let r=await fetch(p,{method:p.includes('status')?'GET':'POST',headers:{Origin:'app://clipper','Content-Type':'application/json'},body:p.includes('status')?undefined:'{}'});out.push(r.status)}return out})()");
  assert.deepEqual(denied,[404,404,404,404]);
  const b64=fs.readFileSync(movie).toString('base64');
  await ev("(()=>{const d=new DataTransfer;d.items.add(new File([Uint8Array.from(atob("+JSON.stringify(b64)+"),c=>c.charCodeAt(0))],'owned.mp4',{type:'video/mp4'}));const e=document.querySelector('[aria-label=\"Choose local video\"]');e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await click('Prepare local video');await click('Open clips');await click('Edit clip');
  const rootExpr="document.querySelector('[data-clipex-workspace]')?.shadowRoot";
  const editor=await poll(()=>ev("(()=>{let r="+rootExpr+", b=r?.querySelector('.export-btn'),c=r?.querySelector('canvas');return b&&!b.disabled&&c?.width?{width:c.width,height:c.height}:null})()"),'real decoded editor',45000);
  await click('Tracking',true);
  assert(await ev(rootExpr+".textContent.includes('Save speaker-focus revision')"));
  const image=await win.webContents.capturePage();fs.writeFileSync(path.join(run,'editor.png'),image.toPNG());
  await click('Export',true);
  await poll(()=>ev("!!"+rootExpr+"?.querySelector('.export-preview img')"),'actual export preview');
  assert(await ev("!"+rootExpr+".querySelector('.export-modal').textContent.includes('Publish')"));
  const revised=await ev("(async()=>{let list=await fetch('/projects').then(r=>r.json());let p=list[0].id;let r=await fetch('/projects/'+p+'/clips/1/edits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({start:0,end:1,ratio:'9:16',resolution:'720p',encoder:'libx264',caption_mode:'source',reframe:{mode:'fit'}})});if(!r.ok)throw Error('Render '+r.status);const rev=await r.json();let b=await fetch(rev.download);return {p,rev,bytes:(await b.arrayBuffer()).byteLength}})()");
  assert(revised.bytes>2000);await ev("fetch('/auth/logout',{method:'POST'})");
  await poll(()=>ev("!document.querySelector('[data-clipex-workspace]')&&document.body.innerText.includes('Sign in to this PC')"),'browser logout revokes editor',12000);
  assert.equal(await ev("fetch("+JSON.stringify(revised.rev.download)+").then(r=>r.status)"),401);
  assert.equal(outside.length,0);
  fs.writeFileSync(path.join(run,'proof.json'),JSON.stringify({origin,isolatedBrowser:true,noElectronBridge:true,localAccount:true,browserDeniedCloudAiAndBearerPaths:denied,localManualUpload:true,decodedEditor:editor,realLocalRevisionBytes:revised.bytes,logoutUnmountsEditor:true,revokedDownload401:true,externalRequests:outside.length,rendererConsoleErrors:errs.filter(e=>!/Failed to load resource|status of 40/.test(e))},null,2));
 }catch(e){try{if(win)fs.writeFileSync(path.join(run,'failure.png'),(await win.webContents.capturePage()).toPNG())}catch{}fs.writeFileSync(path.join(run,'failure.txt'),String(e.stack||e)+'\n'+JSON.stringify({outside,errs,requests:requests.slice(-30)}));}
 finally{if(win&&!win.isDestroyed())win.destroy();if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),wait(2500)])}app.exit(fs.existsSync(path.join(run,'proof.json'))?0:1)}
});
