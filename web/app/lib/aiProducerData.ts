import { VIDEOS, type Media } from './catalog';

export const HERO_WALL_CLIPS = [
  { id: 'hw1', media: VIDEOS.featCooking, label: 'Health & Fitness', spec: '9:16 · Karaoke ASS', portrait: true },
  { id: 'hw2', media: VIDEOS.solEcommerce, label: 'Ecommerce & DTC', spec: 'Brand Kit · B-Roll', portrait: true },
  { id: 'hw3', media: VIDEOS.solAdvertiser, label: 'Paid Hook Cut', spec: 'NVENC · 1080×1920', portrait: true },
  { id: 'hw4', media: VIDEOS.featDubbing, label: 'Talking Head', spec: 'OpenCV · Active Speaker', portrait: true },
];

export type HowChip = {
  id: string;
  label: string;
  status: 'Ready' | 'Partial';
  title: string;
  detail: string;
  endpoint: string;
  media: Media;
  specBadge: string;
  href: string;
  linkLabel: string;
  portrait?: boolean;
};

export const HOW_IT_WORKS_CHIPS: HowChip[] = [
  {
    id: 'raw-clip',
    label: 'Raw clip',
    status: 'Ready',
    title: 'Drop a local MP4/MOV or paste a public URL',
    detail: 'POST /projects ingests files up to 4 GiB by default (configurable via CLIPPER_MAX_UPLOAD_MB) or downloads public links via SSRF-guarded yt-dlp.',
    endpoint: 'POST /projects (auto_edit=true)',
    media: VIDEOS.podcast,
    specBadge: 'Ingest · Local 4 GiB',
    href: '/ai-producer/how-it-works',
    linkLabel: 'Inspect all 7 stages',
  },
  {
    id: 'style-preset',
    label: 'Style Preset',
    status: 'Ready',
    title: 'Apply niche caption & aspect ratio defaults',
    detail: 'Pick karaoke, clean, or bold libass captions, target duration (30s–60s), and 9:16, 1:1, or 16:9 reframing before rendering.',
    endpoint: 'PUT /api/brand-kit',
    media: VIDEOS.v2,
    specBadge: '7 Niche Presets',
    href: '/ai-producer/presets',
    linkLabel: 'Customize style presets',
    portrait: true,
  },
  {
    id: 'brand-kit',
    label: 'Brand Kit',
    status: 'Ready',
    title: 'Stamp logo watermark, music ducking & local B-roll',
    detail: 'brandkit.py and compose.py automatically apply your saved PNG logo, duck background music under speech, and overlay uploaded B-roll.',
    endpoint: 'POST /api/brand-kit/assets/{kind}',
    media: VIDEOS.solAgency,
    specBadge: 'brandkit.py · compose.py',
    href: '/features/brand-templates',
    linkLabel: 'Explore Brand Kit',
  },
  {
    id: 'studio-edits',
    label: 'Studio Edits',
    status: 'Ready',
    title: 'Refine cuts, silence trims & transitions in Studio',
    detail: 'Adjust up to 20 timeline segments with Cut, Fade, or Zoom transitions, -14 LUFS loudnorm, and automatic caption timestamp remapping.',
    endpoint: 'POST /projects/{id}/clips/{i}/timeline',
    media: VIDEOS.solMarketer,
    specBadge: 'editor.py · 20 Segments',
    href: '/ai-producer/revisions',
    linkLabel: 'See revision loop',
  },
  {
    id: 'v2-revision',
    label: 'v2 Revision',
    status: 'Ready',
    title: 'Every render lands as an immutable SQLite revision',
    detail: 'Compare v1 and v2 side by side, download a batch ZIP, or hand off an FCPXML 1.9 timeline straight into DaVinci Resolve or Final Cut Pro.',
    endpoint: 'GET /projects/{id}/revisions',
    media: VIDEOS.solBroadcast,
    specBadge: 'SQLite · FCPXML 1.9',
    href: '/ai-producer/revisions',
    linkLabel: 'Explore revisions & XML',
  },
];

export type SourceTab = {
  id: 'local' | 'url' | 'reference';
  label: string;
  status: 'Ready' | 'Planned';
  headline: string;
  body: string;
  rawMedia: Media;
  editedMedia: Media;
  rawSpec: string;
  editedSpec: string;
};

export const SOURCE_TABS: SourceTab[] = [
  {
    id: 'local',
    label: 'Local File',
    status: 'Ready',
    headline: 'Ingest raw studio recordings directly from disk',
    body: 'Upload MP4, MOV, MKV, or WebM straight to localhost:8000. Faster-Whisper transcribes locally and auto_edit renders clip #1 with active-speaker crop and libass captions.',
    rawMedia: VIDEOS.debate,
    editedMedia: VIDEOS.v3,
    rawSpec: '16:9 Raw Master',
    editedSpec: '9:16 Auto-Edit · Ready',
  },
  {
    id: 'url',
    label: 'URL Import',
    status: 'Ready',
    headline: 'Pull public videos through SSRF-guarded yt-dlp',
    body: 'Paste a public YouTube or media URL into Studio. ingestion.py validates public HTTP/HTTPS hosts, downloads locally, scores spoken hooks, and builds your first cut.',
    rawMedia: VIDEOS.solLivestream,
    editedMedia: VIDEOS.vertical,
    rawSpec: 'Public URL · yt-dlp',
    editedSpec: '9:16 Captioned · Ready',
  },
  {
    id: 'reference',
    label: 'Reference Style',
    status: 'Ready',
    headline: 'Match a reference video’s pacing, cuts & caption layout',
    body: 'POST /projects/{id}/reference-style analyzes a reference clip with FFmpeg and OpenCV to extract cut cadence, aspect ratio, and loudness into a reusable style spec.',
    rawMedia: VIDEOS.business,
    editedMedia: VIDEOS.female,
    rawSpec: 'POST .../reference-style',
    editedSpec: 'Style Spec · Ready',
  },
];

export type NichePreset = {
  id: string;
  name: string;
  captionStyle: 'karaoke' | 'clean' | 'bold';
  aspect: '9:16' | '1:1' | '16:9';
  pacing: string;
  format: string;
  traits: string[];
  media: Media;
  portrait?: boolean;
  specBadge: string;
};

export const NICHE_PRESETS: NichePreset[] = [
  {
    id: 'coaches',
    name: 'Coaches & Experts',
    captionStyle: 'bold',
    aspect: '9:16',
    pacing: 'Tight silence trim · 30–45s hooks',
    format: 'Talking head',
    traits: ['Bold 4-word libass emphasis', 'Silence & filler cut (audio_ops.py)', 'Bottom safe-zone placement'],
    media: VIDEOS.v1,
    portrait: true,
    specBadge: 'Bold ASS · Talking Head',
  },
  {
    id: 'creators-podcasts',
    name: 'Creators & Podcasts',
    captionStyle: 'karaoke',
    aspect: '9:16',
    pacing: 'Active-speaker lock · 45–60s',
    format: 'Podcast clip',
    traits: ['OpenCV mouth-motion speaker tracking', 'Karaoke active-word highlight', '-14 LUFS dialogue normalization'],
    media: VIDEOS.featPodcastDuo,
    specBadge: 'OpenCV · Karaoke ASS',
  },
  {
    id: 'ecommerce',
    name: 'Ecommerce & DTC',
    captionStyle: 'bold',
    aspect: '9:16',
    pacing: 'Product B-roll cutaways · 30s',
    format: 'Product demo',
    traits: ['Local B-roll overlay (compose.py)', 'Brand Kit logo watermark', 'Music bed with auto speech ducking'],
    media: VIDEOS.solEcommerce,
    portrait: true,
    specBadge: 'compose.py · Brand Kit',
  },
  {
    id: 'tech-saas',
    name: 'Tech & SaaS',
    captionStyle: 'clean',
    aspect: '16:9',
    pacing: 'Structured walkthrough · 45–60s',
    format: 'Demo & keynote',
    traits: ['Clean readable libass typography', '20-segment timeline assembly', 'FCPXML 1.9 handoff to Resolve'],
    media: VIDEOS.solMarketer,
    specBadge: 'Clean ASS · FCPXML 1.9',
  },
  {
    id: 'real-estate',
    name: 'Real Estate',
    captionStyle: 'clean',
    aspect: '9:16',
    pacing: 'Room-to-room cuts · 30–45s',
    format: 'Property tour',
    traits: ['FFmpeg afftdn room echo cleanup', 'Brokerage PNG watermark', 'Smoothed active-speaker crop'],
    media: VIDEOS.solRealEstate,
    specBadge: 'afftdn · -14 LUFS',
  },
  {
    id: 'health-fitness',
    name: 'Health & Fitness',
    captionStyle: 'karaoke',
    aspect: '9:16',
    pacing: 'High-tempo cuts · 30s',
    format: 'Vertical coach',
    traits: ['High-contrast karaoke captions', 'Zoom/Cut timeline transitions', '1080×1920 NVENC or libx264'],
    media: VIDEOS.featCooking,
    portrait: true,
    specBadge: 'Karaoke · 1080×1920',
  },
  {
    id: 'local-business',
    name: 'Local Business',
    captionStyle: 'clean',
    aspect: '1:1',
    pacing: 'Clear Q&A highlights · 45s',
    format: 'Square & vertical',
    traits: ['1:1 square & 9:16 dual revisions', 'Consistent Brand Kit styling', 'Local SQLite release planner'],
    media: VIDEOS.solChurch,
    specBadge: '1:1 Square · Brand Kit',
  },
];

export const REVISION_STEPS = [
  {
    step: '01',
    status: 'Ready' as const,
    title: 'Inspect clip window & transcript',
    body: 'Open any ranked clip in CLIPPER Studio to adjust start/end timestamps, split pauses, or edit up to 20 segments.',
    endpoint: 'POST /projects/{id}/clips/{i}/edits',
  },
  {
    step: '02',
    status: 'Ready' as const,
    title: 'Tweak captions, Brand Kit & audio',
    body: 'Switch karaoke/clean/bold captions, toggle -14 LUFS loudnorm, or layer local B-roll cutaways without re-uploading.',
    endpoint: 'POST /projects/{id}/clips/{i}/timeline',
  },
  {
    step: '03',
    status: 'Ready' as const,
    title: 'Pin comments on a frame or timeline range',
    body: 'Save pinned frame/timeline notes via GET/POST/PATCH .../comments and execute them into a real FFmpeg revision via POST .../comments/apply.',
    endpoint: 'POST .../comments/apply',
  },
  {
    step: '04',
    status: 'Ready' as const,
    title: 'Compare immutable v1 / v2 revisions & export',
    body: 'Every render saves a new immutable revision in SQLite so you can keep v2, revert to v1, or export FCPXML 1.9.',
    endpoint: 'GET /projects/{id}/revisions',
  },
];

export const AI_PRODUCER_FAQS = [
  {
    q: 'What does CLIPPER AI Producer run locally?',
    a: 'AI Producer is live locally on port 8000: POST /projects/{id}/produce runs multi-clip batch planning & rendering (Ollama + deterministic local fallback), POST /projects/{id}/reference-style extracts cut cadence/aspect/loudness, POST .../comments/apply executes pinned frame/timeline comments into real FFmpeg revisions, and clipper-mcp exposes 8 tools over stdio JSON-RPC 2.0.',
  },
  {
    q: 'Does AI Producer generate synthetic video with AI?',
    a: 'No. CLIPPER edits your real recorded footage — trimming silence, tracking the active speaker, burning word-timed captions, applying Brand Kit assets, and normalizing audio. Your face, voice, and footage stay 100% authentic.',
  },
  {
    q: 'What file formats and aspect ratios are supported?',
    a: 'Local ingest accepts MP4, MOV, MKV, and WebM up to 4 GiB by default (configurable via CLIPPER_MAX_UPLOAD_MB), plus public URLs via SSRF-guarded yt-dlp. Export supports 9:16 vertical, 1:1 square, and 16:9 widescreen up to 4K.',
  },
  {
    q: 'How fast is local processing?',
    a: 'Speed depends on your workstation hardware. NVIDIA CUDA/NVENC hardware encoding is detected automatically when available; systems without a dedicated GPU fall back cleanly to CPU libx264 and OpenCV Haar tracking.',
  },
  {
    q: 'Can I hand off AI Producer cuts to DaVinci Resolve or Final Cut Pro?',
    a: 'Yes. FCPXML 1.9 export (GET/POST /projects/{id}/clips/{i}/export-xml) is Ready today and links directly to your local source master without generational re-encoding.',
  },
  {
    q: 'Does my footage leave my computer?',
    a: 'No. Everything runs locally through python -m clipper.serve on 127.0.0.1:8000 with SQLite persistence. Zero cloud uploads and zero third-party model training.',
  },
];

export const PIPELINE_STAGES = [
  { num: '01', name: 'Ingest', status: 'Ready' as const, module: 'ingestion.py', endpoint: 'POST /projects', detail: 'Accepts local MP4/MOV/MKV/WebM (4 GiB default) or SSRF-guarded public URLs via yt-dlp.' },
  { num: '02', name: 'Faster-Whisper Transcribe', status: 'Ready' as const, module: 'transcribe.py', endpoint: 'Local Whisper', detail: 'Generates word-level timestamps locally for exact caption alignment and transcript search.' },
  { num: '03', name: 'Speaker Detect', status: 'Ready' as const, module: 'vision.py', endpoint: 'OpenCV / InsightFace', detail: 'Detects faces with OpenCV Haar (or optional InsightFace + ONNX) and scores mouth-motion activity.' },
  { num: '04', name: 'Clip Score', status: 'Ready' as const, module: 'scoring.py', endpoint: 'GET /projects/{id}/clips', detail: 'Scores candidate windows lexically and by spoken density (with optional ClipsAI boundary refinement).' },
  { num: '05', name: 'Ollama Rerank & Produce Plan', status: 'Ready' as const, module: 'ollama_rank.py', endpoint: 'Local Ollama (Optional)', detail: 'Optional local Ollama semantic reranking when installed; deterministic lexical fallback otherwise.' },
  { num: '06', name: 'Reframe & libass Captions', status: 'Ready' as const, module: 'vision.py + branding.py', endpoint: 'PUT /api/brand-kit', detail: 'Builds smoothed FFmpeg crop keyframes and burns karaoke, clean, or bold 4-word ASS captions.' },
  { num: '07', name: 'Render / FCPXML', status: 'Ready' as const, module: 'editor.py + fcpxml.py', endpoint: 'POST .../edits & .../export-xml', detail: 'Renders MP4 up to 4K (NVENC/libx264), saves an immutable SQLite revision, and exports FCPXML 1.9.' },
];
