import { z } from 'zod';
import { request } from './api';

export const STICKMAN_LANES = ['comedy', 'lessons', 'games'] as const;
export const STICKMAN_BEATS = ['hook', 'setup', 'escalation', 'payoff'] as const;
export const STICKMAN_EMOTIONS = ['shock', 'determined', 'worry', 'joy'] as const;
export type StickmanLane = typeof STICKMAN_LANES[number];
export type StickmanBeat = typeof STICKMAN_BEATS[number];
export type StickmanEmotion = typeof STICKMAN_EMOTIONS[number];

export interface StickmanShot {
  beat: StickmanBeat;
  emotion: StickmanEmotion;
  narration: string;
}

export const STICKMAN_API = '/api/native/stickman';
export const MAX_NARRATION_WORDS = 13;
export const MAX_NARRATION_CHARS = 100;
export const countNarrationWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export const EMPTY_SHOTS: StickmanShot[] = STICKMAN_BEATS.map((beat, i) => ({
  beat,
  emotion: STICKMAN_EMOTIONS[i]!,
  narration: '',
}));

export function validStoryboard(title: string, shots: readonly StickmanShot[]): boolean {
  return title.trim().length > 0 && title.trim().length <= 80 && shots.length === 4 &&
    shots.every((shot, i) => shot.beat === STICKMAN_BEATS[i] && STICKMAN_EMOTIONS.includes(shot.emotion)
      && shot.narration.trim().length <= MAX_NARRATION_CHARS
      && countNarrationWords(shot.narration) >= 1 && countNarrationWords(shot.narration) <= MAX_NARRATION_WORDS);
}

const statusSchema = z.object({
  available: z.boolean(),
  mode: z.string().nullable().optional(),
  reason: z.string().optional().nullable(),
  engine: z.string().nullable().optional(),
  story_available: z.boolean().optional(),
  story_reason: z.string().optional().nullable(),
  voices: z.array(z.object({ id: z.string().min(1).max(500), label: z.string(), locale: z.string().optional().nullable(), gender: z.string().optional().nullable() })).optional(),
});

export type StickmanStatus = z.infer<typeof statusSchema>;
const idSchema = z.string().regex(/^[a-f0-9]{32}$/);
const jobSchema = z.object({
  id: idSchema,
  title: z.string().optional(),
  status: z.enum(['running', 'ready', 'failed']),
  stage: z.string().nullable().optional(),
  progress: z.number().min(0).max(100).optional(),
  shot_index: z.number().int().min(0).max(4).optional(),
  error: z.string().nullable().optional(),
  media_url: z.string().nullable().optional(),
  keyframes: z.array(z.object({
    index: z.number().int().min(1).max(4),
    qa_ok: z.boolean().optional(),
    url: z.string().optional(),
  })).max(4).optional(),
});
export type StickmanJob = z.infer<typeof jobSchema>;

export function fullCreatorAvailable(status?: StickmanStatus | null): boolean {
  return status?.available === true && status.mode === 'preset_storyboard' && status.engine === 'local_rig' && status.story_available === true && Boolean(status.voices?.length);
}

export async function getStickmanStatus(signal?: AbortSignal): Promise<StickmanStatus> {
  const result = await request<unknown>(STICKMAN_API + '/status', { signal, cache: 'no-store' });
  return statusSchema.parse(result);
}

export async function startStickman(title: string, lane: StickmanLane, shots: StickmanShot[], characters: 1 | 2, voice: string, captions: boolean, signal?: AbortSignal): Promise<StickmanJob> {
  if (!validStoryboard(title, shots) || !STICKMAN_LANES.includes(lane) || !voice || ![1, 2].includes(characters)) throw Error('Complete the four narration lines first.');
  const result = await request<unknown>(STICKMAN_API + '/jobs', {
    method: 'POST', signal, cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'story', title: title.trim(), lane, characters, voice, beats: shots.map(s => ({ text: s.narration.trim(), emotion: s.emotion })), captions_enabled: captions, acknowledged_presets: true }),
  });
  return jobSchema.parse(result);
}

export async function listStickmanJobs(signal?: AbortSignal): Promise<StickmanJob[]> {
  const result = await request<unknown>(STICKMAN_API + '/jobs', { signal, cache: 'no-store' });
  return z.object({ jobs: z.array(jobSchema).max(12) }).parse(result).jobs;
}

export async function readStickman(id: string, signal?: AbortSignal): Promise<StickmanJob> {
  const result = await request<unknown>(STICKMAN_API + '/jobs/' + idSchema.parse(id), { signal, cache: 'no-store' });
  const job = jobSchema.parse(result);
  if (job.id !== id) throw Error('Unexpected generation job.');
  return job;
}

export function stickmanMediaPath(id: string): string {
  return STICKMAN_API + '/jobs/' + idSchema.parse(id) + '/media';
}

export function stickmanFramePath(id: string, index: number): string {
  return STICKMAN_API + '/jobs/' + idSchema.parse(id) + '/keyframes/' + z.number().int().min(1).max(4).parse(index);
}
