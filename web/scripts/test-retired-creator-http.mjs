// Integration fixture: run only after an isolated production build with CLIPPER_API_URL
// set to http://127.0.0.1:39176. No real engine, user account, or public service is contacted.
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const cwd = dirname(dirname(fileURLToPath(import.meta.url)));
const fixturePort = 39176;
const sitePort = 39177;
const forwarded = [];
const fixture = createServer((req, res) => {
  forwarded.push({ path: req.url, method: req.method });
  req.resume();
  res.writeHead(200, {'content-type':'application/json'});
  res.end(JSON.stringify({fixture:true, path:req.url}));
});
fixture.listen(fixturePort, '127.0.0.1');
await once(fixture, 'listening');
const child = spawn(process.execPath, [join(cwd,'node_modules','next','dist','bin','next'),'start','-H','127.0.0.1','-p',String(sitePort)], {
  cwd, windowsHide:true, env:{...process.env,CLIPPER_API_URL:`http://127.0.0.1:${fixturePort}`,CLIPPER_GPU_KEY:process.env.QA_GPU_KEY || '',NEXT_TELEMETRY_DISABLED:'1'},
  stdio:['ignore','pipe','pipe'],
});
let logs='';
child.stdout.on('data', x=>{ logs+=x; });
child.stderr.on('data', x=>{ logs+=x; });
function send(path, method='GET', payload) {
  return new Promise((resolve,reject)=>{
    const body=payload===undefined ? null : typeof payload==='string' ? payload : JSON.stringify(payload);
    const req=request({hostname:'127.0.0.1',port:sitePort,path,method,headers:{'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)','content-type':'application/json',...(body===null?{}:{'content-length':Buffer.byteLength(body)})}},res=>{
      const chunks=[]; res.on('data',c=>chunks.push(c)); res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error',reject); req.setTimeout(8000,()=>req.destroy(new Error('Local HTTP timeout'))); req.end(body??undefined);
  });
}
const wait = (ms)=>new Promise(resolve=>setTimeout(resolve,ms));
const call = (name,id=1)=>({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:{}}});
let checks=0;
try {
  let page;
  for (let i=0;i<60;i++) {
    if (child.exitCode!==null) throw new Error('Production test server exited: '+logs);
    try { page=await send('/create'); if (page.status===200) break; } catch {}
    await wait(250);
  }
  assert.equal(page?.status,200,logs);
  assert.match(page.body,/Stickman Creator is in Desktop Studio/);
  assert.match(page.body,/Download for Windows/);
  assert.match(page.body,/noindex/);
  assert.doesNotMatch(page.body,/Generate Short|Schedule on YouTube|href="\/create"|engine_offline/);
  checks++;
  const paths=['/api/generator','/api/generator/shorts','/api/generator/batches','/api/generator/job','/api/generator/keyframe','/api/generator/quote','/api/generator/regenerate','/api/generator/youtube','/api/generator/unknown/nested','/api/native/stickman','/api/native/stickman/status','/api/native/stickman/jobs/123/media','/gpu/api/generator/youtube','/gpu/api/native/stickman/jobs','/api/%67enerator/shorts','/api%2fgenerator%2fshorts','/api/%2567enerator/batches','/gpu/api%5cgenerator%5cshorts','/gpu/api/native/%73tickman%2fstatus','/m%63p','/gpu/m%63p'];
  for (const path of paths) for (const method of ['GET','POST','OPTIONS']) {
    const response=await send(path,method,method==='POST'?{}:undefined);
    assert.equal(response.status,410,`${method} ${path}: ${response.status} ${response.body.slice(0,200)}`);
    const json=JSON.parse(response.body);
    assert.equal(json.status,'desktop_only',path); assert.equal(json.queued,false,path);
    assert.match(response.headers['cache-control'],/no-store/);
    checks++;
  }
  const head=await send('/api/generator/shorts','HEAD'); assert.equal(head.status,410); checks++;
  for (const path of ['/mcp','/gpu/mcp']) for (const name of ['list_generation_presets','create_storyboard','generate_short','generate_batch','get_generation_job','schedule_youtube_short','get_job_status','regenerate_keyframe','list_batches']) {
    const response=await send(path,'POST',call(name));
    assert.equal(response.status,410,`${path} ${name}: ${response.body}`);
    assert.equal(JSON.parse(response.body).error.data.queued,false); checks++;
  }
  for (const path of ['/mcp','/gpu/mcp']) {
    const response=await send(path,'POST',[call('list_projects',1),call('generate_short',2)]);
    assert.equal(response.status,410); assert.equal(JSON.parse(response.body)[1].error.data.queued,false); checks++;
  }
  assert.deepEqual(forwarded,[], 'A retired path escaped to the mock engine');
  const relay=await send('/gpu/mcp','POST',call('list_projects'));
  assert.equal(relay.status,503); assert.equal(JSON.parse(relay.body).queued,false); checks++;
  for(const path of ['/mcp','/gpu/mcp']) {
    const oversized=await send(path,'POST','x'.repeat(512001));
    assert.equal(oversized.status,413,`${path} oversized body`); checks++;
  }
  assert.deepEqual(forwarded,[], 'An unauthenticated queue request or oversized body escaped');
  assert.equal(page.headers['x-content-type-options'],'nosniff'); checks++;
  const allowed=await send('/mcp','POST',call('list_projects'));
  assert.equal(allowed.status,200); assert.equal(JSON.parse(allowed.body).fixture,true); checks++;
  const response=await send('/mcp','POST',{jsonrpc:'2.0',id:32,result:{roots:[]}});
  assert.equal(response.status,200); assert.equal(JSON.parse(response.body).fixture,true); checks++;
  const cap=await send('/api/capabilities');
  const gateway=process.env.QA_GATEWAY==='1';
  if(gateway){
    if(process.env.QA_GPU_KEY){assert.equal(cap.status,401); assert.match(cap.body,/Sign in with an approved account/);}
    else{assert.equal(cap.status,503); assert.match(cap.body,/GPU bridge unavailable/);}
  }
  else {assert.equal(cap.status,200); assert.equal(JSON.parse(cap.body).fixture,true);}
  checks++;
  const health=await send('/health'); assert.equal(health.status,200); assert.equal(JSON.parse(health.body).fixture,true); checks++;
  assert.deepEqual(forwarded,[{path:'/mcp',method:'POST'},{path:'/mcp',method:'POST'},...(gateway?[]:[{path:'/api/capabilities',method:'GET'}]),{path:'/health',method:'GET'}]);
  const sitemap=await send('/sitemap.xml'); assert.equal(sitemap.status,200); assert.doesNotMatch(sitemap.body,/chaseros\.eu\/create</); assert.match(sitemap.body,/chaseros\.eu\/download</); checks++;
  console.log(JSON.stringify({passed:checks,retiredForwarded:0,unrelatedForwarded:forwarded,publicLegacyPage:'desktop_notice',nextLogs:logs.split('\n').filter(x=>x.includes('Ready')).join(' ')},null,2));
} finally {
  if(child.exitCode===null){ child.kill(); await Promise.race([once(child,'exit'),wait(3000)]); }
  await new Promise(resolve=>fixture.close(resolve));
}
