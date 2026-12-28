import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_SHOTS, fullCreatorAvailable, getStickmanStatus, listStickmanJobs, readStickman, startStickman, stickmanFramePath, stickmanMediaPath, validStoryboard } from './stickmanCreator';

const id = 'a'.repeat(32);
const ready = { available: true, story_available: true, engine: 'local_rig', mode: 'preset_storyboard', voices: [{ id: 'local:fixture', label: 'Fixture voice' }] };
const shots = EMPTY_SHOTS.map(s => ({ ...s, narration: 'A short original line.' }));
afterEach(() => vi.unstubAllGlobals());

describe('native Stickman Creator', () => {
  it('fails closed until the complete local storyboard renderer confirms a real voice', () => {
    expect(fullCreatorAvailable()).toBe(false);
    expect(fullCreatorAvailable({ ...ready, story_available: false })).toBe(false);
    expect(fullCreatorAvailable({ ...ready, voices: [] })).toBe(false);
    expect(fullCreatorAvailable({ ...ready, mode: 'silent_preset' })).toBe(false);
    expect(fullCreatorAvailable({ ...ready, engine: 'cloud' })).toBe(false);
    expect(fullCreatorAvailable(ready)).toBe(true);
  });

  it('requires exactly four ordered short narration lines within bounds', () => {
    expect(validStoryboard('Original title', shots)).toBe(true);
    expect(validStoryboard('', shots)).toBe(false);
    expect(validStoryboard('a'.repeat(81), shots)).toBe(false);
    expect(validStoryboard('Title', shots.slice(1))).toBe(false);
    expect(validStoryboard('Title', [...shots].reverse())).toBe(false);
    expect(validStoryboard('Title', shots.map(s => ({...s,narration:'word '.repeat(14)})))).toBe(false);
    expect(validStoryboard('Title', shots.map(s => ({...s,narration:'w'.repeat(101)})))).toBe(false);
  });

  it('uses only the private route and exact local-only payload; does not send arbitrary notes, URLs, paid settings or publishing data', async () => {
    const fetch = vi.fn(async () => Response.json({ id, status: 'running' }));
    vi.stubGlobal('fetch', fetch);
    await startStickman(' Title ', 'comedy', shots, 2, 'local:fixture', true);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe('/api/native/stickman/jobs');
    expect(options).toMatchObject({method:'POST', credentials:'include', cache:'no-store'});
    expect(JSON.parse(String(options.body))).toEqual({
      mode:'story', title:'Title', lane:'comedy', characters:2, voice:'local:fixture',
      beats:shots.map(s=>({text:s.narration,emotion:s.emotion})), captions_enabled:true, acknowledged_presets:true,
    });
  });

  it('rejects fake queued/offline job, mismatched job id, invalid media and keyframe path parameters', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ id, status: 'engine_offline', queued: true }));
    await expect(startStickman('Title','games',shots,1,'local:fixture',true)).rejects.toThrow();
    vi.stubGlobal('fetch', async () => Response.json({ id: 'b'.repeat(32), status: 'ready' }));
    await expect(readStickman(id)).rejects.toThrow('Unexpected generation job');
    expect(()=>stickmanMediaPath('https://example.invalid')).toThrow();
    expect(()=>stickmanFramePath(id,5)).toThrow();
    expect(stickmanMediaPath(id)).toBe('/api/native/stickman/jobs/'+id+'/media');
    expect(stickmanFramePath(id,1)).toBe('/api/native/stickman/jobs/'+id+'/keyframes/1');
  });

  it('recovers only bounded, validated recent jobs through the native owner route', async () => {
    const fetch = vi.fn(async () => Response.json({jobs:[{id,status:'ready',title:'Original Short',media_url:'/api/native/stickman/jobs/'+id+'/media'}]}));
    vi.stubGlobal('fetch', fetch);
    expect(await listStickmanJobs()).toEqual([{id,status:'ready',title:'Original Short',media_url:'/api/native/stickman/jobs/'+id+'/media'}]);
    expect(fetch).toHaveBeenCalledWith('/api/native/stickman/jobs',expect.objectContaining({credentials:'include',cache:'no-store'}));
    vi.stubGlobal('fetch', async () => Response.json({jobs:Array(13).fill({id,status:'ready'})}));
    await expect(listStickmanJobs()).rejects.toThrow();
  });

  it('reads status via authenticated native route and rejects malformed status', async () => {
    const fetch = vi.fn(async () => Response.json(ready));
    vi.stubGlobal('fetch', fetch);
    expect(fullCreatorAvailable(await getStickmanStatus())).toBe(true);
    expect(fetch).toHaveBeenCalledWith('/api/native/stickman/status', expect.objectContaining({credentials:'include',cache:'no-store'}));
    vi.stubGlobal('fetch', async () => Response.json({available:'yes'}));
    await expect(getStickmanStatus()).rejects.toThrow();
  });
});
