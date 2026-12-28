import { afterEach, describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { AssistantSession, publicClips } from './assistantSession';
import { assistantConfig, REVIEW_CLIENTS } from '../shared/assistantConfig';
const fixture=[{clip:1,start:1,end:3,score:57,title:'PRIVATE',words:['PRIVATE'],path:'PRIVATE'},{clip:2,start:3,end:6,score:94}];
const active:AssistantSession[]=[];
afterEach(()=>{while(active.length)active.pop()!.stop();});
const make=()=>{const s=new AssistantSession();active.push(s);return s;};
describe('Single-project local assistant session',()=>{
 it('starts closed, admits only bounded numeric clip metadata',()=>{
    expect(make().status()).toEqual({active:false});expect(JSON.stringify(publicClips(fixture))).not.toContain('PRIVATE');
    for(const bad of [[],[{}],[{clip:1,start:3,end:1,score:0}],[...Array(61)].map((_,i)=>({clip:i+1,start:0,end:1,score:null}))])expect(()=>publicClips(bad)).toThrow();
 });
 it('binds only loopback, rejects wrong session ids, expires even without the timer',async()=>{
   let now=100;const s=new AssistantSession(()=>now);active.push(s);const v=await s.start(fixture);
   const p=connect(v.port,'127.0.0.1');await once(p,'connect');const closed=once(p,'close');p.write(JSON.stringify({op:'hello',session:'wrong'})+'\n');await closed;
   expect(s.status().pairCode).toBeUndefined();now+=15*60_000;expect(s.status()).toEqual({active:false});
 });
 it('launcher configurations reference only the provided local runtime, not a credential',()=>{
  const launch={command:"G:\\A B\\p'y.exe",args:['-I','-B','G:\\p.py','--port','19876','--session','a1234567-0000-0000-0000-000000000001']};
  for(const name of REVIEW_CLIENTS){const s=assistantConfig(name,launch);expect(s.snippet).not.toMatch(/https?:|api_key|bearer|password/i);
   if(name==='Codex CLI'||name==='Claude Code'||name==='OpenCode'){expect(s.snippet).toContain("'G:\\A B\\p''y.exe'");}
   else expect(Object.keys(JSON.parse(s.snippet))).toEqual(['mcpServers']);
  }
 });
 const py=process.env.CLIPEX_TEST_PYTHON||'python';
 it.skipIf(spawnSync(py,['--version']).status!==0)('routes a real Python stdio client through user pairing and scoped export approval',async()=>{
    const s=make(), view=await s.start(fixture);
    const child=spawn(py,['-I','-B',resolve('../clipper/assistant_review_stdio.py'),'--port',String(view.port),'--session',view.session],{stdio:['pipe','pipe','pipe'],windowsHide:true});
    const reader=createInterface({input:child.stdout})[Symbol.asyncIterator]();let seq=0;
    async function rpc(method:string,params:unknown={}){child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++seq,method,params})+'\n');const l=await reader.next();if(l.done)throw Error('Adapter exited');return JSON.parse(l.value);}
    const tool=async(name:string,args:unknown={})=>JSON.parse((await rpc('tools/call',{name,arguments:args})).result.content[0].text);
    try {
      expect((await rpc('initialize',{protocolVersion:'2025-11-25'})).result.protocolVersion).toBe('2025-11-25');
      expect((await rpc('tools/list')).result.tools.map((x:{name:string})=>x.name)).toEqual(['review_status','shared_project','list_clips','export_cut_list','request_clip_export']);
      expect((await tool('list_clips')).error).toBeTruthy();const c=(await tool('review_status')).code;expect(c).toMatch(/^\d{6}$/);
      expect(()=>s.pair('000000',true)).toThrow();s.pair(c,true);expect(await tool('review_status')).toEqual({state:'connected'});
      expect((await tool('shared_project')).clips).toBe(2);expect(await tool('list_clips')).toEqual(publicClips(fixture));
      expect((await tool('export_cut_list')).cuts).toEqual([{clip:1,in:1,out:3},{clip:2,in:3,out:6}]);
      for(const args of [{clips:[]},{clips:[1,1]},{clips:[3]},{clips:[1],path:'private'}])expect((await tool('request_clip_export',args)).error).toBeTruthy();
      expect((await tool('request_clip_export',{clips:[2]})).state).toBe('awaiting_export_approval');
      expect(s.decide('wrong',true)).toBeNull();expect(s.decide(s.status().request!.id,false)).toBeNull();
      await tool('request_clip_export',{clips:[1]});const id=s.status().request!.id;expect(s.decide(id,true)).toEqual({clips:[1]});expect(s.decide(id,true)).toBeNull();
      expect((await tool('publish')).error).toBeTruthy();s.stop();expect((await tool('list_clips')).error).toBeTruthy();
    } finally {child.stdin.end();child.kill();}
 });
});
