import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Shared workspace JavaScript module.
import { boundedOpening, openProject } from './project.js';

const mocks = vi.hoisted(() => ({
  getProject: vi.fn(), getClips: vi.fn(), getSession: vi.fn(), getCapabilities: vi.fn(),
  getRevisions: vi.fn(), listEditorAssets: vi.fn(), listClipDubs: vi.fn(),
  prepareCaptionPreview: vi.fn(), readDraft: vi.fn(), attachLocal: vi.fn(() => ({})),
}));
vi.mock('../lib/api', () => mocks);
vi.mock('./drafts.js', () => mocks);

const pid='1'.repeat(32), owner='a'.repeat(64), account={creative_owner_id:owner};
const auth={authenticated:true,account}, source={start:0,end:2,title:'Synthetic clip',words:[],caption_mode:'source'};
const caps={features:{manual_caption_cues:true,timeline_media:true,resolutions:['1080p']}};
const props={projectId:pid,index:1,account,caps};
let seeks=0, missing=false, cleanDuration=2;
class FakeMetadataVideo extends EventTarget {
  videoWidth=320; videoHeight=180; duration=2;
  set src(v:string){ this.duration=v.endsWith('/caption-preview')?cleanDuration:2; queueMicrotask(() => this.dispatchEvent(new Event(missing?'error':'loadedmetadata'))); }
  set currentTime(_v:number){ seeks++; throw Error('Thumbnail seeks are not part of opening'); }
  removeAttribute(){} load(){}
}

beforeEach(()=>{
  vi.resetAllMocks();seeks=0;missing=false;cleanDuration=2;
  vi.stubGlobal('document',{createElement:(kind:string)=>{expect(kind).toBe('video');return new FakeMetadataVideo()}});
  mocks.getProject.mockResolvedValue({id:pid,title:'Synthetic'});
  mocks.getClips.mockResolvedValue([source]);mocks.getSession.mockResolvedValue(auth);
  mocks.getRevisions.mockResolvedValue([]);mocks.listEditorAssets.mockResolvedValue([]);mocks.listClipDubs.mockResolvedValue([]);
  mocks.readDraft.mockResolvedValue(null);mocks.attachLocal.mockReturnValue({});
});
afterEach(()=>{ vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('Editor opening stages',()=>{
  it('reveals verified metadata, never seeks thumbnail before opening',async()=>{
    const seen:any[]=[];
    const result=await openProject(props,new AbortController().signal,new Set(),(details:unknown)=>seen.push(details));
    expect(seen[0]).toMatchObject({name:'Synthetic clip',seconds:2});
    expect(result.assets.source).toMatchObject({duration:2,width:320,height:180});
    expect(seeks).toBe(0);
    expect(mocks.getSession).toHaveBeenCalledTimes(3);
  });
  it('lets a new clip explicitly skip optional clean-source prep, not fake captions',async()=>{
    mocks.getClips.mockResolvedValue([{...source,words:[{start:0,end:.3,text:'Test'}],caption_mode:'generate'}]);
    mocks.prepareCaptionPreview.mockImplementation(()=>new Promise(()=>{}));
    let opted=false;
    const result=await openProject(props,new AbortController().signal,new Set(),(details:any)=>{
      if(details.canUseOriginal){opted=true;details.useOriginal();}
    });
    expect(opted).toBe(true);
    expect(result.clean).toBe(false);expect(result.cues).toEqual([]);expect(seeks).toBe(0);
  });
  it('protects a saved clean-source draft if its proxy cannot be prepared',async()=>{
    const saved={name:'Existing draft',ratio:'16:9',clips:[{asset:'source',span:1,speed:1}],layers:[]};
    mocks.readDraft.mockResolvedValue({project:saved,clean:true,files:[]});
    mocks.prepareCaptionPreview.mockRejectedValue(Error('Unavailable'));
    const seen:any[]=[];
    await expect(openProject(props,new AbortController().signal,new Set(),(d:unknown)=>seen.push(d))).rejects.toThrow('saved draft needs');
    expect(seen.some(d=>d.draft?.name==='Existing draft')).toBe(true);
    expect(seen.some(d=>d.canUseOriginal)).toBe(false);
    expect(saved).toEqual({name:'Existing draft',ratio:'16:9',clips:[{asset:'source',span:1,speed:1}],layers:[]});
  });
  it('does not silently use the original if clean-source support is missing',async()=>{
    mocks.getClips.mockResolvedValue([{...source,words:[{start:0,end:.3,text:'Test'}],caption_mode:'generate'}]);
    const noClean={...props,caps:{features:{manual_caption_cues:false}}};
    await expect(openProject(noClean,new AbortController().signal,new Set())).rejects.toThrow('could not verify a clean editing source');
    expect(mocks.prepareCaptionPreview).not.toHaveBeenCalled();expect(mocks.attachLocal).not.toHaveBeenCalled();
  });
  it('does not silently switch to original when clean preparation fails for a new clip',async()=>{
    mocks.getClips.mockResolvedValue([{...source,words:[{start:0,end:.3,text:'Test'}],caption_mode:'generate'}]);
    mocks.prepareCaptionPreview.mockRejectedValue(Error('Unavailable'));
    const seen:any[]=[];
    await expect(openProject(props,new AbortController().signal,new Set(),(d:unknown)=>seen.push(d))).rejects.toThrow('clean editing source could not be prepared');
    expect(seen.some(d=>d.canUseOriginal)).toBe(true);
    expect(mocks.attachLocal).not.toHaveBeenCalled();
  });
  it('does not restore saved clean draft trim against a mismatched source duration',async()=>{
    const saved={name:'Existing draft',ratio:'16:9',clips:[{asset:'source',in:.6,span:1,speed:1}],layers:[]};
    mocks.readDraft.mockResolvedValue({project:saved,clean:true,files:[]});
    mocks.prepareCaptionPreview.mockResolvedValue({download:`/projects/${pid}/clips/1/caption-preview`});
    cleanDuration=1;
    await expect(openProject(props,new AbortController().signal,new Set())).rejects.toThrow('length does not match');
    expect(mocks.attachLocal).not.toHaveBeenCalled();
    expect(saved.clips[0]).toMatchObject({in:.6,span:1});
  });
  it('rejects mismatched clean clock for an explicit saved revision',async()=>{
    const revision='e'.repeat(32);
    mocks.getClips.mockResolvedValue([{...source,words:[{start:0,end:.3,text:'Test'}],caption_mode:'generate'}]);
    mocks.getRevisions.mockResolvedValue([{revision,spec:{index:1}}]);
    mocks.prepareCaptionPreview.mockResolvedValue({download:`/projects/${pid}/clips/1/caption-preview`});
    cleanDuration=1;
    const seen:any[]=[];
    await expect(openProject({...props,restoreRevision:revision},new AbortController().signal,new Set(),(d:unknown)=>seen.push(d))).rejects.toThrow('length does not match');
    expect(seen.some(d=>d.canUseOriginal)).toBe(false);
  });
  it('retains the saved trim when the verified clean source clock matches',async()=>{
    const saved={name:'Existing draft',ratio:'16:9',clips:[{asset:'source',in:.6,span:1,speed:1}],layers:[]};
    mocks.readDraft.mockResolvedValue({project:saved,clean:true,files:[]});
    mocks.prepareCaptionPreview.mockResolvedValue({download:`/projects/${pid}/clips/1/caption-preview`});
    const result=await openProject(props,new AbortController().signal,new Set());
    expect(result.clean).toBe(true);expect(result.aligned).toBe(true);expect(result.project).toEqual(saved);
  });
  it('reports a missing media source rather than an editable empty clip',async()=>{
    missing=true;mocks.prepareCaptionPreview.mockRejectedValue(Error('Unavailable'));
    await expect(openProject(props,new AbortController().signal,new Set())).rejects.toThrow('Unable to load the clip');
  });
  it('never reveals a previous owner draft on initial identity mismatch',async()=>{
    mocks.getSession.mockResolvedValue({authenticated:true,account:{creative_owner_id:'b'.repeat(64)}});
    const reveal=vi.fn();
    await expect(openProject(props,new AbortController().signal,new Set(),reveal)).rejects.toThrow('session changed');
    expect(reveal).not.toHaveBeenCalled();expect(mocks.readDraft).not.toHaveBeenCalled();expect(mocks.getProject).not.toHaveBeenCalled();
  });
  it('checks identity again after media preparation',async()=>{
    mocks.getSession.mockResolvedValueOnce(auth).mockResolvedValueOnce(auth).mockResolvedValueOnce({authenticated:false});
    await expect(openProject(props,new AbortController().signal,new Set())).rejects.toThrow('session changed');
  });
  it('does not publish clip metadata if the account changes during project requests',async()=>{
    mocks.getSession.mockResolvedValueOnce(auth).mockResolvedValueOnce({authenticated:false});
    const reveal=vi.fn();
    await expect(openProject(props,new AbortController().signal,new Set(),reveal)).rejects.toMatchObject({code:'SESSION_CHANGED'});
    expect(reveal).not.toHaveBeenCalled();expect(mocks.readDraft).not.toHaveBeenCalled();
  });
  it('does not reveal a saved draft name when identity changes during its local read',async()=>{
    const saved={name:'Private previous owner draft',ratio:'16:9',clips:[{asset:'source',span:1,speed:1}],layers:[]};
    mocks.readDraft.mockResolvedValue({project:saved,files:[]});
    mocks.getSession.mockResolvedValueOnce(auth).mockResolvedValueOnce(auth).mockResolvedValueOnce({authenticated:false});
    const seen:any[]=[];
    await expect(openProject(props,new AbortController().signal,new Set(),(d:unknown)=>seen.push(d))).rejects.toMatchObject({code:'SESSION_CHANGED'});
    expect(seen.some(d=>d.draft)).toBe(false);
  });
  it('classifies a final identity timeout or network failure as unverified, so no old details remain',async()=>{
    vi.useFakeTimers();
    mocks.getSession.mockResolvedValueOnce(auth).mockResolvedValueOnce(auth).mockImplementationOnce(()=>new Promise(()=>{}));
    const pending=openProject(props,new AbortController().signal,new Set());
    const asserted=expect(pending).rejects.toMatchObject({code:'SESSION_CHANGED'});
    await vi.runAllTimersAsync();await asserted;
    mocks.getSession.mockResolvedValueOnce(auth).mockResolvedValueOnce(auth).mockRejectedValueOnce(Error('Connection failed'));
    await expect(openProject(props,new AbortController().signal,new Set())).rejects.toMatchObject({code:'SESSION_CHANGED'});
  });
  it('aborts waiting for draft or media when leaving the editor',async()=>{
    const controller=new AbortController(), reveal=vi.fn();
    mocks.readDraft.mockImplementation(()=>new Promise(()=>{}));
    const pending=openProject(props,controller.signal,new Set(),reveal);
    const assertion=expect(pending).rejects.toThrow();
    await Promise.resolve();controller.abort();await assertion;
  });
  it('bounds tasks that never resolve and cancels their signals',async()=>{
    vi.useFakeTimers();let child:AbortSignal|undefined;
    const pending=boundedOpening(new AbortController().signal,50,'Timed out', (s:AbortSignal)=>{
      child=s;return new Promise(()=>{});
    });
    const asserted=expect(pending).rejects.toThrow('Timed out');
    await vi.advanceTimersByTimeAsync(60);await asserted;
    expect(child?.aborted).toBe(true);
  });
  it('waits past 5s for cold-start capabilities when props.caps is not yet loaded',async()=>{
    vi.useFakeTimers();
    mocks.getCapabilities.mockImplementation((_refresh:boolean, sig?:AbortSignal)=>new Promise((resolve,reject)=>{
      const t=setTimeout(()=>resolve(caps), 8000);
      sig?.addEventListener('abort',()=>{clearTimeout(t);reject(new Error('Aborted'));},{once:true});
    }));
    const pending=openProject({...props,caps:null},new AbortController().signal,new Set());
    await vi.advanceTimersByTimeAsync(8500);
    const result=await pending;
    expect(result.features.timeline_media).toBe(true);
    expect(result.allowedResolutions).toEqual(['1080p']);
  });
});
