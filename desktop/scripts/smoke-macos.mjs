// Smoke a native macOS artifact on an isolated native Apple Silicon or Intel
// host; never touch a real user profile or alter Gatekeeper/quarantine.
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
const dmg = path.join(release, basename + '.dmg');
const zip = path.join(release, basename + '.zip');

for (const file of [dmg, zip]) {
  const size = fs.statSync(file).size;
  assert.ok(size > 1e6, 'Artifact missing or implausibly small');
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  console.log(JSON.stringify({ artifact: path.basename(file), size, sha256: hash }));
}

const description = execFileSync('/usr/bin/file', ['-b', exe], { encoding: 'utf8' });
assert.ok(description.includes('Mach-O') && description.includes(archName), 'Wrong native executable architecture');
execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle], { stdio: 'inherit' });
const codesignInfo = execFileSync('/usr/bin/codesign', ['-dv', '--verbose=2', bundle], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
void codesignInfo;
execFileSync('/usr/bin/hdiutil', ['verify', dmg], { stdio: 'inherit', timeout: 180000 });
execFileSync('/usr/bin/unzip', ['-tq', zip], { stdio: 'inherit', timeout: 180000 });

// Unsigned/ad-hoc Mac bundles must never carry a Windows update feed.
assert.ok(!fs.existsSync(path.join(bundle, 'Contents', 'Resources', 'app-update.yml')), 'Unexpected update feed in Mac test package');

// Retired bundled audio files must be absent from packaged resources.
for (const retired of ['neon-hours.mp3', 'tokyo-rain.mp3']) {
  assert.ok(!fs.existsSync(path.join(bundle, 'Contents', 'Resources', 'app.asar.unpacked', retired)), `Retired audio found: ${retired}`);
}

const root = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'clipex-mac-native-'));
const profile = path.join(root, 'profile');
const engineRoot = path.join(root, 'desktop-home');
fs.mkdirSync(profile);
fs.mkdirSync(path.join(root, 'tmp'));

const env = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => !/(?:CLIPPER|CLIPEX|SUPABASE|STRIPE|TIKTOK|YOUTUBE|GOOGLE|OPENAI|HUGGINGFACE|HF_|AWS_|GITHUB|GH_|_TOKEN|_SECRET|_API_KEY|_PASSWORD|ELECTRON_RUN_AS_NODE|ELECTRON_RENDERER_URL)/i.test(key)));
Object.assign(env, {
  CLIPPER_DESKTOP_HOME: engineRoot,
  CLIPPER_SETUP_AUTOSTART: '1',
  CLIPPER_SOCIAL_HUB_URL: 'http://127.0.0.1:9',
  CLIPPER_FACE_CROP: '0',
  CLIPPER_NVENC: '0',
  CLIPPER_OLLAMA: '0',
  HF_HUB_OFFLINE: '1',
  TRANSFORMERS_OFFLINE: '1',
  PYTHONDONTWRITEBYTECODE: '1',
  HOME: profile,
  TMPDIR: path.join(root, 'tmp'),
});

const ffmpeg = execFileSync('/usr/bin/which', ['ffmpeg'], { encoding: 'utf8' }).trim();
const ffprobe = execFileSync('/usr/bin/which', ['ffprobe'], { encoding: 'utf8' }).trim();
env.CLIPPER_BIN = path.dirname(ffmpeg);

const delay = ms => new Promise(r => setTimeout(r, ms));
async function getPort() {
  const s = net.createServer();
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const n = s.address().port;
  await new Promise(r => s.close(r));
  return n;
}

const debug = await getPort();
const args = [
  '--user-data-dir=' + profile,
  '--remote-debugging-address=127.0.0.1',
  '--remote-debugging-port=' + debug,
  '--proxy-server=http://127.0.0.1:9',
  '--disable-background-networking',
  '--start-minimized',
];
const child = spawn(exe, args, { env, stdio: 'ignore', cwd: path.dirname(exe) });

async function cdp(url, method, params = {}, timeout = 12000) {
  const ws = new WebSocket(url);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ws.close(); reject(Error('CDP timeout ' + method)); }, timeout);
    ws.onerror = () => { clearTimeout(timer); ws.close(); reject(Error('CDP connection failed')); };
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = e => {
      const x = JSON.parse(e.data);
      if (x.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (x.error || x.result?.exceptionDetails) {
        reject(Error(x.result?.exceptionDetails?.exception?.description || x.error?.message || 'CDP failure'));
      } else {
        resolve(x.result?.result?.value ?? x.result);
      }
    };
  });
}

async function target() {
  const pages = await fetch('http://127.0.0.1:' + debug + '/json/list', { signal: AbortSignal.timeout(2000) }).then(r => r.json());
  return pages.find(t => t.type === 'page' && t.url.startsWith('app://clipper/'));
}

async function call(expression, timeout = 15000) {
  const page = await target();
  if (!page) throw Error('Trusted app page not ready');
  return cdp(page.webSocketDebuggerUrl, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeout);
}

async function poll(fn, label, timeout = 30000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw Error('Native app exited ' + child.exitCode + ' while waiting for ' + label);
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      last = e.message;
    }
    await delay(500);
  }
  throw Error('Timed out: ' + label + (last ? ' (' + last + ')' : ''));
}

let enginePID;
try {
  // 1. Startup, architecture, isolated data dir, updater status
  const ready = await poll(async () => {
    const result = await call(`(async()=>{if(!window.clipper)return null;
      const [a,e,u]=await Promise.all([window.clipper.info(),window.clipper.engineStatus(),window.clipper.updateStatus()]);
      if(document.body.innerText.length<20)return null;
      return {platform:a.platform,arch:a.arch,version:a.version,isPackaged:a.isPackaged,dataDir:a.dataDir,
        engine:e.state,error:e.error,baseUrl:e.baseUrl,pid:e.pid,updater:u.phase,reason:u.unavailableReason,
        offline:/Open CLIPEX online/.test(document.body.innerText)};
    })()`);
    if (process.arch === 'arm64') return result?.engine === 'ready' ? result : null;
    return result?.engine === 'error' && result.offline ? result : null;
  }, 'native local startup or explicit Intel fallback', process.arch === 'arm64' ? 900000 : 60000);

  assert.equal(ready.platform, 'darwin');
  assert.equal(ready.arch, process.arch);
  assert.equal(ready.version, version);
  assert.ok(ready.isPackaged);
  assert.equal(path.resolve(ready.dataDir), path.join(engineRoot, 'data'));
  assert.equal(ready.updater, 'unavailable');
  assert.match(ready.reason, /Mac test build/);
  console.log(JSON.stringify({ nativeApp: true, arch: ready.arch, version: ready.version, localEngine: ready.engine, updater: ready.updater, isolatedData: true }));

  if (process.arch === 'x64') {
    assert.match(ready.error, /Intel Mac/);
    assert.ok(ready.offline);
    assert.ok(!fs.existsSync(path.join(engineRoot, 'engine', 'venv')), 'Intel should not download unsupported runtime');
    console.log('Intel native shell verified: explicit online Studio fallback; unsupported local engine blocked.');
  } else {
    enginePID = ready.pid;
    assert.ok(ready.baseUrl.startsWith('http://127.0.0.1:'), 'Engine must bind loopback');

    // 2. Capabilities + Whisper CPU readiness
    const caps = await call(`(async()=>{const r=await fetch('/api/capabilities');return r.json()})()`);
    assert.equal(caps.ffmpeg?.available, true);
    assert.equal(caps.ffmpeg?.libass, true);
    assert.equal(caps.faster_whisper?.available, true);
    assert.equal(caps.features?.auto_transcription, true);
    assert.equal(caps.features?.timeline_media, true);

    // 3. Synthetic Account A sign-in & Free Mode verification
    const authA = await call(`(async()=>{
      const p={email:'mac-qa-a@example.com',password:'SyntheticMacOnly123!',display_name:'Mac QA A'};
      const post=(u,body)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'include'});
      const r=await post('/auth/register',p);
      const l=await post('/auth/login',p);
      const me=await (await fetch('/auth/me')).json();
      const billing=await (await fetch('/api/billing/status')).json();
      const ck1=await post('/api/billing/checkout',{plan_id:'pro',interval:'month'});
      const ck2=await post('/api/billing/credits/checkout',{pack_id:'pack_60'});
      return {register:r.status,login:l.status,ownerStrong:/^[a-f0-9]{64}$/.test(me.creative_owner_id||''),
        freeMe:me.free_mode,freeBilling:billing.free_mode,usedBefore:me.used,ck1:ck1.status,ck2:ck2.status};
    })()`);
    assert.equal(authA.register, 201);
    assert.equal(authA.login, 200);
    assert.ok(authA.ownerStrong);
    assert.equal(authA.freeMe, true);
    assert.equal(authA.freeBilling, true);
    assert.equal(authA.ck1, 403);
    assert.equal(authA.ck2, 403);
    console.log(JSON.stringify({ signIn: true, freeMode: true, checkoutsBlocked: [authA.ck1, authA.ck2] }));

    // 4. Reload authenticated UI: verify standalone Effects nav removed & Modern Editor / Creative Studio available
    await call('setTimeout(()=>location.reload(),25);true');
    await poll(() => call(`[...document.querySelectorAll('button')].some(b=>(b.innerText||b.title||'').trim()==='Creative Studio')`), 'Authenticated sidebar');
    const navCheck = await call(`(()=>{
      const labels=[...document.querySelectorAll('nav button, aside button')].map(b=>(b.innerText||b.title||'').trim());
      return {hasStandaloneEffects:labels.includes('Effects'),count:labels.length};
    })()`);
    assert.equal(navCheck.hasStandaloneEffects, false, 'Legacy standalone Effects entry should be retired');

    // 5. Real synthetic video import + timed captions + edit + FFmpeg/libass render + ffprobe verification
    const samplePath = path.join(root, 'synthetic-source.mp4');
    execFileSync(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=24:d=3',
      '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=44100:duration=3',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-shortest',
      samplePath,
    ], { timeout: 60000 });
    const sampleB64 = fs.readFileSync(samplePath).toString('base64');
    const transcriptJson = JSON.stringify([
      { text: 'CLIPEX', start: 0.2, end: 0.8 },
      { text: 'native', start: 0.85, end: 1.4 },
      { text: 'macOS', start: 1.45, end: 2.1 },
      { text: 'caption', start: 2.15, end: 2.8 },
    ]);
    const created = await call(`(async()=>{
      const raw=Uint8Array.from(atob(${JSON.stringify(sampleB64)}),c=>c.charCodeAt(0));
      const fd=new FormData();
      fd.append('video',new File([raw],'synthetic-source.mp4',{type:'video/mp4'}));
      fd.append('transcript',${JSON.stringify(transcriptJson)});
      fd.append('caption_mode','auto');
      const r=await fetch('/projects',{method:'POST',body:fd,credentials:'include'});
      return {status:r.status,body:await r.json()};
    })()`, 30000);
    assert.equal(created.status, 202);
    const projectId = created.body.id;
    const projDone = await poll(() => call(`(async()=>{
      const r=await fetch('/projects/'+${JSON.stringify(projectId)});
      if(!r.ok)return false;
      const p=await r.json();
      return ['complete','failed'].includes(p.status)?p:false;
    })()`), 'synthetic project processing', 120000);
    assert.equal(projDone.status, 'complete', projDone.error || 'project failed');

    // Verify edit + ASS captions + integrated overlay + FFmpeg CPU render
    const editRes = await call(`(async()=>{
      const clips=await (await fetch('/projects/'+${JSON.stringify(projectId)}+'/clips')).json();
      const c0=clips[0];
      const endT=Math.min(c0.end, c0.start + 2.2);
      const payload={
        start:c0.start, end:endT, ratio:'9:16', resolution:'720p', fps:24, encoder:'libx264',
        caption_mode:'manual',
        caption_cues:[{start:c0.start+0.1,end:Math.min(endT,c0.start+1.8),text:'CLIPEX MACOS'}],
        brand:{style:'bold',text_overlays:[{text:'CLIPEX',start:c0.start+0.1,end:Math.min(endT,c0.start+1.5),position:'top'}]},
      };
      const r=await fetch('/projects/'+${JSON.stringify(projectId)}+'/clips/1/edits',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'include'
      });
      const body=await r.json();
      const srt=await fetch('/projects/'+${JSON.stringify(projectId)}+'/edits/'+body.revision+'/captions.srt');
      return {clipCount:clips.length,status:r.status,rev:body.revision,srtStatus:srt.status,srtText:await srt.text()};
    })()`, 120000);
    assert.ok(editRes.clipCount >= 1);
    assert.equal(editRes.status, 200);
    assert.ok(editRes.rev);
    assert.equal(editRes.srtStatus, 200);
    assert.match(editRes.srtText, /CLIPEX MACOS/);

    // Download & ffprobe the rendered MP4, and warm the private HTTP cache as Account A
    const editUrl = `/projects/${projectId}/edits/${editRes.rev}/download`;
    const renderedCheck = await call(`(async()=>{
      const full=await fetch(${JSON.stringify(editUrl)},{credentials:'include'});
      const fullCC=full.headers.get('cache-control')||'';
      const bytes=new Uint8Array(await full.arrayBuffer());
      const rng=await fetch(${JSON.stringify(editUrl)},{headers:{Range:'bytes=0-63'},credentials:'include'});
      const rngBytes=new Uint8Array(await rng.arrayBuffer());
      let b64='';for(let i=0;i<bytes.length;i+=8192)b64+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return {fullStatus:full.status,fullCC,fullSize:bytes.length,rangeStatus:rng.status,
        ftyp:String.fromCharCode(...rngBytes.slice(4,8)),b64:btoa(b64)};
    })()`, 30000);
    assert.equal(renderedCheck.fullStatus, 200);
    assert.match(renderedCheck.fullCC, /no-store/i);
    assert.equal(renderedCheck.rangeStatus, 206);
    assert.equal(renderedCheck.ftyp, 'ftyp');
    const renderedPath = path.join(root, 'rendered-edit.mp4');
    fs.writeFileSync(renderedPath, Buffer.from(renderedCheck.b64, 'base64'));
    const probeJson = JSON.parse(execFileSync(ffprobe, [
      '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', renderedPath,
    ], { encoding: 'utf8' }));
    const vStream = (probeJson.streams || []).find(s => s.codec_type === 'video');
    assert.ok(vStream && vStream.codec_name === 'h264', 'Expected rendered H.264 stream');
    assert.ok(Number(probeJson.format?.duration || 0) >= 1.5, 'Rendered MP4 duration too short');

    // Verify free mode did not charge credits
    const usedAfter = await call(`(async()=>(await (await fetch('/auth/me')).json()).used)()`);
    assert.equal(usedAfter, authA.usedBefore, 'Free mode must not deduct processing credits');
    console.log(JSON.stringify({ projectImport: true, captioning: true, editedRender: true, width: vStream.width, height: vStream.height, freeZeroCharge: true }));

    // 6. Account isolation & private HTTP cache no-reuse check (Account A -> logout -> Account B)
    const isolation = await call(`(async()=>{
      await fetch('/auth/logout',{method:'POST',credentials:'include'});
      const pb={email:'mac-qa-b@example.com',password:'SyntheticMacOnly456!',display_name:'Mac QA B'};
      const post=(u,body)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'include'});
      const rb=await post('/auth/register',pb);
      const lb=await post('/auth/login',pb);
      const listB=await (await fetch('/projects',{credentials:'include'})).json();
      const staleDefault=await fetch(${JSON.stringify(editUrl)},{credentials:'include'});
      const staleRange=await fetch(${JSON.stringify(editUrl)},{headers:{Range:'bytes=0-63'},credentials:'include'});
      return {rb:rb.status,lb:lb.status,projectsB:listB.length,staleDefault:staleDefault.status,staleRange:staleRange.status};
    })()`, 20000);
    assert.equal(isolation.rb, 201);
    assert.equal(isolation.lb, 200);
    assert.equal(isolation.projectsB, 0, 'Account B must not see Account A projects');
    assert.ok([401, 403, 404].includes(isolation.staleDefault), `Expected denied default fetch for Account B, got ${isolation.staleDefault}`);
    assert.ok([401, 403, 404].includes(isolation.staleRange), `Expected denied Range fetch for Account B, got ${isolation.staleRange}`);
    console.log(JSON.stringify({ accountIsolation: true, warmedCacheBlocked: [isolation.staleDefault, isolation.staleRange] }));

    // 7. Modern Editor integrated presets check (UI opens editor with integrated effects/presets)
    await call('setTimeout(()=>location.reload(),25);true');
    await poll(() => call(`[...document.querySelectorAll('button')].some(b=>(b.innerText||b.title||'').trim()==='Creative Studio')`), 'Account B authenticated');
    await call(`(()=>{[...document.querySelectorAll('button')].find(b=>(b.innerText||b.title||'').trim()==='Creative Studio').click();return true})()`);
    await poll(() => call(`Boolean(document.querySelector('.kinetic-hero')&&[...document.querySelectorAll('button')].some(b=>/^Photo video/.test(b.innerText.trim())))`), 'Kinetic Creative home');
    await call(`(()=>{[...document.querySelectorAll('button')].find(b=>/^Photo video/.test(b.innerText.trim())).click();return true})()`);
    await poll(() => call(`Boolean(document.querySelector('select[aria-label="Motion"]')&&[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='Render MP4'&&!b.disabled))`), 'local motion controls');
    await call(`(()=>{const b=[...document.querySelectorAll('.kinetic-motion-preset')].find(x=>/Floating card/i.test(x.innerText));if(!b)throw Error('Layered motion unavailable');b.click();
      const f=document.querySelector('input[aria-label="Seconds / page"]');if(f){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(f,'1');f.dispatchEvent(new Event('input',{bubbles:true}));}return true})()`);
    await poll(() => call(`document.querySelector('select[aria-label="Motion"]')?.value==='floating_card'`), 'floating card selected');
    await delay(500);
    await call(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Render MP4'&&!x.disabled);if(!b)throw Error('Missing render');b.click();return true})()`);
    const job = await poll(() => call(`(async()=>{const r=await fetch('/api/creative/video/projects');if(!r.ok)return false;const j=(await r.json()).projects.find(x=>x.motion==='floating_card');return ['complete','failed'].includes(j?.status)?{id:j.id,status:j.status,width:j.width,height:j.height,error:j.error}:false})()`), 'actual UI-created local CPU MP4', 120000);
    assert.equal(job.status, 'complete', job.error);
    assert.ok(job.width > 0 && job.height > 0);
    console.log(JSON.stringify({ creativeMotion: 'floating_card', render: job.status, width: job.width, height: job.height }));
  }

  // 8. Native Mac window close keeps app alive in Dock; second-instance reactivates it
  const page = await target();
  await cdp(page.webSocketDebuggerUrl, 'Runtime.evaluate', { expression: 'setTimeout(()=>window.close(),50);true', returnByValue: true });
  await poll(async () => !(await target()), 'all Mac windows closed', 15000);
  assert.equal(child.exitCode, null, 'Mac dock app quit when last window closed');
  const secondary = spawn(exe, args.filter(x => !x.startsWith('--remote-debugging-port=')), { env, stdio: 'ignore', cwd: path.dirname(exe) });
  try {
    await poll(async () => Boolean(await target()), 'Mac second-instance activation', 15000);
  } finally {
    if (secondary.exitCode === null) secondary.kill();
  }
  assert.equal(child.exitCode, null);
  console.log('Mac close/reopen native lifecycle passed.');
} finally {
  if (child.exitCode === null) {
    try {
      const browser = await fetch('http://127.0.0.1:' + debug + '/json/version', { signal: AbortSignal.timeout(2000) }).then(r => r.json());
      const ws = new WebSocket(browser.webSocketDebuggerUrl);
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 1500);
        ws.onopen = () => { ws.send(JSON.stringify({ id: 1, method: 'Browser.close' })); clearTimeout(timer); resolve(); };
        ws.onerror = () => { clearTimeout(timer); resolve(); };
      });
      ws.close();
    } catch {}
    for (let i = 0; i < 30 && child.exitCode === null; i++) await delay(400);
    if (child.exitCode === null) child.kill();
  }
}

if (enginePID) {
  await delay(800);
  let alive = false;
  try { process.kill(enginePID, 0); alive = true; } catch {}
  assert.ok(!alive, 'Isolated Mac local engine did not stop when the app quit');
}
