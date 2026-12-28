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
let seeks=0, missing=false;
class FakeMetadataVideo extends EventTarget {
  videoWidth=320; videoHeight=180; duration=2;
  set src(_v:string){ queueMicrotask(() => this.dispatchEvent(new Event(missing?'error':'loadedmetadata'))); }
  set currentTime(_v:number){ seeks++; throw Error('Thumbnail seeks are not part of opening'); }
  removeAttribute(){} load(){}
}

beforeEach(()=>{
  vi.resetAllMocks();seeks=0;missing=false;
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
    expect(mocks.getSession).toHaveBeenCalledTimes(2);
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
  it('reports a missing media source rather than an editable empty clip',async()=>{
    missing=true;mocks.prepareCaptionPreview.mockRejectedValue(Error('Unavailable'));
    await expect(openProject(props,new AbortController().signal,new Set())).rejects.toThrow('Unable to load the clip');
  });
  it('never reveals a previous owner draft on initial identity mismatch',async()=>{
    mocks.getSession.mockResolvedValue({authenticated:true,account:{creative_owner_id:'b'.repeat(64)}});
    const reveal=vi.fn();
    await expect(openProject(props,new AbortController().signal,new Set(),reveal)).rejects.toThrow('session changed');
    expect(reveal).not.toHaveBeenCalled();expect(mocks.readDraft).not.toHaveBeenCalled();
  });
  it('checks identity again after media preparation',async()=>{
    mocks.getSession.mockResolvedValueOnce(auth).mockResolvedValueOnce({authenticated:false});
    await expect(openProject(props,new AbortController().signal,new Set())).rejects.toThrow('session changed');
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
});
