import type { Clip, ProjectSummary } from './types';

export const EDITOR_LOAD_TIMEOUT_MS = 15_000;
export const EDITOR_OPTIONAL_TIMEOUT_MS = 10_000;
export const EDITOR_TIMEOUT_MESSAGE = 'The editor could not reach the engine in time. Retry after the clip previews have stopped.';

interface EditorReads {
  getProject(id: string, signal?: AbortSignal): Promise<ProjectSummary>;
  getClips(id: string, signal?: AbortSignal): Promise<Clip[]>;
}

/** A deadline also settles if a browser/proxy ignores request cancellation. */
export function withEditorDeadline<T>(
  read: (signal: AbortSignal) => Promise<T>,
  parent: AbortSignal,
  timeoutMs = EDITOR_LOAD_TIMEOUT_MS,
): Promise<T> {
  const request = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  let cancel: () => void;
  const deadline = new Promise<never>((_, reject) => {
    cancel = () => {
      reject(new DOMException('Editor load cancelled', 'AbortError'));
      request.abort();
    };
    timer = setTimeout(() => {
      reject(new Error(EDITOR_TIMEOUT_MESSAGE));
      request.abort();
    }, timeoutMs);
    parent.addEventListener('abort', cancel, { once: true });
    if (parent.aborted) cancel();
  });
  const result = Promise.resolve().then(() => {
    if (request.signal.aborted) throw new DOMException('Editor load cancelled', 'AbortError');
    return read(request.signal);
  });
  return Promise.race([result, deadline]).finally(() => {
    clearTimeout(timer);
    parent.removeEventListener('abort', cancel);
  });
}

/** Only project state and the actual clip list gate the editor. */
export function loadEditorCore(
  api: EditorReads,
  projectId: string,
  initialClipIndex: number,
  signal: AbortSignal,
  timeoutMs = EDITOR_LOAD_TIMEOUT_MS,
): Promise<{ project: ProjectSummary; clips: Clip[]; clipIndex: number }> {
  return withEditorDeadline(async (requestSignal) => {
    const project = await api.getProject(projectId, requestSignal);
    if (!project || typeof project.status !== 'string') throw new Error('The engine returned an invalid project. Retry.');
    if (project.status !== 'complete') return { project, clips: [], clipIndex: 1 };

    const clips = await api.getClips(projectId, requestSignal);
    if (!Array.isArray(clips) || clips.length === 0) {
      throw new Error('This project has no rendered clips to edit. Go back to the project or retry.');
    }
    const requested = Number.isFinite(initialClipIndex) ? Math.trunc(initialClipIndex) : 1;
    const clipIndex = Math.max(1, Math.min(clips.length, requested));
    const clip = clips[clipIndex - 1];
    if (!clip || !Number.isFinite(clip.start) || !Number.isFinite(clip.end) || clip.end <= clip.start || !Array.isArray(clip.words)) {
      throw new Error('The selected clip is not ready to edit. Retry or return to clips.');
    }
    return { project, clips, clipIndex };
  }, signal, timeoutMs);
}
