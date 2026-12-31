import { describe, expect, it, vi } from 'vitest';
import { draftClips, titleFromFile, waitUntilEditable } from './editImport';

const wait = async () => {};
const statuses = (...list: string[]) => vi.fn(async () => ({ status: list.length > 1 ? list.shift()! : list[0]!, error: null }));

describe('importing straight to the timeline', () => {
  it('waits for the project to be ready', async () => {
    const getProject = statuses('queued', 'processing', 'complete');
    await expect(waitUntilEditable('p', { getProject, isAlive: () => true, wait })).resolves.toBe(true);
    expect(getProject).toHaveBeenCalledTimes(3);
  });
  it('never opens the editor after the user has moved on', async () => {
    let alive = true;
    const getProject = vi.fn(async () => { alive = false; return { status: 'complete', error: null }; });
    await expect(waitUntilEditable('p', { getProject, isAlive: () => alive, wait })).resolves.toBe(false);
  });
  it('reports a failed import and a very slow one', async () => {
    await expect(waitUntilEditable('p', { getProject: async () => ({ status: 'failed', error: 'Bad file' }), isAlive: () => true, wait })).rejects.toThrow('Bad file');
    await expect(waitUntilEditable('p', { getProject: statuses('processing'), isAlive: () => true, wait, tries: 3 })).rejects.toThrow('My Projects');
  });
  it('titles a project after its file', () => {
    expect(titleFromFile('My holiday.v2.MOV')).toBe('My holiday.v2');
    expect(titleFromFile('.mp4')).toBe('Untitled edit');
  });
});

describe('saved drafts', () => {
  const key = (owner: string, project: string, clip: number) => JSON.stringify([owner, project, clip, 0, 10]);
  it('lists the clips with a draft, for this account only', () => {
    const found = draftClips([key('me', 'p1', 3), key('me', 'p1', 1), key('you', 'p2', 1), 'junk', 7], 'me');
    expect([...found]).toEqual([['p1', [1, 3]]]);
    expect(draftClips([key('me', 'p1', 1)], undefined).size).toBe(0);
  });
});
