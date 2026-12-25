import { describe, expect, it, vi } from 'vitest';
import { EDITOR_TIMEOUT_MESSAGE, loadEditorCore, withEditorDeadline } from './editorLoad';
import type { Clip, ProjectSummary } from './types';

const complete = { id: 'synthetic', status: 'complete' } as ProjectSummary;
const clip = { start: 5, end: 9, words: [] } as Clip;

describe('bounded editor startup', () => {
  it('settles a request that never returns, and aborts its upstream work', async () => {
    vi.useFakeTimers();
    try {
      let requestSignal: AbortSignal | undefined;
      const api = {
        getProject: vi.fn((_id: string, signal?: AbortSignal) => {
          requestSignal = signal;
          return new Promise<ProjectSummary>(() => undefined);
        }),
        getClips: vi.fn(async () => [clip]),
      };
      const promise = loadEditorCore(api, 'synthetic', 1, new AbortController().signal, 100);
      const rejected = expect(promise).rejects.toThrow(EDITOR_TIMEOUT_MESSAGE);
      await vi.advanceTimersByTimeAsync(100);
      await rejected;
      expect(requestSignal?.aborted).toBe(true);
      expect(api.getClips).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('also bounds a stalled clip-list request after project success', async () => {
    vi.useFakeTimers();
    try {
      let requestSignal: AbortSignal | undefined;
      const api = {
        getProject: vi.fn(async () => complete),
        getClips: vi.fn((_id: string, signal?: AbortSignal) => {
          requestSignal = signal;
          return new Promise<Clip[]>(() => undefined);
        }),
      };
      const promise = loadEditorCore(api, 'synthetic', 1, new AbortController().signal, 100);
      const rejected = expect(promise).rejects.toThrow(EDITOR_TIMEOUT_MESSAGE);
      await vi.advanceTimersByTimeAsync(100);
      await rejected;
      expect(requestSignal?.aborted).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it('rejects a completed project with no clips instead of leaving the loading state', async () => {
    await expect(loadEditorCore({ getProject: async () => complete, getClips: async () => [] },
      'synthetic', 1, new AbortController().signal)).rejects.toThrow('no rendered clips');
  });

  it('reports an incomplete project without fetching clips', async () => {
    const getClips = vi.fn(async () => [clip]);
    const project = { ...complete, status: 'processing' } as ProjectSummary;
    const result = await loadEditorCore({ getProject: async () => project, getClips }, 'synthetic', 1, new AbortController().signal);
    expect(result).toEqual({ project, clips: [], clipIndex: 1 });
    expect(getClips).not.toHaveBeenCalled();
  });

  it('loads the selected clip independently of optional preferences and revision history', async () => {
    const second = { ...clip, start: 20, end: 28 };
    const getProject = vi.fn(async () => complete);
    const getClips = vi.fn(async () => [clip, second]);
    const result = await loadEditorCore({ getProject, getClips }, 'synthetic', 2, new AbortController().signal);
    expect(result.clips[result.clipIndex - 1]).toBe(second);
    expect(getProject).toHaveBeenCalledWith('synthetic', expect.any(AbortSignal));
    expect(getClips).toHaveBeenCalledWith('synthetic', expect.any(AbortSignal));
  });

  it('rejects a failed selection and allows the same clip to be loaded again on retry', async () => {
    const getProject = vi.fn().mockRejectedValueOnce(new Error('Engine disconnected')).mockResolvedValueOnce(complete);
    const api = { getProject, getClips: vi.fn(async () => [clip]) };
    await expect(loadEditorCore(api, 'synthetic', 1, new AbortController().signal)).rejects.toThrow('Engine disconnected');
    await expect(loadEditorCore(api, 'synthetic', 1, new AbortController().signal)).resolves.toMatchObject({ clipIndex: 1 });
  });

  it('cancels a pending load promptly when the user leaves', async () => {
    const parent = new AbortController();
    let upstream: AbortSignal | undefined;
    const pending = withEditorDeadline((signal) => {
      upstream = signal;
      return new Promise(() => undefined);
    }, parent.signal);
    await Promise.resolve();
    parent.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(upstream?.aborted).toBe(true);
  });
});
