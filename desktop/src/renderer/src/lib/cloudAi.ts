import { jsonRequest, request } from './api';
import type { ScriptDraft } from './types';

export type CloudProviderId = 'gemini' | 'claude' | 'openai' | 'grok' | 'groq';
export type CloudProvider = {
  id: CloudProviderId;
  label: string;
  configured: boolean;
  masked_key?: string;
  role?: 'director';
  tier?: 'primary' | 'additional';
  model: string;
  host: string;
};

export type HiggsfieldMode = 'text_to_video' | 'image_to_video';

export type HiggsfieldModel = {
  id: string;
  label: string;
  family: string;
  mode: HiggsfieldMode;
  requires_media_upload: boolean;
  resolutions: string[];
  default_resolution: string;
  aspect_ratios: string[];
  default_aspect_ratio: string;
  durations: number[];
  default_duration: number;
  rates_per_sec_usd: Record<string, number>;
  default_estimated_cost_usd: number;
  pricing_source: string;
};

export type CloudVideoStatus = {
  available: boolean;
  owner_scope: string;
  provider: 'higgsfield';
  label: string;
  host: string;
  docs_url: string;
  pricing_url: string;
  configured: boolean;
  masked_key: string;
  updated_at: number | null;
  max_cost_cap_usd: number;
  models: HiggsfieldModel[];
};

export type CloudStatus = {
  available: boolean;
  owner_scope: string;
  max_output_tokens: number;
  providers: CloudProvider[];
  video?: CloudVideoStatus;
};

export type StoryOptions = {
  style: string;
  tone: string;
  language: string;
  mode: 'generate' | 'rewrite';
  scene_count: number;
};

export type CloudVideoEstimate = {
  provider: 'higgsfield';
  host: string;
  model_id: string;
  label: string;
  mode: HiggsfieldMode;
  requires_media_upload: boolean;
  duration_s: number;
  resolution: string;
  aspect_ratio: string;
  rate_per_sec_usd: number;
  estimated_cost_usd: number;
  pricing_source: string;
  billing_notice: string;
};

export type CloudVideoJobStatus = 'queued' | 'in_progress' | 'completed' | 'failed' | 'nsfw' | 'canceled';

export type CloudVideoJob = {
  id: string;
  provider: 'higgsfield';
  model_id: string;
  model_label: string;
  mode: HiggsfieldMode;
  prompt: string;
  duration_s: number;
  resolution: string;
  aspect_ratio: string;
  estimated_cost_usd: number;
  cost_cap_usd: number;
  request_id: string;
  status: CloudVideoJobStatus;
  error: string;
  has_media: boolean;
  editor_project_id: string;
  created_at: number;
  updated_at: number;
};

export type CreateCloudVideoParams = {
  owner_scope: string;
  model_id: string;
  prompt: string;
  duration_s: number;
  resolution: string;
  aspect_ratio: string;
  consent: true;
  max_estimated_cost_usd: number;
  media_upload_consent?: boolean;
  reference_image?: File | null;
};

export const HOSTED_BYOK_BLOCKED_MESSAGE =
  'Hosted Studio BYOK is blocked because secure per-account key execution independent of the owner PC is not enabled in this deployment. Use CLIPEX Windows Desktop for OS-encrypted per-account AI Director and Premium Video (Higgsfield) keys.';

const BASE = '/api/native/cloud-ai';

export const cloudAiApi = {
  status: () => request<CloudStatus>(BASE),
  save: (provider: CloudProviderId, model: string, key: string, owner_scope: string) =>
    jsonRequest<CloudStatus>(BASE, 'PUT', { provider, model, key, owner_scope }),
  remove: (provider: CloudProviderId, owner_scope: string) =>
    jsonRequest<CloudStatus>(BASE + '/' + encodeURIComponent(provider), 'DELETE', { owner_scope }),
  start: (choice: CloudProvider, description: string, seconds: number, options: StoryOptions, owner_scope: string) =>
    jsonRequest<ScriptDraft>(BASE + '/script-drafts', 'POST', {
      provider: choice.id,
      model: choice.model,
      consent: true,
      description,
      seconds,
      owner_scope,
      ...options,
    }),
  get: (id: string) => request<ScriptDraft>(BASE + '/script-drafts/' + encodeURIComponent(id)),
  saveVideoKey: (key: string, owner_scope: string) =>
    jsonRequest<CloudStatus>(BASE + '/video/key', 'PUT', { key, owner_scope }),
  removeVideoKey: (owner_scope: string) =>
    jsonRequest<CloudStatus>(BASE + '/video/key', 'DELETE', { owner_scope }),
  estimateVideo: (model_id: string, duration_s: number, resolution: string, aspect_ratio: string) =>
    jsonRequest<CloudVideoEstimate>(BASE + '/video/estimate', 'POST', {
      model_id,
      duration_s,
      resolution,
      aspect_ratio,
    }),
  listVideoJobs: () => request<{ jobs: CloudVideoJob[] }>(BASE + '/video/jobs'),
  createVideoJob: (params: CreateCloudVideoParams) => {
    if (params.reference_image) {
      const form = new FormData();
      form.append('owner_scope', params.owner_scope);
      form.append('model_id', params.model_id);
      form.append('prompt', params.prompt);
      form.append('duration_s', String(params.duration_s));
      form.append('resolution', params.resolution);
      form.append('aspect_ratio', params.aspect_ratio);
      form.append('consent', params.consent ? 'true' : 'false');
      form.append('max_estimated_cost_usd', String(params.max_estimated_cost_usd));
      form.append('media_upload_consent', params.media_upload_consent ? 'true' : 'false');
      form.append('reference_image', params.reference_image);
      return request<CloudVideoJob>(BASE + '/video/jobs', { method: 'POST', body: form });
    }
    return jsonRequest<CloudVideoJob>(BASE + '/video/jobs', 'POST', {
      owner_scope: params.owner_scope,
      model_id: params.model_id,
      prompt: params.prompt,
      duration_s: params.duration_s,
      resolution: params.resolution,
      aspect_ratio: params.aspect_ratio,
      consent: params.consent,
      max_estimated_cost_usd: params.max_estimated_cost_usd,
      media_upload_consent: Boolean(params.media_upload_consent),
    });
  },
  getVideoJob: (id: string) => request<CloudVideoJob>(BASE + '/video/jobs/' + encodeURIComponent(id)),
  cancelVideoJob: (id: string, owner_scope: string) =>
    jsonRequest<CloudVideoJob>(BASE + '/video/jobs/' + encodeURIComponent(id) + '/cancel', 'POST', { owner_scope }),
  openVideoInEditor: (id: string, owner_scope: string) =>
    jsonRequest<{ project_id: string; clip_index: number; reused: boolean }>(
      BASE + '/video/jobs/' + encodeURIComponent(id) + '/open-in-editor',
      'POST',
      { owner_scope },
    ),
  deleteVideoJob: (id: string, owner_scope: string) =>
    jsonRequest<{ deleted: boolean; id: string }>(
      BASE + '/video/jobs/' + encodeURIComponent(id),
      'DELETE',
      { owner_scope },
    ),
  videoMediaUrl: (id: string) => BASE + '/video/jobs/' + encodeURIComponent(id) + '/media',
};

export function suggestProvider(key: string): CloudProviderId | '' {
  const hints: Array<[string, CloudProviderId]> = [
    ['AIza', 'gemini'],
    ['sk-ant-', 'claude'],
    ['sk-proj-', 'openai'],
    ['sk-svcacct-', 'openai'],
    ['xai-', 'grok'],
    ['gsk_', 'groq'],
  ];
  return hints.find(([prefix]) => key.startsWith(prefix))?.[1] || '';
}

export function isSubscriptionOrOAuthToken(raw: string): boolean {
  const key = raw.trim();
  if (!key) return false;
  const lower = key.toLowerCase();
  const forbiddenPrefixes = [
    'eyJ',
    'Bearer',
    'Basic',
    'Key ',
    'http:',
    'https:',
    'sk-ant-oat',
    'sk-ant-ort',
    'sk-ant-oauth',
    'sk-ant-sid',
    'ya29.',
    'sess-',
    'chatgpt-',
    'codex-oauth',
    'oa-sess',
  ];
  if (forbiddenPrefixes.some((prefix) => key.startsWith(prefix))) return true;
  if (lower.includes('sessionkey') || lower.includes('oauth')) return true;
  if (/^[^.]+\.[^.]+\.[^.]+$/.test(key)) return true;
  return false;
}

export function validateHiggsfieldKeyFormat(raw: string): string | null {
  const key = raw.trim();
  if (!key) return 'Paste your Higgsfield API key in KEY_ID:KEY_SECRET format.';
  if (key.length < 16 || key.length > 512 || /[^\x21-\x7e]/.test(key)) {
    return 'Enter a single Higgsfield API key (KEY_ID:KEY_SECRET) without spaces or line breaks.';
  }
  if (isSubscriptionOrOAuthToken(key) || suggestProvider(key) || key.startsWith('sk-')) {
    return 'Use a Higgsfield Console API key (KEY_ID:KEY_SECRET), not a subscription login token, OAuth token, or text-provider key.';
  }
  const parts = key.split(':');
  if (parts.length !== 2 || parts[0]!.length < 6 || parts[1]!.length < 8) {
    return 'Higgsfield API keys must use KEY_ID:KEY_SECRET format from the Higgsfield Console.';
  }
  return null;
}

export function estimateHiggsfieldCostLocal(model: HiggsfieldModel, duration_s: number, resolution: string): number {
  const rate = model.rates_per_sec_usd[resolution] ?? model.rates_per_sec_usd[model.default_resolution] ?? 0;
  return Math.round(rate * duration_s * 10000) / 10000;
}
