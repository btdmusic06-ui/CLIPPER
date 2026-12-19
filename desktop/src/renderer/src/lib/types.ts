export interface Account {
  email: string;
  plan: string;
  used: number;
  allowance: number;
  remaining: number;
}

export interface SessionState {
  authenticated: boolean;
  account: Account | null;
}

export interface ProjectSummary {
  id: string;
  status: string;
  error: string | null;
  title?: string;
  query?: string;
  target_length?: string;
  meta?: {
    clip_count?: number;
    source?: { duration?: number; width?: number; height?: number };
    transcription?: Record<string, unknown>;
    auto_edit_error?: string;
  };
}

export interface Word {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

export interface Clip {
  start: number;
  end: number;
  score?: number;
  rank?: number;
  words: Word[];
  reasons?: string[];
  hook_window?: [number, number] | number[];
  tracking?: Tracking;
  scoring_mode?: string;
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
  clipsai: EngineFlag;
  av: EngineFlag;
  engines: Record<string, EngineFlag>;
  features: {
    url_import: boolean;
    auto_transcription: boolean;
    semantic_scoring: boolean;
    ollama_scoring: boolean;
    speaker_diarization: boolean;
    face_reframe: boolean;
    active_speaker_reframe: boolean;
    clipsai_boundaries: boolean;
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

export interface Brand {
  style: 'karaoke' | 'clean' | 'bold';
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
  caption_style: 'karaoke' | 'clean' | 'bold';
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
  accent: '#A3E635',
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
  highlight: '#A3E635',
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
};

export const LANGUAGES = [
  ['', 'Auto-detect'],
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
