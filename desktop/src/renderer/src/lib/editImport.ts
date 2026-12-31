import type { ProjectSummary } from './types';

const FAILED = new Set(['error', 'failed', 'canceled', 'needs_source']);
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Waits until an imported video can be opened on the timeline. False when the caller has gone. */
export async function waitUntilEditable(
  id: string,
  { getProject, isAlive, wait = pause, tries = 900 }: {
    getProject: (id: string) => Promise<Pick<ProjectSummary, 'status' | 'error'>>;
    isAlive: () => boolean;
    wait?: (ms: number) => Promise<void>;
    tries?: number;
  },
): Promise<boolean> {
  for (let i = 0; i < tries; i += 1) {
    if (!isAlive()) return false;
    const project = await getProject(id);
    if (!isAlive()) return false;
    if (project.status === 'complete') return true;
    if (FAILED.has(project.status)) throw new Error(project.error || 'This video could not be prepared for editing.');
    await wait(1000);
  }
  throw new Error('This video is still being prepared. It will appear in My Projects when it is ready.');
}

/** File name without its extension, as a project title. */
export function titleFromFile(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Untitled edit';
}

/**
 * Clips with a saved timeline draft, from the editor's own draft keys
 * (`[owner, project, clip, start, end]`). Other accounts' drafts are never listed.
 */
export function draftClips(keys: readonly unknown[], owner: string | undefined): Map<string, number[]> {
  const found = new Map<string, number[]>();
  if (!owner) return found;
  for (const key of keys) {
    try {
      const [who, project, clip] = JSON.parse(String(key)) as unknown[];
      if (who !== owner || typeof project !== 'string' || !Number.isSafeInteger(clip) || (clip as number) < 1) continue;
      const clips = found.get(project) ?? [];
      if (!clips.includes(clip as number)) found.set(project, [...clips, clip as number].sort((a, b) => a - b));
    } catch {
      /* not a draft key */
    }
  }
  return found;
}
