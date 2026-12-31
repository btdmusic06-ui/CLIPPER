import { z } from 'zod';
import { normalizeAssets, validEditorAsset, type EditorAsset, type EditorAssetKind } from './mediaTimeline';
import { hasYouTubeAudience, youtubeAudienceOptions, directMediaImportError } from './youtubeCompliance';
import type { CaptionMode } from './captionLayer';
import { assertStudioSocialPlatform, isStudioSocialPlatform, onlyStudioPlatforms } from './studioSocialPlatforms';
import type {
  Account,
  CaptionTranslation,
  CutoutStatus,
  StudioVoice,
  BrandKit,
  Capabilities,
  Clip,
  ExportResolution,
  FacelessJob,
  FacelessOptions,
  RenderEngineId,
  RenderEnginesStatus,
  RenderTemplateInfo,
  OpenMotionJob,
  OpenMotionPlatform,
  OpenMotionReferenceProfile,
  OpenMotionStatus,
  OpenMotionStyle,
  ProjectSummary,
  PublishingPlan,
  Revision,
  SessionState,
  SocialAccount,
  SocialDisconnectResult,
  SocialAnalyticsSummary,
  SocialPlatformId,
  SocialPlatformsResponse,
  SocialPost,
  Tracking,
  VideoGenJob,
  VideoGenStatus,
  VideoToolId,
  VideoToolJob,
  VideoToolsStatus,
  TrendFocus,
  TrendJob,
  TrendStatus,
  ScriptDraft,
} from './types';

const accountSchema = z.object({
  creative_owner_id: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  free_mode: z.boolean().optional(),
  email: z.string(),
  plan: z.string(),
  used: z.number(),
  allowance: z.number(),
  remaining: z.number(),
  entitlements: z.object({
    free_mode: z.boolean().optional(),
    plan: z.string().optional(),
    minutes: z.number().optional(),
    max_resolution: z.enum(['720p', '1080p', '1440p', '4k']).optional(),
    watermark_free: z.boolean().optional(),
    max_team_seats: z.number().optional(),
    features: z.array(z.string()).optional(),
    enforced: z.boolean().optional(),
  }).optional(),
}).passthrough();

export class ApiError extends Error {
  status: number;
  code?: string;
  upgradeUrl?: string;
  requiredPlan?: string;
  constructor(status: number, message: string, opts?: { code?: string; upgradeUrl?: string; requiredPlan?: string }) {
    super(message);
    this.status = status;
    this.code = opts?.code;
    this.upgradeUrl = opts?.upgradeUrl;
    this.requiredPlan = opts?.requiredPlan;
  }
}

async function parseErrorDetail(response: Response): Promise<{ message: string; code?: string; upgradeUrl?: string; requiredPlan?: string }> {
  try {
    const body = (await response.json()) as { detail?: unknown; error?: unknown };
    const detail = body.detail ?? body.error ?? body;
    if (typeof detail === 'string') return { message: detail };
    if (Array.isArray(detail)) {
      const msgs = detail
        .map((item) => (item && typeof item === 'object' && 'msg' in item ? String((item as { msg: unknown }).msg) : String(item)))
        .filter(Boolean);
      return { message: msgs.join(' · ') || `HTTP ${response.status}` };
    }
    if (detail && typeof detail === 'object') {
      const d = detail as { message?: unknown; detail?: unknown; code?: unknown; error?: unknown; upgrade_url?: unknown; required_plan?: unknown };
      const message =
        typeof d.message === 'string'
          ? d.message
          : typeof d.detail === 'string'
            ? d.detail
            : typeof d.error === 'string'
              ? d.error
              : JSON.stringify(detail);
      return {
        message,
        code: typeof d.code === 'string' ? d.code : undefined,
        upgradeUrl: typeof d.upgrade_url === 'string' ? d.upgrade_url : undefined,
        requiredPlan: typeof d.required_plan === 'string' ? d.required_plan : undefined,
      };
    }
    return { message: response.statusText || `HTTP ${response.status}` };
  } catch {
    return { message: response.statusText || `HTTP ${response.status}` };
  }
}

async function parseError(response: Response): Promise<string> {
  return (await parseErrorDetail(response)).message;
}

export const OFFLINE_MESSAGE = 'The local CLIPEX engine is unavailable. Restart the engine and try again.';

export function isOfflineStatus(status: number): boolean {
  return status === 0 || status === 500 || status === 502 || status === 503 || status === 504;
}

const DIRECT_API_URL = (process.env.NEXT_PUBLIC_CLIPPER_API_URL || '').trim().replace(/\/+$/, '');

function shouldUseDirectUpload(path: string, options: RequestInit): boolean {
  if (!DIRECT_API_URL || typeof window === 'undefined') return false;
  if (!(options.body instanceof FormData)) return false;
  if (!path.startsWith('/')) return false;
  const host = window.location.hostname;
  if (host === '127.0.0.1' || host === 'localhost') return false;
  try {
    if (new URL(DIRECT_API_URL).origin === window.location.origin) return false;
  } catch {
    return false;
  }
  return true;
}

async function mintDirectUploadToken(): Promise<string> {
  const res = await fetch('/auth/upload-token', {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) {
    const parsed = await parseErrorDetail(res);
    throw new ApiError(res.status, parsed.message, { code: parsed.code, upgradeUrl: parsed.upgradeUrl, requiredPlan: parsed.requiredPlan });
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) {
    throw new ApiError(500, 'Direct upload token unavailable');
  }
  return data.token;
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  if (shouldUseDirectUpload(path, options)) {
    const uploadToken = await mintDirectUploadToken();
    const headers = new Headers(options.headers);
    headers.set('X-Clipper-Upload-Token', uploadToken);
    try {
      response = await fetch(DIRECT_API_URL + path, { ...options, headers, credentials: 'omit' });
    } catch {
      throw new ApiError(0, OFFLINE_MESSAGE);
    }
  } else {
    try {
      response = await fetch(path, { credentials: 'include', ...options });
    } catch {
      throw new ApiError(0, OFFLINE_MESSAGE);
    }
  }
  if (!response.ok) {
    const parsed = await parseErrorDetail(response);
    if (isOfflineStatus(response.status) && /internal server error|bad gateway|service unavailable|gateway timeout|econnrefused|^HTTP 5/i.test(parsed.message)) {
      throw new ApiError(response.status, OFFLINE_MESSAGE);
    }
    throw new ApiError(response.status, parsed.message, { code: parsed.code, upgradeUrl: parsed.upgradeUrl });
  }
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

export async function jsonRequest<T>(path: string, method: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function getHealth(): Promise<Record<string, unknown>> {
  return request('/health');
}

let capabilitiesCache: Capabilities | null = null;
let capabilitiesInFlight: Promise<Capabilities> | null = null;

export async function getCapabilities(refresh = false, signal?: AbortSignal): Promise<Capabilities> {
  if (!refresh && capabilitiesCache) return capabilitiesCache;
  if (!signal && !refresh && capabilitiesInFlight) return capabilitiesInFlight;
  // The hosted GPU bridge only advertises features. Local engine details are optional on the wire.
  const load = request<Partial<Omit<Capabilities, 'features'>> & {
    features?: Partial<Capabilities['features']>;
  }>(`/api/capabilities${refresh ? '?refresh=1' : ''}`, { signal }).then((raw) => {
    const caps: Capabilities = {
      ...raw,
      ffmpeg: raw.ffmpeg ?? {},
      ffprobe: raw.ffprobe ?? {},
      nvenc: raw.nvenc ?? { available: false },
      cuda: raw.cuda ?? { available: false },
      faster_whisper: raw.faster_whisper ?? {},
      yt_dlp: raw.yt_dlp ?? {},
      opencv: raw.opencv ?? {},
      ollama: raw.ollama ?? {},
      pyannote: raw.pyannote ?? {},
      insightface: raw.insightface ?? {},
      onnxruntime: raw.onnxruntime ?? {},
      av: raw.av ?? {},
      engines: raw.engines ?? {},
      features: {
        url_import: false, auto_transcription: false, semantic_scoring: false,
        ollama_scoring: false, speaker_diarization: false, face_reframe: false,
        active_speaker_reframe: false, reframe_modes: [],
        audio_cleanup: false, gpu_rendering: false, libass_captions: false,
        batch_zip_export: false, aspect_ratios: [], resolutions: [], fps_options: [],
        ...raw.features,
      },
    };
    capabilitiesCache = caps;
    return caps;
  });
  if (refresh || signal) return load;
  capabilitiesInFlight = load;
  try {
    return await load;
  } finally {
    if (capabilitiesInFlight === load) capabilitiesInFlight = null;
  }
}

export async function getSession(signal?: AbortSignal): Promise<SessionState> {
  return request('/auth/session', { signal });
}

export async function login(email: string, password: string): Promise<Account> {
  const account = await jsonRequest<unknown>('/auth/login', 'POST', { email, password });
  return accountSchema.parse(account);
}

export async function register(email: string, password: string): Promise<Account> {
  const account = await jsonRequest<unknown>('/auth/register', 'POST', { email, password });
  return accountSchema.parse(account);
}

export async function logout(): Promise<void> {
  await request('/auth/logout', { method: 'POST' });
}

export async function listProjects(): Promise<ProjectSummary[]> {
  return request('/projects');
}

export async function getProject(id: string, signal?: AbortSignal): Promise<ProjectSummary> {
  return request(`/projects/${id}`, { signal });
}

export async function getClips(id: string, signal?: AbortSignal): Promise<Clip[]> {
  return request(`/projects/${id}/clips`, { signal });
}

export async function getTranscript(id: string): Promise<{ words: Clip['words']; meta?: Record<string, unknown> }> {
  return request(`/projects/${id}/transcript`);
}

export async function getTracking(id: string, index: number, ratio: string): Promise<Tracking> {
  return request(`/projects/${id}/clips/${index}/tracking?ratio=${encodeURIComponent(ratio)}`);
}

/**
 * Imports a video as an editable project, without transcription, scoring or clipping.
 * Uses the engine's manual import, the same one a finished 3D film goes through.
 */
export async function importForEditing(video: File, title: string): Promise<{ id: string; status: string }> {
  const form = new FormData();
  form.set('video', video);
  form.set('title', title);
  return request('/api/films/open-in-editor', { method: 'POST', body: form });
}

export async function getRevisions(id: string, signal?: AbortSignal): Promise<Revision[]> {
  return request(`/projects/${id}/revisions`, { signal });
}

export async function uploadProject(form: FormData): Promise<{ id: string; status: string; billed_minutes: number }> {
  return request('/projects', { method: 'POST', body: form });
}

/** Exact native route: do not use the remote direct-upload helper. */
export async function uploadGamingProject(file: File, options: {facecam:string; seconds:number; audio_events:boolean}, transcript: string, captionMode: CaptionMode): Promise<{ id: string; status: string; billed_minutes: number }> {
  if (typeof window === 'undefined' || window.location.protocol !== 'app:' || window.location.host !== 'clipper') {
    throw new ApiError(403, 'Use Gaming highlights inside your local CLIPEX desktop app.');
  }
  const form = new FormData();
  form.set('video', file);
  form.set('options', JSON.stringify(options));
  if (transcript.trim()) form.set('transcript', transcript.trim());
  form.set('caption_mode', captionMode);
  const response = await fetch('/api/native/gaming-projects', {method:'POST', body:form, credentials:'include', redirect:'error'});
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  return response.json();
}

export async function importUrl(payload: {
  url: string;
  caption_mode?: CaptionMode;
  query?: string;
  language?: string | null;
  target_length?: string;
  auto_edit?: boolean;
}): Promise<{ id: string; status: string; billed_minutes: number }> {
  const importError = directMediaImportError(payload.url);
  if (importError) throw new Error(importError);
  return jsonRequest('/projects/import-url', 'POST', payload);
}

export type VideoSearchResult = {
  url: string;
  title: string;
  channel: string;
  duration: number | null;
  thumbnail: string;
  too_long: boolean;
};

export async function searchVideos(q: string, source: 'youtube' | 'twitch' | 'twitch_clips'): Promise<{ results: VideoSearchResult[] }> {
  void q; void source;
  throw new Error('Video-page search is unavailable. Upload your own video or import a direct video-file URL.');
}

export async function saveEdit(projectId: string, index: number, body: unknown, timeline: boolean): Promise<{ revision: string; download: string; source_has_captions?: boolean; duration?: number }> {
  const path = timeline
    ? `/projects/${projectId}/clips/${index}/timeline`
    : `/projects/${projectId}/clips/${index}/edits`;
  return jsonRequest(path, 'POST', body);
}

export async function listEditorAssets(projectId: string, signal?: AbortSignal): Promise<EditorAsset[]> {
  const result = await request<unknown>(`/projects/${projectId}/editor-assets`, { signal });
  return normalizeAssets(result, projectId);
}
export async function uploadEditorAsset(projectId: string, kind: EditorAssetKind, file: File): Promise<EditorAsset> {
  const form = new FormData(); form.set('kind',kind); form.set('file',file);
  const result = await request<unknown>(`/projects/${projectId}/editor-assets`, {method:'POST',body:form});
  if(!validEditorAsset(result,projectId))throw new Error('Editor media response could not be verified.');
  return result;
}

export async function exportZip(projectId: string, clips: number[]): Promise<Blob> {
  const response = await fetch(`/projects/${projectId}/export-zip`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clips, prefer_latest_revision: true }),
  });
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  return response.blob();
}

export async function exportXml(projectId: string, index: number, body?: { segments?: Array<{ start: number; end: number }>; ratio?: string; fps?: number }): Promise<Blob> {
  const response = await fetch(`/projects/${projectId}/clips/${index}/export-xml`, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  return response.blob();
}

export async function listPublishing(): Promise<PublishingPlan[]> {
  const plans = await request<PublishingPlan[]>('/publishing');
  return onlyStudioPlatforms(plans || [], (plan) => plan.platform);
}

export async function createPlan(projectId: string, index: number, body: unknown): Promise<{ id: string; status: string }> {
  assertStudioSocialPlatform(body && typeof body === 'object' && 'platform' in body ? body.platform : undefined);
  if (body && typeof body === 'object' && 'platform' in body && body.platform === 'youtube') {
    throw new Error('Choose a connected YouTube channel and audience using the Publish dialog to schedule a video.');
  }
  return jsonRequest(`/projects/${projectId}/clips/${index}/publishing`, 'POST', body);
}

export async function cancelPlan(id: string): Promise<void> {
  await request(`/publishing/${id}`, { method: 'DELETE' });
}

export async function socialCopy(projectId: string, index: number): Promise<{ caption: string; hashtags: string[] }> {
  return request(`/projects/${projectId}/clips/${index}/social-copy`);
}

export async function getBrandKit(signal?: AbortSignal): Promise<BrandKit> {
  return request('/api/brand-kit', { signal });
}

export async function saveBrandKit(payload: Partial<BrandKit>): Promise<BrandKit> {
  return jsonRequest('/api/brand-kit', 'PUT', payload);
}

export async function uploadBrandAsset(kind: string, file: File): Promise<BrandKit> {
  const form = new FormData();
  form.set('file', file);
  return request(`/api/brand-kit/assets/${kind}`, { method: 'POST', body: form });
}

export async function deleteBrandAsset(kind: string): Promise<BrandKit> {
  return request(`/api/brand-kit/assets/${kind}`, { method: 'DELETE' });
}

export function mediaUrl(path: string): string {
  return path;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
    URL.revokeObjectURL(url);
  }, 60_000);
}

/* ── Wave A & Wave B API Client Methods ─────────────────────────── */
import type {
  ApiKeyItem,
  AuditLogEntry,
  BrollAsset,
  BrollSuggestion,
  CaptionSegmentItem,
  CatalogHit,
  ClipComment,
  DubItem,
  EnhanceSpeechResult,
  GalleryItem,
  TeamItem,
  TeamMember,
  ThumbnailItem,
  WebhookItem,
} from './types';

export async function listApiKeys(): Promise<ApiKeyItem[]> {
  const res = await request<{ keys: ApiKeyItem[] }>('/api/keys');
  return res.keys || [];
}

export async function createApiKey(name: string, scopes: string[] = ['read', 'write']): Promise<ApiKeyItem> {
  return jsonRequest('/api/keys', 'POST', { name, scopes });
}

export async function revokeApiKey(keyId: string): Promise<{ id: string; revoked: boolean }> {
  return request(`/api/keys/${encodeURIComponent(keyId)}`, { method: 'DELETE' });
}

export async function listWebhooks(): Promise<WebhookItem[]> {
  const res = await request<{ webhooks: WebhookItem[] }>('/api/webhooks');
  return res.webhooks || [];
}

export async function createWebhook(payload: { url: string; events: string[]; secret?: string | null; enabled?: boolean }): Promise<WebhookItem> {
  return jsonRequest('/api/webhooks', 'POST', payload);
}

export async function deleteWebhook(webhookId: string): Promise<{ id: string; deleted: boolean }> {
  return request(`/api/webhooks/${encodeURIComponent(webhookId)}`, { method: 'DELETE' });
}

export async function testWebhook(webhookId: string): Promise<Record<string, unknown>> {
  return request(`/api/webhooks/${encodeURIComponent(webhookId)}/test`, { method: 'POST' });
}

export async function generateThumbnails(
  projectId: string,
  index: number,
  body: { headline?: string; aspect_ratio?: '16:9' | '9:16' | '1:1'; count?: number; use_brand_kit?: boolean }
): Promise<ThumbnailItem[]> {
  const res = await jsonRequest<{ thumbnails: ThumbnailItem[] }>(`/projects/${projectId}/clips/${index}/thumbnails`, 'POST', body);
  return res.thumbnails || [];
}

export async function listThumbnails(projectId: string, index: number): Promise<ThumbnailItem[]> {
  const res = await request<{ thumbnails: ThumbnailItem[] }>(`/projects/${projectId}/clips/${index}/thumbnails`);
  return res.thumbnails || [];
}

export function thumbnailUrl(projectId: string, thumbId: string): string {
  return `/projects/${projectId}/thumbnails/${encodeURIComponent(thumbId)}`;
}

export async function listBrollAssets(signal?: AbortSignal): Promise<BrollAsset[]> {
  const res = await request<{ assets: BrollAsset[] }>('/api/brand-kit/broll', { signal });
  return res.assets || [];
}

export async function uploadBrollAsset(file: File, tags = ''): Promise<BrollAsset> {
  const form = new FormData();
  form.append('file', file);
  form.append('tags', tags);
  return request('/api/brand-kit/broll', { method: 'POST', body: form });
}

export async function deleteBrollAsset(assetId: string): Promise<{ id: string; deleted: boolean }> {
  return request(`/api/brand-kit/broll/${encodeURIComponent(assetId)}`, { method: 'DELETE' });
}

export async function getBrollSuggestions(projectId: string, index: number): Promise<BrollSuggestion[]> {
  const res = await request<{ suggestions: BrollSuggestion[] }>(`/projects/${projectId}/clips/${index}/broll-suggestions`);
  return res.suggestions || [];
}

export async function prepareCaptionPreview(projectId: string, index: number, signal?: AbortSignal): Promise<{ download: string }> {
  return request(`/projects/${projectId}/clips/${index}/caption-preview`, { method: 'POST', signal });
}

export function revisionCaptionsUrl(projectId: string, revision: string, format: 'srt' | 'vtt'): string {
  return `/projects/${projectId}/edits/${encodeURIComponent(revision)}/captions.${format}`;
}

export function captionsSrtUrl(projectId: string, index: number): string {
  return `/projects/${projectId}/clips/${index}/captions.srt`;
}

export function captionsVttUrl(projectId: string, index: number): string {
  return `/projects/${projectId}/clips/${index}/captions.vtt`;
}

export async function updateClipCaptions(projectId: string, index: number, segments: CaptionSegmentItem[]): Promise<{ clip_index: number; segments: CaptionSegmentItem[] }> {
  return jsonRequest(`/projects/${projectId}/clips/${index}/captions`, 'PUT', { segments });
}

export async function enhanceClipSpeech(projectId: string, index: number): Promise<EnhanceSpeechResult> {
  return request(`/projects/${projectId}/clips/${index}/enhance-speech`, { method: 'POST' });
}

export function enhancedSpeechDownloadUrl(projectId: string, index: number): string {
  return `/projects/${projectId}/clips/${index}/enhance-speech/download`;
}

export async function searchProjectClips(
  projectId: string,
  body: { query: string; limit?: number; min_duration?: number; max_duration?: number }
): Promise<Record<string, unknown>> {
  return jsonRequest(`/projects/${projectId}/search`, 'POST', body);
}

export async function searchCatalog(params: { q: string; project_id?: string; has_face?: boolean; limit?: number }): Promise<{ query: string; count: number; results: CatalogHit[] }> {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.project_id) sp.set('project_id', params.project_id);
  if (params.has_face !== undefined) sp.set('has_face', String(params.has_face));
  if (params.limit) sp.set('limit', String(params.limit));
  return request(`/api/catalog/search?${sp.toString()}`);
}

export async function produceProjectClips(
  projectId: string,
  body: { max_clips?: number; aspect_ratio?: '9:16' | '16:9' | '1:1' | '4:5'; resolution?: ExportResolution; caption_style?: string | null; apply_style_profile?: Record<string, unknown> | null; render?: boolean }
): Promise<Record<string, unknown>> {
  return jsonRequest(`/projects/${projectId}/produce`, 'POST', body);
}

export async function extractReferenceStyle(projectId: string, opts: { file?: File; clip_index?: number }): Promise<Record<string, unknown>> {
  const form = new FormData();
  if (opts.file) form.append('file', opts.file);
  if (opts.clip_index !== undefined) form.append('clip_index', String(opts.clip_index));
  return request(`/projects/${projectId}/reference-style`, { method: 'POST', body: form });
}

export async function listClipComments(projectId: string, index: number): Promise<ClipComment[]> {
  const res = await request<{ comments: ClipComment[] }>(`/projects/${projectId}/clips/${index}/comments`);
  return res.comments || [];
}

export async function createClipComment(
  projectId: string,
  index: number,
  body: { timestamp_sec: number; x?: number; y?: number; instruction: string }
): Promise<ClipComment> {
  return jsonRequest(`/projects/${projectId}/clips/${index}/comments`, 'POST', body);
}

export async function patchClipComment(
  projectId: string,
  index: number,
  commentId: string,
  body: { instruction?: string; status?: 'open' | 'resolved' | 'dismissed'; timestamp_sec?: number }
): Promise<ClipComment> {
  return jsonRequest(`/projects/${projectId}/clips/${index}/comments/${encodeURIComponent(commentId)}`, 'PATCH', body);
}

export async function applyClipComments(projectId: string, index: number, commentIds: string[] = []): Promise<Record<string, unknown>> {
  return jsonRequest(`/projects/${projectId}/clips/${index}/comments/apply`, 'POST', { comment_ids: commentIds });
}

export async function listTeams(): Promise<TeamItem[]> {
  const res = await request<{ teams: TeamItem[] }>('/api/teams');
  return res.teams || [];
}

export async function createTeam(name: string): Promise<TeamItem> {
  return jsonRequest('/api/teams', 'POST', { name });
}

export async function listTeamMembers(teamId: string): Promise<TeamMember[]> {
  const res = await request<{ members?: TeamMember[]; invites?: Array<Omit<TeamMember, 'status'> & { status?: string }> }>(`/api/teams/${encodeURIComponent(teamId)}/members`);
  const active = (res.members || []).map((m) => ({ ...m, status: 'active' as const }));
  const pending = (res.invites || []).map((inv) => ({
    id: inv.id,
    email: inv.email,
    role: inv.role,
    created_at: inv.created_at,
    status: 'pending' as const,
  }));
  return [...active, ...pending];
}

export async function addTeamMember(teamId: string, email: string, role: 'admin' | 'editor' | 'viewer' = 'editor'): Promise<TeamMember> {
  return jsonRequest(`/api/teams/${encodeURIComponent(teamId)}/members`, 'POST', { email, role });
}

export async function removeTeamMember(teamId: string, memberId: string): Promise<{ id: string; removed: boolean }> {
  return request(`/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`, { method: 'DELETE' });
}

export async function listTeamAuditLogs(teamId: string, limit = 100): Promise<AuditLogEntry[]> {
  const res = await request<{ logs: AuditLogEntry[] }>(`/api/teams/${encodeURIComponent(teamId)}/audit-logs?limit=${limit}`);
  return res.logs || [];
}

export async function dubClip(
  projectId: string,
  index: number,
  body: { target_language: string; translated_text?: string | null; voice?: string; duck_original_db?: number; burn_captions?: boolean }
): Promise<DubItem> {
  return jsonRequest(`/projects/${projectId}/clips/${index}/dub`, 'POST', body);
}

export async function listClipDubs(projectId: string, index: number, signal?: AbortSignal): Promise<DubItem[]> {
  const res = await request<{ dubs: DubItem[] }>(`/projects/${projectId}/clips/${index}/dubs`, { signal });
  return res.dubs || [];
}

export function dubDownloadUrl(projectId: string, dubId: string): string {
  return `/projects/${projectId}/dubs/${encodeURIComponent(dubId)}/download`;
}

export async function listGallery(params?: { aspect_ratio?: string; category?: string; search?: string }): Promise<GalleryItem[]> {
  const sp = new URLSearchParams();
  if (params?.aspect_ratio) sp.set('aspect_ratio', params.aspect_ratio);
  if (params?.category) sp.set('category', params.category);
  if (params?.search) sp.set('search', params.search);
  const q = sp.toString();
  const res = await request<{ items: GalleryItem[] }>(`/api/gallery${q ? '?' + q : ''}`);
  return res.items || [];
}

export async function publishToGallery(body: {
  project_id: string;
  clip_index: number;
  title: string;
  description?: string;
  category?: string;
  aspect_ratio?: '9:16' | '16:9' | '1:1' | '4:5';
}): Promise<GalleryItem> {
  return jsonRequest('/api/gallery', 'POST', body);
}

export async function applyGalleryTemplate(itemId: string): Promise<Record<string, unknown>> {
  return request(`/api/gallery/${encodeURIComponent(itemId)}/apply-template`, { method: 'POST' });
}

/** Write or improve a coherent scene-by-scene storyline for a faceless video. */
export async function startScriptDraft(
  description: string,
  seconds?: number,
  options?: { style?: string; tone?: string; language?: string; mode?: 'generate' | 'rewrite'; scene_count?: number },
): Promise<ScriptDraft> {
  return jsonRequest('/api/faceless/script-drafts', 'POST', {
    description,
    ...(options?.scene_count ? { scene_count: options.scene_count } : {}),
    ...(seconds ? { seconds } : {}),
    ...(options?.style ? { style: options.style } : {}),
    ...(options?.tone ? { tone: options.tone } : {}),
    ...(options?.language ? { language: options.language } : {}),
    ...(options?.mode ? { mode: options.mode } : {}),
  });
}

export async function getScriptDraft(id: string): Promise<ScriptDraft> {
  return request(`/api/faceless/script-drafts/${encodeURIComponent(id)}`);
}

export async function getTrendStatus(): Promise<TrendStatus> {
  return request('/api/trends/status');
}

export async function listTrendResearch(): Promise<TrendJob[]> {
  const res = await request<{ jobs: TrendJob[] }>('/api/trends/research');
  return res.jobs || [];
}

export async function startTrendResearch(topic: string, focus: TrendFocus): Promise<TrendJob> {
  return jsonRequest('/api/trends/research', 'POST', { topic, focus });
}

export async function getTrendResearch(id: string): Promise<TrendJob> {
  return request(`/api/trends/research/${encodeURIComponent(id)}`);
}

/** Render one clip again in a template's caption look and frame shape, as a new version of the clip. */
export async function applyTemplateToClip(
  itemId: string,
  projectId: string,
  clipIndex: number,
): Promise<{ revision: string; download: string; applied_item_id: string; applied_title: string; ratio: string }> {
  return jsonRequest(`/api/gallery/${encodeURIComponent(itemId)}/apply-to-clip`, 'POST', { project_id: projectId, clip_index: clipIndex });
}

export async function dispatchPublishingNow(planId: string): Promise<Record<string, unknown>> {
  return request(`/publishing/${encodeURIComponent(planId)}/dispatch-now`, { method: 'POST' });
}

export function publishingBundleUrl(planId: string): string {
  return `/publishing/${encodeURIComponent(planId)}/bundle`;
}

export async function downloadUrlAsBlob(url: string): Promise<Blob> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    const parsed = await parseErrorDetail(response);
    throw new ApiError(response.status, parsed.message, {
      code: parsed.code,
      upgradeUrl: parsed.upgradeUrl,
      requiredPlan: parsed.requiredPlan,
    });
  }
  return response.blob();
}

export async function downloadClipAtResolution(
  projectId: string,
  index: number,
  resolution?: ExportResolution,
): Promise<Blob> {
  const q = resolution ? `?resolution=${encodeURIComponent(resolution)}` : '';
  return downloadUrlAsBlob(`/projects/${encodeURIComponent(projectId)}/clips/${index}/download${q}`);
}

export async function getVideoGenStatus(refresh = false): Promise<VideoGenStatus> {
  return request(`/api/video-gen/status${refresh ? '?refresh=1' : ''}`);
}

export async function listVideoGenJobs(limit = 30): Promise<VideoGenJob[]> {
  const res = await request<{ jobs: VideoGenJob[] }>(`/api/video-gen/jobs?limit=${limit}`);
  return res.jobs || [];
}

export async function createVideoGenJob(form: FormData): Promise<VideoGenJob> {
  return request('/api/video-gen/jobs', { method: 'POST', body: form });
}

export async function getVideoGenJob(jobId: string): Promise<VideoGenJob> {
  return request(`/api/video-gen/jobs/${encodeURIComponent(jobId)}`);
}

export async function cancelVideoGenJob(jobId: string): Promise<VideoGenJob> {
  return request(`/api/video-gen/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
}

export async function openVideoGenInEditor(
  jobId: string,
): Promise<{ project_id: string; clip_index: number; reused?: boolean }> {
  return request(`/api/video-gen/jobs/${encodeURIComponent(jobId)}/open-in-editor`, { method: 'POST' });
}

export async function deleteVideoGenJob(jobId: string): Promise<void> {
  await request(`/api/video-gen/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
}

export async function deleteProject(projectId: string): Promise<{ deleted: boolean; id: string }> {
  return request(`/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' });
}

export async function autoEditProject(
  projectId: string,
  payload: { prompt: string; clip_index?: number; aspect_ratio?: string; resolution?: ExportResolution },
): Promise<{
  revision: string;
  download: string;
  encoder: string;
  duration: number;
  width: number;
  height: number;
  size_bytes: number;
  effects_applied: string[];
}> {
  return jsonRequest(`/projects/${encodeURIComponent(projectId)}/auto-edit`, 'POST', payload);
}

export async function listExports(limit = 50): Promise<Array<{ id: string; project_id: string; revision: string; download: string; aspect_ratio?: string; duration_seconds?: number; encoder?: string; effects_applied: string[]; created_at: string }>> {
  return request(`/api/exports?limit=${limit}`);
}

export async function listJobs(limit = 50): Promise<{ queue: { backend: string }; jobs: Array<{ id: string; project_id?: string; status: string; progress_pct: number; current_step: string; eta_seconds?: number | null }> }> {
  return request(`/api/jobs?limit=${limit}`);
}

export async function cancelJob(jobId: string): Promise<unknown> {
  return request(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
}

export async function retryJob(jobId: string): Promise<unknown> {
  return request(`/api/jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' });
}

/* ── OpenMotion Auto-Edit API Client ─────────────────────────────── */

export async function getOpenMotionStatus(): Promise<OpenMotionStatus> {
  return request('/api/openmotion/status');
}

export async function getOpenMotionStyles(): Promise<{
  spec_version: string;
  styles: OpenMotionStyle[];
  platforms: OpenMotionPlatform[];
}> {
  return request('/api/openmotion/styles');
}

export async function analyzeOpenMotionReference(file: File): Promise<OpenMotionReferenceProfile> {
  const form = new FormData();
  form.append('reference_video', file);
  return request('/api/openmotion/analyze-reference', { method: 'POST', body: form });
}

export async function createOpenMotionJob(form: FormData): Promise<OpenMotionJob> {
  return request('/api/openmotion/jobs', { method: 'POST', body: form });
}

export async function listOpenMotionJobs(limit = 20): Promise<OpenMotionJob[]> {
  const res = await request<{ jobs: OpenMotionJob[] }>(`/api/openmotion/jobs?limit=${limit}`);
  return res.jobs || [];
}

export async function getOpenMotionJob(jobId: string): Promise<OpenMotionJob> {
  return request(`/api/openmotion/jobs/${encodeURIComponent(jobId)}`);
}

export async function cancelOpenMotionJob(jobId: string): Promise<OpenMotionJob> {
  return request(`/api/openmotion/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
}

export function openMotionMediaUrl(jobId: string, download = false): string {
  return `/api/openmotion/jobs/${encodeURIComponent(jobId)}/media${download ? '?download=1' : ''}`;
}

export function openMotionPackageUrl(jobId: string): string {
  return `/api/openmotion/jobs/${encodeURIComponent(jobId)}/package`;
}


// Faceless Script-to-Video Generator
export async function getRenderEngines(refresh = false): Promise<RenderEnginesStatus> {
  return request('/api/render/engines' + (refresh ? '?refresh=1' : ''));
}

export async function getRenderTemplates(engine?: RenderEngineId): Promise<RenderTemplateInfo[]> {
  const qs = engine ? '?engine=' + encodeURIComponent(engine) : '';
  const res = await request<{ templates: RenderTemplateInfo[] }>('/api/render/templates' + qs);
  return res.templates || [];
}

export async function getFacelessOptions(): Promise<FacelessOptions> {
  return request('/api/faceless/options');
}

export async function listFacelessJobs(): Promise<FacelessJob[]> {
  const res = await request<{ jobs: FacelessJob[] }>('/api/faceless/jobs');
  return res.jobs || [];
}

export async function createFacelessJob(payload: {
  hook?: string;
  script: string;
  theme: string;
  voice: string;
  caption_style: string;
  captions_enabled?: boolean;
  highlight_color?: string;
  aspect_ratio: '9:16' | '16:9' | '1:1';
  ambient_music: boolean;
  visual_mode?: 'ai_scenes' | 'ai_motion' | 'owned_stills';
  engine?: RenderEngineId;
  template?: string;
  scene_visuals?: string[];
  visual_anchor?: string;
}): Promise<FacelessJob> {
  return jsonRequest('/api/faceless/jobs', 'POST', payload);
}

/** Local-only soundtrack request. Never use request(FormData), which can
 * choose a remote DIRECT_API_URL for ordinary website media uploads. */
export async function createFacelessSoundtrackJob(
  story: Parameters<typeof createFacelessJob>[0],
  track: File, rights: boolean, volume: number, ducking: boolean, photos: File[] = [],
): Promise<FacelessJob> {
  const local = typeof window !== 'undefined' && window.location.protocol === 'app:' && window.location.host === 'clipper';
  if (!local) throw new ApiError(403, 'Import soundtracks inside your local CLIPEX desktop app.');
  if (!rights) throw new ApiError(422, 'Confirm that you own or have permission to use this soundtrack.');
  const data = new FormData();
  data.append('story', JSON.stringify({ ...story, soundtrack_rights: rights, soundtrack_volume: volume, soundtrack_ducking: ducking }));
  data.append('soundtrack', track);
  photos.forEach(photo => data.append('photos', photo));
  const result = await fetch('/api/native/faceless/soundtrack-jobs', { method:'POST', body:data, credentials:'include', redirect:'error' });
  if (!result.ok) throw new ApiError(result.status, await parseError(result));
  return result.json() as Promise<FacelessJob>;
}

export async function getFacelessJob(jobId: string): Promise<FacelessJob> {
  return request("/api/faceless/jobs/" + encodeURIComponent(jobId));
}

export async function deleteFacelessJob(jobId: string): Promise<{ deleted: boolean; id: string }> {
  return request("/api/faceless/jobs/" + encodeURIComponent(jobId), { method: 'DELETE' });
}

export function facelessMediaUrl(jobId: string, kind: 'video' | 'poster' = 'video', download = false): string {
  const params = new URLSearchParams({ kind });
  if (download && kind === 'video') params.set('download', '1');
  return "/api/faceless/jobs/" + encodeURIComponent(jobId) + "/media?" + params.toString();
}

/* ── Social Accounts & Direct Video Publishing ───────────────────── */

export async function getSocialPlatforms(): Promise<SocialPlatformsResponse> {
  const data = await request<SocialPlatformsResponse>('/api/social/platforms');
  return { ...data, platforms: onlyStudioPlatforms(data.platforms || [], (platform) => platform.id) };
}

export async function listSocialAccounts(platform?: SocialPlatformId): Promise<SocialAccount[]> {
  if (platform && !isStudioSocialPlatform(platform)) return [];
  const qs = platform ? `?platform=${encodeURIComponent(platform)}` : '';
  const res = await request<{ accounts: SocialAccount[] }>(`/api/social/accounts${qs}`);
  return onlyStudioPlatforms(res.accounts || [], (account) => account.platform);
}

export async function startSocialOAuth(
  platform: SocialPlatformId,
  body: { desktop?: boolean; return_to?: string; reconnect_connection_id?: string } = {},
): Promise<{
  platform: SocialPlatformId;
  authorize_url: string;
  expires_at: string;
  flow_id?: string;
  poll_token?: string;
}> {
  assertStudioSocialPlatform(platform);
  return jsonRequest(`/api/social/oauth/${encodeURIComponent(platform)}/start`, 'POST', body);
}

export async function pollSocialOAuthFlow(
  flowId: string,
  pollToken: string,
): Promise<{
  flow_id: string;
  platform: SocialPlatformId;
  status: 'pending' | 'connected' | 'error' | 'cancelled' | 'expired';
  error: string | null;
  connection_ids: string[];
  connections: SocialAccount[];
}> {
  return request(`/api/social/oauth/flows/${encodeURIComponent(flowId)}`, {
    headers: { 'X-Flow-Token': pollToken },
  });
}

export async function refreshSocialAccount(connectionId: string): Promise<SocialAccount> {
  return request(`/api/social/accounts/${encodeURIComponent(connectionId)}/refresh`, { method: 'POST' });
}

export async function disconnectSocialAccount(connectionId: string): Promise<SocialDisconnectResult> {
  return request(`/api/social/accounts/${encodeURIComponent(connectionId)}`, { method: 'DELETE' });
}

export async function uploadSocialThumbnail(file: File): Promise<{ thumbnail_path: string; filename: string; size_bytes: number }> {
  const form = new FormData();
  form.append('file', file);
  return request('/api/social/thumbnails/upload', { method: 'POST', body: form });
}

export async function listSocialPosts(filters: { platform?: string; status?: string; project_id?: string } = {}): Promise<SocialPost[]> {
  if (filters.platform && !isStudioSocialPlatform(filters.platform)) return [];
  const params = new URLSearchParams();
  if (filters.platform) params.set('platform', filters.platform);
  if (filters.status) params.set('status', filters.status);
  if (filters.project_id) params.set('project_id', filters.project_id);
  const qs = params.toString();
  const res = await request<{ posts: SocialPost[] }>(`/api/social/posts${qs ? `?${qs}` : ''}`);
  return onlyStudioPlatforms(res.posts || [], (post) => post.platform);
}

export async function getSocialPost(postId: string): Promise<SocialPost> {
  return request(`/api/social/posts/${encodeURIComponent(postId)}`);
}

export async function createSocialPosts(body: {
  project_id: string;
  clip_index: number;
  edit_revision?: string | null;
  mode: 'draft' | 'scheduled' | 'immediate';
  scheduled_at?: string | null;
  timezone?: string;
  idempotency_key?: string;
  targets: Array<{
    social_account_id: string;
    title?: string;
    caption?: string;
    hashtags?: string[];
    privacy?: string;
    thumbnail_path?: string | null;
    thumbnail_source?: string | null;
    platform_options?: Record<string, unknown>;
  }>;
}): Promise<{ posts: SocialPost[]; post: SocialPost }> {
  const available = new Map((await listSocialAccounts()).filter((a) => a.status !== 'disconnected').map((a) => [a.id, a]));
  if (!body.targets.length || body.targets.some((target) => !available.has(target.social_account_id))) {
    throw new Error('Choose a currently connected YouTube Shorts or TikTok account.');
  }
  for (const target of body.targets) {
    if (available.get(target.social_account_id)?.platform === 'youtube') youtubeAudienceOptions(target.platform_options?.made_for_kids);
  }
  return jsonRequest('/api/social/posts', 'POST', body);
}

export async function saveYouTubePostAudience(postId: string, value: unknown): Promise<SocialPost> {
  const options = youtubeAudienceOptions(value);
  const post = await getSocialPost(postId);
  if (post.platform !== 'youtube' || post.status !== 'needs_audience') throw new Error('This YouTube post no longer needs an audience selection.');
  return jsonRequest(`/api/social/posts/${encodeURIComponent(postId)}`, 'PATCH', {
    platform_options: { ...post.platform_options, ...options },
  });
}

export async function publishSocialPostNow(postId: string): Promise<SocialPost> {
  const post = await getSocialPost(postId);
  assertStudioSocialPlatform(post.platform);
  if (!hasYouTubeAudience(post.platform, post.platform_options?.made_for_kids)) throw new Error('Choose an audience in a new YouTube post before publishing.');
  return request(`/api/social/posts/${encodeURIComponent(postId)}/publish-now`, { method: 'POST' });
}

export async function retrySocialPost(postId: string): Promise<SocialPost> {
  const post = await getSocialPost(postId);
  assertStudioSocialPlatform(post.platform);
  if (!hasYouTubeAudience(post.platform, post.platform_options?.made_for_kids)) throw new Error('Choose an audience in a new YouTube post before publishing.');
  return request(`/api/social/posts/${encodeURIComponent(postId)}/retry`, { method: 'POST' });
}

export async function cancelSocialPost(postId: string): Promise<{ id: string; status: string }> {
  return request(`/api/social/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
}

export async function syncSocialPostAnalytics(postId: string): Promise<SocialPost> {
  assertStudioSocialPlatform((await getSocialPost(postId)).platform);
  return request(`/api/social/posts/${encodeURIComponent(postId)}/analytics/sync`, { method: 'POST' });
}

export async function getSocialAnalytics(): Promise<SocialAnalyticsSummary> {
  const data = await request<SocialAnalyticsSummary>('/api/social/analytics');
  const by_platform = Object.fromEntries(Object.entries(data.by_platform || {}).filter(([platform]) => isStudioSocialPlatform(platform)));
  const visible = Object.entries(by_platform);
  const metrics = ['views','likes','comments','shares'] as const;
  const totals = { ...data.totals };
  totals.published=visible.reduce((sum,[,row])=>sum+(Number(row.published)||0),0);
  // YouTube raw counts appear per video only; never aggregate them across posts/platforms.
  for (const key of metrics) totals[key]=visible.filter(([id])=>id!=='youtube').reduce((sum,[,row])=>sum+(Number(row[key])||0),0);
  return { ...data, totals, by_platform, recent_published: onlyStudioPlatforms(data.recent_published || [], (post) => post.platform) };
}

// --- Voice Studio, background removal and caption translation ---

export async function listStudioVoices(refresh = false): Promise<{ engine?: string; voices: StudioVoice[]; max_text: number }> {
  return request(`/api/voice-studio/voices${refresh ? '?refresh=true' : ''}`);
}

async function binaryRequest(path: string, init: RequestInit): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'include', ...init });
  } catch {
    throw new ApiError(0, OFFLINE_MESSAGE);
  }
  if (!response.ok) {
    const parsed = await parseErrorDetail(response);
    throw new ApiError(response.status, parsed.message, { code: parsed.code, upgradeUrl: parsed.upgradeUrl });
  }
  return response.blob();
}

export async function speakText(body: { text: string; voice: string; rate: number; pitch: number }): Promise<Blob> {
  return binaryRequest('/api/voice-studio/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Speech and word times for every line of a 3D film. */
export async function narrateLines(body: { lines: string[]; voice: string; rate: number; pitch: number }): Promise<Array<{ audio: string; mime?: string; words: Array<{ text: string; start: number; end: number }> }>> {
  return (await jsonRequest<{ lines: Array<{ audio: string; mime?: string; words: Array<{ text: string; start: number; end: number }> }> }>('/api/voice-studio/narrate', 'POST', body)).lines;
}

/** Makes an ordinary project from a finished 3D film, without speech analysis. */
export async function openFilmInEditor(video: Blob, title: string): Promise<{ id: string; status: string }> {
  if (!video || !video.size) throw new Error('Export the video before opening it in the editor.');
  const form = new FormData();
  form.set('video', new File([video], 'film.mp4', { type: 'video/mp4' }));
  form.set('title', title.trim().slice(0, 120) || '3D film');
  return request('/api/films/open-in-editor', { method: 'POST', body: form });
}

export async function getCutoutStatus(): Promise<CutoutStatus> {
  return request('/api/cutout/status');
}

export async function prepareCutout(): Promise<CutoutStatus> {
  return request('/api/cutout/prepare', { method: 'POST' });
}

export async function removeBackground(image: File): Promise<Blob> {
  const form = new FormData();
  form.set('image', image);
  return binaryRequest('/api/cutout', { method: 'POST', body: form });
}

export async function getVideoToolsStatus(): Promise<VideoToolsStatus> {
  return request('/api/video-tools/status');
}

export async function listVideoToolJobs(): Promise<VideoToolJob[]> {
  const data = await request<{ jobs: VideoToolJob[] }>('/api/video-tools/jobs');
  return data.jobs || [];
}

export async function getVideoToolJob(id: string): Promise<VideoToolJob> {
  return request(`/api/video-tools/jobs/${encodeURIComponent(id)}`);
}

export async function removeVideoToolJob(id: string): Promise<void> {
  await request(`/api/video-tools/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function videoToolMediaUrl(id: string, download = false): string {
  return `/api/video-tools/jobs/${encodeURIComponent(id)}/media${download ? '?download=1' : ''}`;
}

/** Upload a video for one of the quick fixes, reporting upload progress from 0 to 1. */
export async function createVideoToolJob(
  file: File,
  tool: VideoToolId,
  options: Record<string, string | number | boolean>,
  onProgress?: (fraction: number) => void,
): Promise<VideoToolJob> {
  const path = '/api/video-tools/jobs';
  const form = new FormData();
  form.set('tool', tool);
  form.set('options', JSON.stringify(options));
  form.set('video', file, file.name);
  // On the website the video goes straight to the CLIPEX PC, like project uploads, so large files
  // do not pass through the web host.
  const direct = shouldUseDirectUpload(path, { method: 'POST', body: form });
  const token = direct ? await mintDirectUploadToken() : '';
  return new Promise<VideoToolJob>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', direct ? DIRECT_API_URL + path : path);
    if (direct) xhr.setRequestHeader('X-Clipper-Upload-Token', token);
    else xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    xhr.onerror = () => reject(new ApiError(0, OFFLINE_MESSAGE));
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && body) {
        resolve(body as VideoToolJob);
        return;
      }
      const detail = body && typeof body === 'object' && 'detail' in body ? (body as { detail: unknown }).detail : null;
      const message = typeof detail === 'string' ? detail : isOfflineStatus(xhr.status) ? OFFLINE_MESSAGE : `The upload failed (HTTP ${xhr.status}).`;
      reject(new ApiError(xhr.status, message));
    };
    xhr.send(form);
  });
}

export async function translateClipCaptions(
  projectId: string,
  index: number,
  language: string,
  segments: CaptionSegmentItem[],
): Promise<CaptionTranslation> {
  // The engine answers within about 20 seconds. While the translation is still running it says
  // "working" (202), and the same request is sent again until the result is ready, so proxies in
  // front of the website never time out. Engines without this answer at once with the result.
  const path = `/projects/${projectId}/clips/${index}/captions/translate?poll=1`;
  const giveUp = Date.now() + 15 * 60 * 1000;
  for (;;) {
    const result = await jsonRequest<CaptionTranslation | { status: 'working' }>(path, 'POST', { language, segments });
    if ('segments' in result) return result;
    if (Date.now() > giveUp) throw new Error('The translation is taking too long. Try again in a few minutes.');
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
