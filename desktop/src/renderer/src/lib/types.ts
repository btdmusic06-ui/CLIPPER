import type { CaptionMode } from './captionLayer';
import type { CaptionStyleId } from './format';

export type ExportResolution = '720p' | '1080p' | '1440p' | '4k';

export interface AccountEntitlements {
  free_mode?: boolean;
  plan?: string;
  minutes?: number;
  max_resolution?: ExportResolution;
  watermark_free?: boolean;
  max_team_seats?: number;
  features?: string[];
  enforced?: boolean;
}

export interface Account {
  free_mode?: boolean;
  creative_owner_id?: string;
  email: string;
  role?: string;
  plan: string;
  used: number;
  allowance: number;
  remaining: number;
  entitlements?: AccountEntitlements;
}

export interface SessionState {
  authenticated: boolean;
  account: Account | null;
}

export interface ProjectSummary {
  id: string;
  status: string;
  error: string | null;
  progress_pct?: number;
  current_step?: string;
  eta_seconds?: number | null;
  status_message?: string | null;
  job_id?: string;
  manual_recovery_available?: boolean;
  title?: string;
  query?: string;
  target_length?: string;
  meta?: {
    clip_count?: number;
    source?: { duration?: number; width?: number; height?: number };
    transcription?: Record<string, unknown>;
    auto_edit_error?: string;
    gaming_highlights?: { suggestions: number; facecam: string; seconds: number; audio_present: boolean; audio_events?: 'off' | 'completed' | 'unavailable' | 'requested' };
    manual_import?: {
      reason: 'no_audio' | 'no_speech';
      source_duration_s: number;
      editable_duration_s: number;
      limited: boolean;
      message: string;
      auto_edit_skipped?: boolean;
      recovered_existing_source?: boolean;
    };
  };
}

export interface Word {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

export interface Clip {
  source_has_captions?: boolean;
  caption_mode?: CaptionMode;
  start: number;
  end: number;
  score?: number;
  rank?: number;
  activity_score?: number;
  analysis_mode?: string;
  activity?: { peak_time: number; gameplay_motion: number; facecam_motion: number; audio_rms: number; audio_peak: number; audio_events?: Array<{label:string; start:number; end:number; score:number; source:'yamnet-local'}> };
  words: Word[];
  reasons?: string[];
  hook_window?: [number, number] | number[];
  tracking?: Tracking;
  scoring_mode?: string;
  recommended_ratio?: '9:16' | '1:1' | '16:9' | '4:5';
  /** Hook title; may just be the clip's opening words when no model wrote one. */
  title?: string;
  /** 'ai' when a local model wrote the title. */
  title_source?: string;
}

export interface Tracking {
  detector?: string;
  tracking_confidence?: number;
  frames_sampled?: number;
  source_width?: number;
  source_height?: number;
  samples?: Array<Record<string, unknown>>;
  keyframes?: Array<Record<string, unknown>>;
}

export interface EngineFlag {
  installed?: boolean;
  available?: boolean;
  active?: boolean;
  version?: string | null;
  fallback?: string | null;
  reason?: string | null;
  hf_token?: boolean;
}

export interface Capabilities {
  tts?: EngineFlag & { engine?: string | null; voices?: string[]; languages?: Record<string, { engine: string; voice: string }> };
  wave_b?: { ai_video_dubbing?: 'ready' | 'unavailable'; [feature: string]: string | undefined };
  ffmpeg: EngineFlag & { libass?: boolean; afftdn?: boolean; loudnorm?: boolean; version?: string };
  ffprobe: EngineFlag;
  nvenc: { available: boolean; compiled?: boolean; encoder?: string };
  cuda: { available: boolean; gpu_name?: string | null };
  faster_whisper: EngineFlag;
  yt_dlp: EngineFlag;
  opencv: EngineFlag;
  ollama: EngineFlag & { models?: string[] };
  pyannote: EngineFlag;
  insightface: EngineFlag;
  onnxruntime: EngineFlag;
  av: EngineFlag;
  video_gen?: VideoGenStatus;
  engines: Record<string, EngineFlag>;
  features: {
    ai_video_gen?: boolean;
    manual_caption_cues?: boolean;
    source_caption_policy?: boolean;
    source_audio_regions?: boolean;
    timeline_media?: boolean;
    voice_studio?: boolean;
    film_studio?: boolean;
    background_removal?: boolean;
    caption_translation?: boolean;
    video_tools?: boolean;
    trend_research?: boolean;
    script_writer?: boolean;
    url_import: boolean;
    source_import_max_seconds?: number;
    source_import_max_bytes?: number;
    extended_recordings_enabled?: boolean;
    youtube_media_import_disabled?: boolean;
    direct_media_url_only?: boolean;
    scraped_video_search_disabled?: boolean;
    gaming_highlights?: boolean;
    gaming_audio_events?: boolean;
    auto_transcription: boolean;
    semantic_scoring: boolean;
    ollama_scoring: boolean;
    speaker_diarization: boolean;
    face_reframe: boolean;
    source_framing_revision_v1?: boolean;
    gaming_split_v1?: boolean;
    active_speaker_reframe: boolean;
    reframe_modes: string[];
    audio_cleanup: boolean;
    gpu_rendering: boolean;
    libass_captions: boolean;
    batch_zip_export: boolean;
    aspect_ratios: string[];
    resolutions: string[];
    fps_options: number[];
  };
}

export interface TextOverlay {
  start: number;
  end: number;
  text: string;
  position: 'top' | 'middle' | 'bottom';
  color: string;
  font_size: number;
}

export interface Brand {
  style: CaptionStyleId;
  accent: string;
  watermark: string;
  watermark_logo: boolean;
  font_size: number;
  weight: 'regular' | 'bold';
  position: 'bottom' | 'middle' | 'top';
  custom_logo: boolean;
  logo_x: number;
  logo_y: number;
  logo_scale: number;
  hook_text: string;
  hook_position: 'top' | 'middle' | 'bottom';
  text_overlays?: TextOverlay[];
  highlight: string;
}

export interface Reframe {
  mode: 'auto' | 'manual' | 'split' | 'fit';
  offset_x: number;
  offset_y: number;
  zoom: number;
}

export interface AudioOptions {
  remove_silence: boolean;
  min_silence_s: number;
  silence_pad_s: number;
  remove_fillers: boolean;
  denoise: boolean;
  loudnorm: boolean;
  mute: boolean;
  music: boolean;
  music_volume: number;
  music_duck: boolean;
  source_regions?: Segment[] | null;
  source_start: number | null;
  source_end: number | null;
  source_gain_db: number;
  source_fade_in_s: number;
  source_fade_out_s: number;
}

export interface Segment {
  start: number;
  end: number;
}

export interface Revision {
  revision: string;
  spec: Record<string, unknown>;
  download: string;
}

export interface PublishingPlan {
  made_for_kids?: boolean | null;
  id: string;
  project: string;
  clip: number;
  platform: string;
  caption: string;
  scheduled_at: string;
  status: string;
}

export interface BrandKit {
  name: string;
  caption_style: CaptionStyleId;
  accent: string;
  highlight: string;
  font: string;
  font_size: number;
  weight: 'regular' | 'bold';
  position: 'bottom' | 'middle' | 'top';
  watermark: string;
  watermark_logo: boolean;
  custom_logo: boolean;
  logo_x: number;
  logo_y: number;
  logo_scale: number;
  music_volume: number;
  music_duck: boolean;
  assets: {
    logo: string | null;
    intro: string | null;
    outro: string | null;
    music: string | null;
    broll: string | null;
  };
}

export const DEFAULT_BRAND: Brand = {
  style: 'karaoke',
  accent: '#ff5e1a',
  watermark: '',
  watermark_logo: false,
  font_size: 68,
  weight: 'bold',
  position: 'bottom',
  custom_logo: false,
  logo_x: 0.82,
  logo_y: 0.04,
  logo_scale: 0.17,
  hook_text: '',
  hook_position: 'top',
  text_overlays: [],
  highlight: '#ff5e1a',
};

export const DEFAULT_REFRAME: Reframe = {
  mode: 'auto',
  offset_x: 0,
  offset_y: 0,
  zoom: 1,
};

export const DEFAULT_AUDIO: AudioOptions = {
  remove_silence: false,
  min_silence_s: 0.7,
  silence_pad_s: 0.14,
  remove_fillers: false,
  denoise: false,
  loudnorm: false,
  mute: false,
  music: false,
  music_volume: 0.22,
  music_duck: true,
  source_regions: null,
  source_start: null,
  source_end: null,
  source_gain_db: 0,
  source_fade_in_s: 0,
  source_fade_out_s: 0,
};

export const LANGUAGES = [
  ['', 'Default (English)'],
  ['auto', 'Auto-detect (less reliable)'],
  ['en', 'English'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['pt', 'Portuguese'],
  ['it', 'Italian'],
  ['nl', 'Dutch'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['zh', 'Chinese'],
  ['hi', 'Hindi'],
  ['ar', 'Arabic'],
] as const;

export interface ApiKeyItem {
  id: string;
  name: string;
  prefix?: string;
  scopes: string[];
  created_at?: string;
  revoked?: boolean;
  key?: string;
}

export interface WebhookItem {
  id: string;
  url: string;
  events: string[];
  enabled: boolean;
  created_at?: string;
}

export interface ThumbnailItem {
  id: string;
  clip_index: number;
  aspect_ratio?: string;
  headline?: string;
  score?: number;
  url?: string;
  created_at?: string;
}

export interface BrollAsset {
  id: string;
  filename: string;
  tags?: string[] | string;
  duration?: number;
  created_at?: string;
}

export interface BrollSuggestion {
  start: number;
  end: number;
  asset_id?: string;
  reason?: string;
  score?: number;
}

export interface CaptionSegmentItem {
  start: number;
  end: number;
  text: string;
}

export interface EnhanceSpeechResult {
  before?: {
    lufs?: number;
    integrated_lufs?: number | null;
    mean_volume_db?: number | null;
    max_volume_db?: number | null;
    true_peak_dbtp?: number | null;
    rms_db?: number;
    [k: string]: unknown;
  };
  after?: {
    lufs?: number;
    integrated_lufs?: number | null;
    mean_volume_db?: number | null;
    max_volume_db?: number | null;
    true_peak_dbtp?: number | null;
    rms_db?: number;
    [k: string]: unknown;
  };
  download?: string;
  [k: string]: unknown;
}

export interface CatalogHit {
  project_id: string;
  clip_index: number;
  text: string;
  start?: number;
  end?: number;
  score?: number;
  has_face?: boolean;
}

export interface ClipComment {
  id: string;
  timestamp_sec: number;
  x: number;
  y: number;
  instruction: string;
  status: 'open' | 'resolved' | 'dismissed';
  created_at?: string;
}

export interface TeamItem {
  id: string;
  name: string;
  role?: string;
  created_at?: string;
}

export interface TeamMember {
  id: string;
  email: string;
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  status?: 'active' | 'pending';
  created_at?: string;
}

export interface AuditLogEntry {
  id?: string;
  action: string;
  actor?: string;
  detail?: string;
  created_at?: string;
}

export interface DubItem {
  id: string;
  clip_index: number;
  target_language: string;
  voice?: string;
  tts_engine?: string;
  translation_engine?: string;
  speech_tempo?: number;
  caption_timing?: 'estimated' | 'none';
  duck_original_db?: number;
  burn_captions?: boolean;
  download?: string;
  created_at?: string;
}

export type TrendFocus = 'any' | 'shorts' | 'long';

export interface TrendVideo {
  url: string;
  title: string;
  channel: string;
  views: number | null;
  duration: number | null;
  thumbnail: string;
}

export interface TrendIdea {
  title: string;
  hook: string;
  format: 'short' | 'long';
  why: string;
}

export interface TrendReport {
  topic: string;
  focus: TrendFocus;
  videos_read: number;
  median_views: number | null;
  month_median_views: number | null;
  phrases: Array<{ phrase: string; videos: number }>;
  rising_phrases: Array<{ phrase: string; videos: number }>;
  hashtags: string[];
  formats: Array<{ id: string; label: string; share: number; median_views: number | null; lift: number | null; example: string }>;
  lengths: Array<{ id: string; label: string; share: number; median_views: number | null }>;
  channels: Array<{ channel: string; videos: number }>;
  top_videos: TrendVideo[];
  rising_videos: TrendVideo[];
  summary: string;
  ideas: TrendIdea[];
  plan: Array<{ day: number; title: string; format: 'short' | 'long'; note: string }>;
  ideas_source: 'ai' | 'counts';
  ai_model: string | null;
  made_at: number;
}

export interface TrendJob {
  id: string;
  topic: string;
  focus: TrendFocus;
  status: 'queued' | 'working' | 'done' | 'error';
  step: string;
  error: string | null;
  created_at: number;
  finished_at: number | null;
  report?: TrendReport | null;
}

export interface TrendStatus {
  available: boolean;
  ai_model: string | null;
  focuses: TrendFocus[];
  max_runs_per_hour: number;
}

export interface ScriptDraftScene {
  role: string;
  narration: string;
  visual: string;
}

export interface ScriptDraft {
  id: string;
  description: string;
  seconds: number;
  story_style?: string;
  tone?: string;
  language?: string;
  mode?: 'generate' | 'rewrite';
  status: 'working' | 'done' | 'error';
  error: string | null;
  model: string | null;
  result: {
    title: string;
    hook: string;
    script: string;
    visual_anchor?: string;
    scenes?: ScriptDraftScene[];
    story_style?: string;
    tone?: string;
    language?: string;
    seconds: number;
    words: number;
    estimated_seconds: number;
  } | null;
}

export interface GalleryItem {
  id: string;
  title: string;
  description?: string;
  category?: string;
  aspect_ratio?: string;
  preset?: Record<string, unknown>;
  seeded?: boolean;
}

export type VideoGenMode = 'live_transition' | 'image_to_video' | 'video_to_video' | 'text_to_video';
export type VideoGenAspect = '9:16' | '16:9' | '1:1';
export type VideoGenQuality = 'fast' | 'balanced' | 'high';

export interface VideoGenStylePreset {
  id: string;
  label: string;
  prompt_suffix: string;
}

export interface VideoGenStatus {
  available: boolean;
  ready: boolean;
  model_id: string;
  model_name: string;
  license: string;
  worker_python?: string | null;
  torch_version?: string | null;
  cuda_version?: string | null;
  diffusers_version?: string | null;
  hf_cache?: string | null;
  model_cached?: boolean;
  gpu_name?: string | null;
  vram_total_mb?: number | null;
  vram_free_mb?: number | null;
  supported_modes: VideoGenMode[];
  aspect_ratios: Array<{ id: VideoGenAspect; width: number; height: number }>;
  durations: Array<{ seconds: number; frames: number; fps: number }>;
  qualities: Array<{ id: VideoGenQuality; steps: number; label: string }>;
  styles: VideoGenStylePreset[];
  supports_reference_image: boolean;
  max_image_mb?: number;
  max_video_mb?: number;
  max_video_duration_s?: number;
  limitations: string[];
  reason?: string | null;
}

export interface VideoGenJob {
  id: string;
  status: 'queued' | 'running' | 'complete' | 'cancelled' | 'failed';
  stage: string;
  progress: number;
  step: number;
  total_steps: number;
  message: string;
  error: string | null;
  mode: VideoGenMode;
  prompt: string;
  negative_prompt: string;
  style: string;
  aspect_ratio: VideoGenAspect;
  duration_s: number;
  quality: VideoGenQuality;
  strength: number;
  seed: number;
  model_id: string;
  has_input_video: boolean;
  has_input_image: boolean;
  has_reference_image: boolean;
  width: number | null;
  height: number | null;
  actual_duration: number | null;
  peak_vram_mb: number | null;
  elapsed_s: number;
  editor_project_id: string | null;
  output_url: string | null;
  ai_segment_url: string | null;
  poster_url: string | null;
  created_at: number;
  updated_at: number;
}

export type OpenMotionStyleId =
  | 'podcast_captions'
  | 'social_highlights'
  | 'business_promo'
  | 'cinematic_storytelling';

export interface OpenMotionStyle {
  id: OpenMotionStyleId;
  name: string;
  tagline: string;
  description: string;
  default_ratio: '9:16' | '16:9' | '1:1' | '4:5';
  default_platform: string;
  caption_style: string;
  color_grade: string;
  transition: string;
  default_primary: string;
  default_accent: string;
  intro_default: boolean;
  outro_default: boolean;
  waveform: boolean;
  progress_bar: boolean;
  dynamic_zoom: boolean;
  letterbox: boolean;
  music_default: boolean;
  badges: string[];
}

export interface OpenMotionPlatform {
  id: string;
  label: string;
  ratio: '9:16' | '16:9' | '1:1' | '4:5';
  width: number;
  height: number;
  max_duration_s: number;
}

export interface OpenMotionStatus {
  ready: boolean;
  engine: string;
  spec_version: string;
  license: string;
  external_api_required: boolean;
  cost_per_render_usd: number;
  optional_llm_configured: boolean;
  styles_count: number;
  platforms_count: number;
  capabilities: {
    ffmpeg: boolean;
    nvenc: boolean;
    libass_captions: boolean;
    faster_whisper: boolean;
    pillow: boolean;
    opencv: boolean;
  };
  storage?: {
    configured: boolean;
    backend: string;
    bucket_set: boolean;
  };
}

export interface OpenMotionReferenceProfile {
  reference_id?: string;
  filename?: string;
  aspect_ratio: string;
  width?: number;
  height?: number;
  duration?: number;
  cut_count?: number;
  cuts_per_minute?: number;
  avg_shot_duration_sec?: number;
  avg_motion?: number;
  avg_brightness?: number;
  pacing: string;
  primary_color: string;
  dominant_color?: string;
  accent_color: string;
  palette: string[];
  recommended_style: OpenMotionStyleId;
  recommended_transition?: string;
  recommended_dynamic_zoom?: boolean;
}

export interface OpenMotionJobResult {
  job_id: string;
  project_id: string;
  clip_index: number;
  mode: 'preview' | 'export';
  style_id: OpenMotionStyleId;
  style_name: string;
  ratio: string;
  platform: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  has_audio: boolean;
  size_bytes: number;
  encoder: string;
  effects_applied: string[];
  media_url: string;
  preview_url: string;
  download_url: string;
  package_url: string;
  storage_backend: string;
  storage_key?: string | null;
  signed_download_url?: string | null;
  brand_name: string;
  primary_color: string;
  accent_color: string;
  motion_md: string;
  design_md: string;
  reference_profile?: OpenMotionReferenceProfile | null;
}

export interface OpenMotionJob {
  id: string;
  project_id?: string;
  job_type: string;
  status: 'queued' | 'running' | 'complete' | 'failed' | 'canceled';
  progress_pct: number;
  current_step: string;
  eta_seconds?: number | null;
  error?: string | null;
  logs: Array<{ ts: string; step: string; message: string }>;
  payload: Record<string, unknown>;
  result: OpenMotionJobResult | null;
  created_at: string;
  updated_at: string;
}


export interface FacelessTheme {
  id: string;
  label: string;
  description: string;
  accent_hex: string;
  orb_a: number[];
  orb_b: number[];
}

export interface FacelessVoice {
  id: string;
  label: string;
  gender: string;
  locale: string;
  style?: string;
}

export type RenderEngineId = 'ffmpeg' | 'remotion' | 'hyperframes';

export interface RenderTemplateInfo {
  id: string;
  engine: RenderEngineId;
  label: string;
  description: string;
  default_props?: Record<string, unknown>;
  available: boolean;
}

export interface RenderEngineMeta {
  id: RenderEngineId;
  label: string;
  available: boolean;
  installed?: boolean;
  default?: boolean;
  version?: string | null;
  reason?: string | null;
  templates: RenderTemplateInfo[];
}

export interface RenderEnginesStatus {
  default: RenderEngineId;
  node?: { available: boolean; version?: string | null };
  chrome?: { available: boolean };
  engines: Record<RenderEngineId, RenderEngineMeta>;
}

export type FacelessVisualModeId = 'ai_scenes' | 'ai_motion' | 'owned_stills';

export interface FacelessVisualMode {
  id: FacelessVisualModeId;
  label: string;
  engine: string;
  description: string;
  speed_badge: string;
  available: boolean;
}

export interface FacelessOptions {
  available: boolean;
  soundtrack_import_available?: boolean;
  tts_primary: string | null;
  tts_fallback: string | null;
  neural_voice?: { available: boolean; reason: string; timing: 'estimated' | 'whisper-if-matched';
    voice_count?: number; setup_state?: 'not-configured' | 'runtime-unavailable' | 'unsupported-pack' | 'ready';
    source?: 'explicit' | 'engine-models' };
  nvenc: boolean;
  visual_modes?: FacelessVisualMode[];
  default_visual_mode?: FacelessVisualModeId;
  render_engines?: RenderEnginesStatus;
  render_templates?: RenderTemplateInfo[];
  default_render_engine?: RenderEngineId;
  themes: FacelessTheme[];
  voices: FacelessVoice[];
  caption_styles: string[];
  caption_style_details?: Array<{ id: string; label: string; category: string; description: string }>;
  highlight_colors: Array<{ id: string; label: string }>;
  aspect_ratios: Array<{ id: '9:16' | '16:9' | '1:1'; width: number; height: number }>;
}

export interface FacelessJob {
  id: string;
  status: 'queued' | 'processing' | 'complete' | 'failed';
  stage: string;
  progress: number;
  message: string;
  error: string | null;
  hook: string;
  script: string;
  theme: string;
  voice: string;
  caption_style: string;
  captions_enabled?: boolean;
  highlight_color: string;
  aspect_ratio: '9:16' | '16:9' | '1:1';
  ambient_music: boolean;
  soundtrack_imported?: boolean;
  soundtrack_volume?: number;
  soundtrack_ducking?: boolean;
  soundtrack_duration?: number | null;
  visual_mode?: FacelessVisualModeId;
  visual_engine?: string | null;
  render_engine?: RenderEngineId;
  render_template?: string;
  width?: number | null;
  height?: number | null;
  duration_s?: number | null;
  word_count?: number | null;
  beat_count?: number | null;
  tts_engine?: string | null;
  encoder?: string | null;
  file_size?: number | null;
  elapsed_s?: number | null;
  has_output: boolean;
  has_poster: boolean;
  created_at: number;
  updated_at: number;
}

export type SocialPlatformId = 'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'linkedin' | 'x';

export interface SocialPlatformStatus {
  id: SocialPlatformId;
  label: string;
  configured: boolean;
  /* Setup details, sent to operators only. */
  missing_env?: string[];
  required_env?: string[];
  optional_env?: string[];
  scopes?: string[];
  redirect_uri?: string;
  docs_url?: string;
  api_tier?: string;
  review_requirements?: string;
  notes?: string;
  supports_refresh: boolean;
  supports_thumbnail: boolean;
  supports_analytics: boolean;
  supports_title: boolean;
  supports_direct_upload: boolean;
  requires_public_media_url: boolean;
  public_media_ready: boolean;
  max_caption_length: number;
  max_title_length: number;
  max_video_mb: number;
  recommended_ratios: string[];
  privacy_options: string[];
  default_privacy: string;
}

export interface SocialPlatformsResponse {
  platforms: SocialPlatformStatus[];
  operator?: boolean;
  encryption?: {
    env_var: string;
    source: string;
    key_count: number;
    env_configured: boolean;
  };
  public_media_ready: boolean;
  redirect_base_source?: 'env' | 'public_url' | 'stable_desktop_port' | 'ephemeral_desktop_port' | 'request_origin';
  redirect_uri_ephemeral?: boolean;
  desktop_env_path?: string;
  desktop_env_loaded?: string[];
}

export interface SocialAccount {
  id: string;
  platform: SocialPlatformId;
  platform_account_id: string;
  account_type: string;
  username: string;
  display_name: string;
  avatar_url: string;
  status: 'connected' | 'token_expiring' | 'reauth_required' | 'disconnected' | 'error';
  has_refresh_token: boolean;
  token_expires_at: string | null;
  scopes: string[];
  metadata: Record<string, unknown>;
  last_error: string | null;
  last_refreshed_at: string | null;
  connected_at: string;
  updated_at: string;
}

export interface SocialDisconnectResult {
  id: string;
  platform: SocialPlatformId;
  status: SocialAccount['status'];
  revoked_upstream?: boolean;
  note?: string;
}

export interface SocialPostAttempt {
  id: string;
  attempt_number: number;
  status: string;
  remote_id: string | null;
  error: string | null;
  started_at: string;
  finished_at: string;
}

export interface SocialPostAnalytics {
  supported: boolean;
  reason?: string;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  reach?: number;
  watch_time_ms?: number;
}

export interface SocialPost {
  id: string;
  social_account_id: string;
  platform: SocialPlatformId;
  project_id: string;
  clip_index: number;
  edit_revision: string | null;
  title: string;
  caption: string;
  hashtags: string[];
  has_thumbnail: boolean;
  thumbnail_source: string | null;
  privacy: string | null;
  platform_options: Record<string, unknown>;
  mode: 'draft' | 'scheduled' | 'immediate';
  status: 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'cancelled' | 'needs_audience';
  scheduled_at: string | null;
  timezone: string;
  idempotency_key: string | null;
  remote_post_id: string | null;
  remote_post_url: string;
  remote_container_id: string;
  status_detail: string;
  attempts: number;
  max_attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  analytics: SocialPostAnalytics | null;
  analytics_fetched_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  duplicate?: boolean;
  account?: {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string;
    status: string;
  };
  attempt_history?: SocialPostAttempt[];
}

export interface SocialAnalyticsSummary {
  totals: {
    published: number;
    scheduled: number;
    failed: number;
    draft: number;
    views: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    reach: number;
  };
  by_platform: Record<string, { published: number; views: number; likes: number; comments: number; shares: number }>;
  recent_published: SocialPost[];
}

export interface StudioVoice {
  id: string;
  name: string;
  locale: string;
  language: string;
  language_code: string;
  gender: string;
  personalities: string[];
  styles: string[];
  local?: boolean;
  engine?: string;
}

export interface CutoutStatus {
  ready: boolean;
  downloading: boolean;
  progress: number;
  size_mb: number;
  error: string;
}

export type VideoToolId = 'stabilize' | 'slow_motion' | 'resize' | 'remove_background';

export interface VideoToolsStatus {
  available: boolean;
  max_upload_mb: number;
  tools: Record<VideoToolId, { label: string; max_seconds: number }>;
  transparent_video: boolean;
  background_model: CutoutStatus;
}

export interface VideoToolJob {
  id: string;
  tool: VideoToolId;
  label: string;
  options: Record<string, string | number | boolean>;
  status: 'uploading' | 'queued' | 'working' | 'done' | 'error';
  progress: number;
  message: string;
  error: string;
  source_name: string;
  duration: number;
  jobs_ahead: number;
  created_at: number;
  finished_at: number | null;
  expires_at: number | null;
  output: { filename: string; size_bytes: number; media_type: string } | null;
}

export interface CaptionTranslation {
  language: string;
  engine: string;
  segments: CaptionSegmentItem[];
}
