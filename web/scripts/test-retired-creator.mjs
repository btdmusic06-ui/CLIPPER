import test from 'node:test';
import assert from 'node:assert/strict';
import { isRetiredCreatorPath, isNoncanonicalMcpPath, isRetiredCreatorTool, retiredCreatorResponse, guardPublicMcp } from '../lib/retiredCreator.ts';
import { offlineHealth, offlineJsonRpc } from '../lib/engineOffline.ts';

const retiredPaths = [
  '/api/generator', '/api/generator/shorts', '/api/generator/jobs/foo',
  '/gpu/api/generator/youtube', '/api/native/stickman', '/api/native/stickman/jobs/123/media',
  '/gpu/api/native/stickman/jobs', '/api/%67enerator/shorts', '/api%2fgenerator%2fshorts',
  '/gpu/api/native/%73tickman%2fstatus', '/api/%2567enerator/quote', '/api//generator/quote',
  '/api/extra/../generator', '/api/native/x/../stickman', '/gpu/api%5cgenerator%5cshorts',
  '/API/GENERATOR', '/api/generator%3Fignored',
];

test('all public creator paths and encoded aliases are retired', () => {
  for (const path of retiredPaths) assert.equal(isRetiredCreatorPath(path), true, path);
  for (const path of ['/api/capabilities', '/api/native/other', '/api/generator-other', '/api/native/stickman-other', '/gpu/projects/123', '/studio', '/create']) {
    assert.equal(isRetiredCreatorPath(path), false, path);
  }
});

test('MCP canonical paths stay routable, alternate spellings cannot evade route guards', () => {
  for (const path of ['/mcp','/gpu/mcp','/mcpfoo']) assert.equal(isNoncanonicalMcpPath(path), false, path);
  for (const path of ['/m%63p','/gpu/m%63p','/gpu%2fmcp','/gpu/MCP','/mcp/','/mcp%2f']) assert.equal(isNoncanonicalMcpPath(path), true, path);
});

test('retired API returns explicit desktop-only error, no cache and no queued job', async () => {
  const response = retiredCreatorResponse();
  assert.equal(response.status, 410);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  const json = await response.json();
  assert.equal(json.status, 'desktop_only');
  assert.equal(json.queued, false);
  assert.match(json.detail, /CLIPEX Desktop Studio for Windows/);
});

const call = (name, id = 1) => ({jsonrpc:'2.0', id, method:'tools/call', params:{name,arguments:{}}});
test('retired MCP tool calls and mixed JSON-RPC batches fail without fake success', async () => {
  for (const name of ['list_generation_presets','create_storyboard','generate_short','generate_batch','get_generation_job','schedule_youtube_short','get_job_status','regenerate_keyframe','list_batches','native.stickman.jobs','generate-short']) {
    assert.equal(isRetiredCreatorTool(name), true, name);
    const response = guardPublicMcp(JSON.stringify(call(name)));
    assert.equal(response.status, 410);
    const json = await response.json();
    assert.equal(json.id, 1);
    assert.equal(json.error.data.queued, false);
  }
  const mixed = guardPublicMcp(JSON.stringify([call('list_projects',1),call('generate_short',2)]));
  assert.equal(mixed.status, 410);
  assert.deepEqual((await mixed.json()).map(x=>x.id), [1,2]);
  const direct = guardPublicMcp(JSON.stringify({id:3,method:'generate_short'}));
  assert.equal(direct.status,410);
});

test('valid unrelated MCP tools pass and malformed calls do not forward', () => {
  for (const name of ['list_projects','read_project','export_clip','cleanup_video','get_clip_score']) assert.equal(guardPublicMcp(JSON.stringify(call(name))),null,name);
  assert.equal(guardPublicMcp(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})),null);
  assert.equal(guardPublicMcp(JSON.stringify({jsonrpc:'2.0',id:2,result:{roots:[]}})),null);
  assert.equal(guardPublicMcp(JSON.stringify({jsonrpc:'2.0',id:2,error:{code:-32603,message:'Unsupported'}})),null);
  assert.equal(guardPublicMcp(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})),null);
  for (const body of ['','not-json','[]','null','[null]',JSON.stringify(call(['generate_short'])),JSON.stringify({id:1,params:{name:'generate_short'}})]) {
    assert.equal(guardPublicMcp(body).status,400);
  }
});

test('offline responses no longer imply a queued job or success', () => {
  assert.deepEqual(offlineHealth(),{status:'engine_offline',queued:false});
  assert.equal(offlineJsonRpc('{"id":9}').id,9);
  assert.equal(offlineJsonRpc('{"id":9}').error.data.queued,false);
});
