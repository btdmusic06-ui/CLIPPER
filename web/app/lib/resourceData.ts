import { VIDEOS, type Media } from './catalog';

/* 1. CUSTOMER STORIES — HONEST WORKFLOW BLUEPRINTS (ZERO FAKE NAMES/QUOTES/METRICS) */
export type WorkflowBlueprint = {
  id: string;
  audience: 'Creators' | 'Agencies' | 'Podcasters' | 'E-commerce' | 'Real estate' | 'Church';
  title: string;
  summary: string;
  media: Media;
  objectClass?: string;
  specBadge: string;
  inputSpec: string;
  engineSteps: string;
  exportSpec: string;
  toolsUsed: string[];
  studioHref: string;
  solutionHref: string;
};

export const WORKFLOW_BLUEPRINTS: WorkflowBlueprint[] = [
  {
    id: 'bp-creators',
    audience: 'Creators',
    title: 'Solo creator: 40-minute shoot to daily 9:16 captioned shorts',
    summary: 'Automate first-pass clip ranking, vertical reframing, and word-timed libass captions on your own workstation.',
    media: VIDEOS.featCooking,
    specBadge: '9:16 · libass Karaoke',
    inputSpec: 'Local MP4/MOV recording (up to 4 GiB default) or clean public URL via yt-dlp',
    engineSteps: 'Faster-Whisper timestamps → lexical/Ollama ranking → OpenCV active-speaker crop → karaoke ASS burn-in',
    exportSpec: '1080×1920 H.264 MP4s (NVENC or libx264) + immutable SQLite revisions',
    toolsUsed: ['AI Producer', 'Animated captions', 'AI Reframe'],
    studioHref: '/studio?tool=ai-producer&mode=auto-edit',
    solutionHref: '/solutions/creators',
  },
  {
    id: 'bp-agencies',
    audience: 'Agencies',
    title: 'Production agency: versioned client cuts + FCPXML NLE handoff',
    summary: 'Keep unreleased client masters on local storage while versioning revisions and handing structured timelines to Resolve or Final Cut.',
    media: VIDEOS.solAgency,
    specBadge: 'FCPXML 1.9 · Batch ZIP',
    inputSpec: 'Client interview masters (MP4/MOV/MKV) ingested locally on 127.0.0.1:8000',
    engineSteps: '20-segment timeline assembly (editor.py) → Brand Kit watermark & music ducking → SQLite revision history',
    exportSpec: 'Batch ZIP of rendered MP4s + FCPXML 1.9 timeline linked to local source media',
    toolsUsed: ['Editor', 'Brand template', 'Export to XML'],
    studioHref: '/studio?tool=editor',
    solutionHref: '/solutions/agencies',
  },
  {
    id: 'bp-podcasters',
    audience: 'Podcasters',
    title: 'Two-host video podcast: mouth-motion speaker tracking + -14 LUFS audio',
    summary: 'Automatically track whichever co-host is speaking in a 16:9 two-shot and normalize dialogue loudness for mobile feeds.',
    media: VIDEOS.featPodcastDuo,
    specBadge: 'OpenCV · Mouth-Motion',
    inputSpec: '16:9 multi-host video podcast episode (MP4/MOV)',
    engineSteps: 'Faster-Whisper + ClipsAI boundaries → vision.py Haar + mouth-motion tracking → FFmpeg afftdn + -14 LUFS loudnorm',
    exportSpec: 'Smoothed 9:16 vertical MP4s with synced captions and balanced speech levels',
    toolsUsed: ['AI Reframe', 'Enhance speech', 'ClipAnything'],
    studioHref: '/studio?tool=ai-reframe',
    solutionHref: '/solutions/podcasters',
  },
  {
    id: 'bp-ecommerce',
    audience: 'E-commerce',
    title: 'Product demo & unboxing: vertical framing + local B-roll cutaway',
    summary: 'Overlay close-up product shots over founder explanations while preserving voiceover and Brand Kit styling.',
    media: VIDEOS.solEcommerce,
    specBadge: 'compose.py · Local B-Roll',
    inputSpec: 'Founder demo A-roll + local product close-up uploaded to /api/brand-kit/assets/broll',
    engineSteps: 'Transcript window selection → compose.py cutaway overlay [broll_start, broll_end] → Brand Kit logo + bold captions',
    exportSpec: '9:16 social shorts + 1:1 square product page loops + JPEG poster stills',
    toolsUsed: ['AI B-Roll', 'Brand template', 'Thumbnail generator'],
    studioHref: '/studio?tool=ai-b-roll',
    solutionHref: '/solutions/ecommerce',
  },
  {
    id: 'bp-real-estate',
    audience: 'Real estate',
    title: 'Listing walkthrough: on-site echo reduction + brokerage branding',
    summary: 'Clean up hollow room acoustics on location, crop to vertical, and stamp your brokerage watermark automatically.',
    media: VIDEOS.solRealEstate,
    specBadge: 'FFmpeg afftdn · -14 LUFS',
    inputSpec: 'Property walkthrough video + brokerage logo PNG in Brand Kit',
    engineSteps: 'audio_ops.py silence trim & afftdn denoise → active-speaker 9:16 reframe → clean libass captions',
    exportSpec: 'Vertical listing shorts + local SQLite publishing plan (ready_manual)',
    toolsUsed: ['Enhance speech', 'AI Reframe', 'Social scheduler'],
    studioHref: '/studio?tool=enhance-speech',
    solutionHref: '/solutions/real-estate',
  },
  {
    id: 'bp-church',
    audience: 'Church',
    title: 'Sunday sermon: readable midweek devotional clips run by volunteers',
    summary: 'Search the sermon transcript for key quotes, apply clean readable captions, and export balanced audio locally.',
    media: VIDEOS.solChurch,
    specBadge: 'Clean ASS · Local SQLite',
    inputSpec: 'Wide sanctuary service recording (16:9 MP4/MOV)',
    engineSteps: 'Faster-Whisper transcript search → OpenCV speaker crop → clean libass captions + -14 LUFS normalization',
    exportSpec: '9:16 and 16:9 midweek highlight MP4s + local weekly release plan',
    toolsUsed: ['ClipAnything', 'Animated captions', 'Social scheduler'],
    studioHref: '/studio?tool=captions',
    solutionHref: '/solutions/church',
  },
];

/* 2. BLOG — TECHNICAL & WORKFLOW ARTICLES WITH IN-PAGE READER */
export type BlogArticle = {
  id: string;
  category: 'Audio & Captions' | 'Reframe & Vision' | 'Editing & Export' | 'Local Engine';
  title: string;
  excerpt: string;
  readTime: string;
  updated: string;
  media: Media;
  specBadge: string;
  sections: { heading: string; body: string; code?: string }[];
  studioHref: string;
};

export const BLOG_ARTICLES: BlogArticle[] = [
  {
    id: 'local-clipping-architecture',
    category: 'Local Engine',
    title: 'Inside CLIPPER’s local-first video pipeline on port 8000',
    excerpt: 'How FastAPI, SQLite, Faster-Whisper, OpenCV, and FFmpeg work together on your machine without uploading raw footage.',
    readTime: '5 min read',
    updated: 'Dec 2026',
    media: VIDEOS.solBroadcast,
    specBadge: 'FastAPI · SQLite · FFmpeg',
    sections: [
      {
        heading: '1. Private ingest with SSRF protection',
        body: 'CLIPPER runs locally via python -m clipper.serve on 127.0.0.1:8000. File uploads accept MP4, MOV, MKV, and WebM up to 4 GiB by default (configurable via CLIPPER_MAX_UPLOAD_MB). Public URL imports go through yt-dlp with an SSRF guard blocking private/internal IP ranges.',
        code: 'python -m clipper.serve\n# OpenAPI docs: http://127.0.0.1:8000/docs',
      },
      {
        heading: '2. Deterministic fallbacks via /api/capabilities',
        body: 'Optional accelerators — CUDA/NVENC, Ollama, InsightFace, pyannote, and ClipsAI — are probed at runtime. If an optional package is missing, CLIPPER falls back cleanly to CPU libx264, lexical candidate scoring, and OpenCV Haar + mouth-motion tracking.',
      },
      {
        heading: '3. Immutable revisions & zero external posting',
        body: 'Every render in editor.py saves a new immutable revision in SQLite so you can test ratios and caption styles without overwriting previous cuts. Publishing plans in publishing.py stay local and transition to ready_manual when due.',
      },
    ],
    studioHref: '/studio?tool=api',
  },
  {
    id: 'libass-animated-captions',
    category: 'Audio & Captions',
    title: 'Word-timed captions with Faster-Whisper and libass',
    excerpt: 'Why CLIPPER generates ASS subtitle files in 4-word groups and burns them cleanly through FFmpeg + libass.',
    readTime: '4 min read',
    updated: 'Dec 2026',
    media: VIDEOS.solMarketer,
    specBadge: 'Faster-Whisper · libass',
    sections: [
      {
        heading: 'Exact word timings without cloud transcription',
        body: 'Faster-Whisper writes word-level timestamps into your local project directory. branding.py and advanced.py group words into crisp 4-word phrases so vertical viewers can scan every line effortlessly.',
      },
      {
        heading: 'Three live presets configured via Brand Kit',
        body: 'Switch between karaoke (active-word highlight), clean, and bold presets via PUT /api/brand-kit. Font family, size, accent color, and vertical placement persist in SQLite across every project.',
        code: 'PUT /api/brand-kit\n{\n  "caption_style": "karaoke",\n  "font_size": 56,\n  "accent_color": "#a855f7",\n  "position": "bottom"\n}',
      },
      {
        heading: 'Automatic timestamp remap across cuts',
        body: 'When you remove silence in audio_ops.py or combine up to 20 segments in editor.py, CLIPPER remaps every word timestamp automatically so burned captions stay locked to speech.',
      },
    ],
    studioHref: '/studio?tool=captions',
  },
  {
    id: 'opencv-active-speaker-reframe',
    category: 'Reframe & Vision',
    title: 'How OpenCV Haar + mouth-motion tracking reframes 16:9 podcasts to 9:16',
    excerpt: 'A walkthrough of vision.py: detecting faces, scoring active mouth activity, smoothing crop keyframes, and building FFmpeg filters.',
    readTime: '5 min read',
    updated: 'Dec 2026',
    media: VIDEOS.featPodcastDuo,
    specBadge: 'vision.py · OpenCV',
    sections: [
      {
        heading: 'Solving the two-shot podcast crop problem',
        body: 'A static center crop cuts off both hosts in a 16:9 interview. vision.py:analyze_video_tracking detects faces with OpenCV Haar (or optional InsightFace + ONNX) and measures mouth-region motion to identify who is speaking.',
      },
      {
        heading: 'Smoothed crop keyframes prevent whip-pan jitter',
        body: 'Raw per-frame bounding boxes jump nervously. smooth_crop_keyframes damps micro-jitter and outputs a steady camera path converted directly into an FFmpeg crop expression by build_reframe_filter.',
        code: 'GET /projects/{id}/clips/0/tracking?ratio=9:16\n# Returns smoothed crop keyframes used during render',
      },
    ],
    studioHref: '/studio?tool=ai-reframe',
  },
  {
    id: 'fcpxml-nle-handoff',
    category: 'Editing & Export',
    title: 'Zero-re-encode NLE handoff with FCPXML 1.9',
    excerpt: 'Exporting single clips or 20-segment Studio timelines straight into Final Cut Pro and DaVinci Resolve.',
    readTime: '3 min read',
    updated: 'Dec 2026',
    media: VIDEOS.solAgency,
    specBadge: 'fcpxml.py · FCPXML 1.9',
    sections: [
      {
        heading: 'Link directly to your local source masters',
        body: 'Because your raw footage stays on disk, fcpxml.py:build_fcpxml generates an FCPXML 1.9 timeline pointing straight at your original media file — preserving full dynamic range for grading and sound design.',
        code: 'GET /projects/{id}/clips/{index}/export-xml?ratio=9:16\nPOST /projects/{id}/clips/{index}/export-xml',
      },
      {
        heading: 'What is live vs. planned',
        body: 'FCPXML export for single clips and multi-segment timelines is live today alongside MP4 and batch ZIP downloads. Premiere XMEML/EDL variants and embedded caption/marker tracks are on the roadmap.',
      },
    ],
    studioHref: '/studio?tool=export-xml',
  },
  {
    id: 'ffmpeg-audio-loudnorm',
    category: 'Audio & Captions',
    title: 'Cleaning speech with FFmpeg afftdn and -14 LUFS loudnorm',
    excerpt: 'Using deterministic FFmpeg audio filters in audio_ops.py to tame room hum and normalize dialogue loudness.',
    readTime: '4 min read',
    updated: 'Dec 2026',
    media: VIDEOS.solChurch,
    specBadge: 'audio_ops.py · -14 LUFS',
    sections: [
      {
        heading: 'Consistent loudness across mobile feeds',
        body: 'audio_ops.py:build_audio_filter chains FFT-based background noise reduction (afftdn) with EBU R128 loudness normalization targeting -14 LUFS integrated loudness, -1.5 dBTP true peak, and LRA 11.',
        code: 'afftdn=nf=-25,loudnorm=I=-14:TP=-1.5:LRA=11',
      },
      {
        heading: 'Silence trimming + roadmap for ML restoration',
        body: 'Silence and filler removal with automatic caption timestamp remapping is live on /edits and /timeline today. A standalone enhance endpoint and optional ML restoration (DeepFilterNet/Demucs) are planned.',
      },
    ],
    studioHref: '/studio?tool=enhance-speech',
  },
];

/* 3. LEARNING CENTER — 9 DISTINCT VIDEO WALKTHROUGHS */
export type LearningLesson = {
  id: string;
  track: 'Quickstart' | 'Framing & Captions' | 'Finishing & Export';
  title: string;
  duration: string;
  summary: string;
  media: Media;
  specBadge: string;
  steps: string[];
  studioHref: string;
};

export const LEARNING_LESSONS: LearningLesson[] = [
  {
    id: 'l1',
    track: 'Quickstart',
    title: 'Import local footage or a public URL',
    duration: 'Step 01',
    summary: 'Drop an MP4/MOV/MKV/WebM file (up to 4 GiB default) or paste a public link into CLIPPER Studio.',
    media: VIDEOS.podcast,
    specBadge: 'POST /projects',
    steps: ['Start python -m clipper.serve on port 8000', 'Upload local file or paste public URL', 'Optionally toggle auto_edit for clip #1'],
    studioHref: '/studio?tool=ai-producer&mode=auto-edit',
  },
  {
    id: 'l2',
    track: 'Quickstart',
    title: 'Find moments with ClipAnything prompts',
    duration: 'Step 02',
    summary: 'Supply a topic query on import to rank spoken transcript windows lexically and via local Ollama.',
    media: VIDEOS.solLivestream,
    specBadge: 'Transcript + Ollama',
    steps: ['Enter a topic query on import', 'Inspect ranked candidates via GET /projects/{id}/clips', 'Open the strongest window in Editor'],
    studioHref: '/studio?tool=clip-anything',
  },
  {
    id: 'l3',
    track: 'Quickstart',
    title: 'Assemble multi-segment timelines',
    duration: 'Step 03',
    summary: 'Combine up to 20 timestamp segments with cut, fade, and zoom transitions and save immutable revisions.',
    media: VIDEOS.solMarketer,
    specBadge: 'Up to 20 Segments',
    steps: ['Trim pauses or reorder talking points', 'Pick Cut, Fade, or Zoom transitions', 'Render immutable revision to SQLite'],
    studioHref: '/studio?tool=editor',
  },
  {
    id: 'l4',
    track: 'Framing & Captions',
    title: 'Style karaoke, clean, and bold captions',
    duration: 'Step 04',
    summary: 'Configure word-timed ASS captions rendered locally via FFmpeg + libass.',
    media: VIDEOS.featCooking,
    specBadge: 'libass Burn-In',
    steps: ['Choose karaoke, clean, or bold in Brand Kit', 'Set font size, accent color, and bottom/center placement', 'Render sharp burned captions'],
    studioHref: '/studio?tool=captions',
  },
  {
    id: 'l5',
    track: 'Framing & Captions',
    title: 'Reframe 16:9 interviews to 9:16 active speaker',
    duration: 'Step 05',
    summary: 'Track whoever is talking with OpenCV Haar + mouth-motion detection and smoothed crop keyframes.',
    media: VIDEOS.featPodcastDuo,
    specBadge: 'OpenCV Tracking',
    steps: ['Select 9:16 or 1:1 output aspect ratio', 'Enable active-speaker tracking (vision.py)', 'Preview smoothed crop before rendering'],
    studioHref: '/studio?tool=ai-reframe',
  },
  {
    id: 'l6',
    track: 'Framing & Captions',
    title: 'Overlay local B-roll cutaways',
    duration: 'Step 06',
    summary: 'Upload your own cutaway clip and composite it across [start, end] seconds while keeping voiceover intact.',
    media: VIDEOS.featBroll,
    specBadge: 'compose.py Overlay',
    steps: ['Upload local cutaway to /api/brand-kit/assets/broll', 'Set broll_start and broll_end on the timeline', 'Render cleanly with continuous speech audio'],
    studioHref: '/studio?tool=ai-b-roll',
  },
  {
    id: 'l7',
    track: 'Finishing & Export',
    title: 'Save logo, music, and intro in Brand Kit',
    duration: 'Step 07',
    summary: 'Lock your channel watermark, background music ducking, and intro bumper once in local SQLite.',
    media: VIDEOS.solEcommerce,
    specBadge: '/api/brand-kit',
    steps: ['Upload logo PNG, music bed, or intro clip', 'Save caption typography defaults', 'Apply automatically on every render'],
    studioHref: '/studio?tool=brand-templates',
  },
  {
    id: 'l8',
    track: 'Finishing & Export',
    title: 'Clean speech with afftdn and -14 LUFS',
    duration: 'Step 08',
    summary: 'Reduce background hiss, trim dead air, and normalize vocal loudness with FFmpeg audio filters.',
    media: VIDEOS.solChurch,
    specBadge: 'audio_ops.py',
    steps: ['Enable AudioOptions on clip edit or timeline', 'Toggle silence/filler trim with caption remap', 'Export balanced -14 LUFS dialogue'],
    studioHref: '/studio?tool=enhance-speech',
  },
  {
    id: 'l9',
    track: 'Finishing & Export',
    title: 'Export MP4, batch ZIP, and FCPXML 1.9',
    duration: 'Step 09',
    summary: 'Deliver finished MP4s up to 4K, download batch ZIPs, or hand off FCPXML timelines to Resolve or Final Cut.',
    media: VIDEOS.solBroadcast,
    specBadge: 'FCPXML 1.9 · 4K',
    steps: ['Choose 720p–4K resolution and FPS', 'Download MP4 or batch ZIP', 'Export FCPXML 1.9 via GET/POST .../export-xml'],
    studioHref: '/studio?tool=export-xml',
  },
];

/* 4. HELP CENTER — SEARCHABLE DOCS (STATIC, ZERO /api/capabilities AUTO-FETCH) */
export type HelpArticle = {
  id: string;
  section: string;
  title: string;
  summary: string;
  body: string[];
  code?: string;
  statusNote?: string;
};

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'local-setup',
    section: 'Local Setup & GPU/FFmpeg',
    title: 'Installing Python, FFmpeg with libass, and optional GPU extras',
    summary: 'Prerequisites for running CLIPPER’s FastAPI engine locally on port 8000.',
    body: [
      'Install Python 3.11+, Node.js 22+, and an FFmpeg build compiled with libass support on your system PATH. CLIPPER probes ffmpeg and ffprobe automatically via media_env.',
      'Core dependencies (fastapi, uvicorn, yt-dlp, opencv-python-headless, numpy) install via pip install -e . from the repository root.',
      'Optional extras: install .[analysis] for Faster-Whisper, pyannote.audio (requires HF_TOKEN), and InsightFace + ONNX Runtime; install .[clipsai] for ClipsAI window refinement. CUDA/NVENC is auto-detected when available.',
    ],
    code: 'pip install -e .\npip install -e ".[analysis]"\npython -m clipper.serve\n# Verify manually: curl http://127.0.0.1:8000/api/capabilities',
  },
  {
    id: 'studio-editor',
    section: 'Studio Editor',
    title: 'Working with segments, aspect ratios, and immutable revisions',
    summary: 'How POST .../edits, POST .../timeline, and SQLite revisions operate.',
    body: [
      'Single-clip renders call POST /projects/{id}/clips/{index}/edits; multi-segment edits call POST /projects/{id}/clips/{index}/timeline with up to 20 segments supporting cut, fade, and zoom transitions.',
      'Every render produces a new immutable revision stored in SQLite and listed via GET /projects/{id}/revisions, so you can safely compare 9:16, 1:1, and 16:9 exports.',
      'Renders currently run synchronously in-request at 720p–4K using NVENC or libx264. Moving renders to a persistent background job queue with progress updates is planned.',
    ],
  },
  {
    id: 'reframe-captions',
    section: 'Reframe & Captions',
    title: 'Active-speaker tracking and libass caption presets',
    summary: 'Understanding OpenCV tracking, InsightFace upgrades, and ASS captions.',
    body: [
      'AI Reframe runs vision.py:analyze_video_tracking using OpenCV Haar face detection + mouth-motion activity, then stabilizes movement via smooth_crop_keyframes. Installing InsightFace + ONNX upgrades face detection automatically.',
      'Animated captions use Faster-Whisper word timestamps (or manual transcript JSON) burned through FFmpeg + libass in three live presets: karaoke, clean, and bold.',
      'All 6 ASS presets (karaoke, clean, bold, pop, bounce, box-highlight) plus SRT/VTT export (GET .../captions.srt, .../captions.vtt) and caption editing (PUT .../captions) are live.',
    ],
  },
  {
    id: 'brand-kit',
    section: 'Brand Kit',
    title: 'Managing logos, music beds, local B-roll, and intros',
    summary: 'Using /api/brand-kit and /api/brand-kit/assets/{kind}.',
    body: [
      'GET/PUT /api/brand-kit saves your caption style, font size, colors, and safe-zone placement in local SQLite.',
      'Upload reusable local assets via POST /api/brand-kit/assets/{kind} where kind is logo, music, broll, or intro. compose.py automatically ducks background music under speech and overlays B-roll over [broll_start, broll_end].',
      'Currently each account stores one active Brand Kit; multiple named templates per account/team are planned.',
    ],
  },
  {
    id: 'export-xml',
    section: 'Export to XML',
    title: 'Importing FCPXML 1.9 into Final Cut Pro or DaVinci Resolve',
    summary: 'How fcpxml.py structures single-clip and multi-segment NLE timelines.',
    body: [
      'Use GET /projects/{id}/clips/{index}/export-xml?ratio=9:16 for single clips or POST /projects/{id}/clips/{index}/export-xml with segments, ratio, and fps for multi-segment timelines.',
      'Because the generated FCPXML links directly to your local source file, Final Cut Pro and DaVinci Resolve open the cut at full source quality with zero generational re-encoding.',
      'Premiere XMEML / EDL variants and embedded caption/marker XML tracks are planned.',
    ],
  },
  {
    id: 'api-mcp-readiness',
    section: 'API & MCP Readiness',
    title: 'Live REST endpoints vs. planned API keys and MCP server',
    summary: 'Live REST, Bearer API keys, webhooks and clipper-mcp — plus the few remaining planned items.',
    body: [
      'Live today: FastAPI REST routes on http://127.0.0.1:8000 with Bearer API keys (GET/POST /api/keys), webhooks (GET/POST /api/webhooks + /test), X-RateLimit-* + HTTP 429, and the 8-tool stdio clipper-mcp server.',
      'Live: SQLite FTS5 catalog search (/api/catalog/search), Teams/RBAC & audit logs (/api/teams), AI Producer batch /produce, reference-style, pinned comments/apply, offline AI dubbing, thumbnails, gallery, and webhook/ZIP scheduler.',
      'Remaining planned items: external-IdP SSO/SAML integration and user-supplied third-party OAuth credentials for direct TikTok/YouTube/Instagram auto-posting.',
    ],
    statusNote: '16/16 Core Features Live · 66/66 Pytest Passed',
  },
  {
    id: 'troubleshooting',
    section: 'Troubleshooting',
    title: 'Fixing offline engine, upload limits, and missing packages',
    summary: 'Quick checks for common local setup questions.',
    body: [
      'Studio says engine offline: ensure uvicorn is running via python -m clipper.serve on 127.0.0.1:8000 and check GET /health.',
      'Large file rejected: default upload/download limit is 4 GiB. Set CLIPPER_MAX_UPLOAD_MB to raise it for long 4K VODs.',
      'URL import blocked: ingestion.py only permits public HTTP/HTTPS URLs and blocks loopback or private network addresses by design.',
      'Diarization unavailable: pyannote.audio requires an accepted Hugging Face model license and HF_TOKEN in your environment.',
    ],
    code: 'export CLIPPER_MAX_UPLOAD_MB=8192\ncurl http://127.0.0.1:8000/health',
  },
];

/* 5. PRODUCT CHANGELOG — FILTERABLE LIVE VS. PLANNED TIMELINE */
export type ChangelogEntry = {
  id: string;
  version: string;
  date: string;
  status: 'Live' | 'Planned';
  title: string;
  summary: string;
  highlights: string[];
  media?: Media;
  specBadge?: string;
};

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: 'cl-wave-ab-live',
    version: 'CLIPPER v7 · Backend Wave A + B',
    date: 'Dec 2026',
    status: 'Live',
    title: 'All 16 core features, Business & AI Producer engines live (66/66 pytest passed)',
    summary: 'Completed and verified Wave A (7 features) and Wave B (6 features) in the local FastAPI backend — bringing API keys, webhooks, thumbnails, B-roll library, pop/bounce/box-highlight captions + SRT/VTT, enhance-speech, visual ClipAnything search, SQLite FTS5 catalog search, AI Producer /produce + reference-style + pinned comments, Teams/RBAC/audit logs, offline AI dubbing, 8-tool clipper-mcp, Inspiration Gallery, and webhook/ZIP scheduler live locally.',
    highlights: [
      'API Keys & Webhooks (/api/keys, /api/webhooks, Bearer auth, X-RateLimit-*, HTTP 429) + 8-tool stdio clipper-mcp',
      'AI Producer /produce, /reference-style, .../comments/apply + SQLite FTS5 /api/catalog/search + Teams/RBAC/audit logs',
      'Offline AI Dubbing, pop/bounce/box-highlight captions + SRT/VTT, Enhance Speech LUFS/RMS, Thumbnails, B-Roll library, Gallery & Scheduler ZIP/webhooks',
    ],
    media: VIDEOS.hero,
    specBadge: '50 Static Pages · v7',
  },
  {
    id: 'cl-v7-web',
    version: 'CLIPPER v7 Web',
    date: 'Dec 2026',
    status: 'Live',
    title: 'Upgraded obsidian web platform: 16 Features, 10 Solutions & 5 Resources',
    summary: 'Complete dark obsidian marketing and documentation surface wired directly to local Studio deep links with 21 unique domain creator demos and transparent Live vs. Planned readiness tags.',
    highlights: [
      'All 16 feature pages + /ai-producer with tailored interactive workbenches',
      'All 10 audience Solutions pages + 5 Resources pages with searchable docs and in-page blog reader',
      '21 distinct H.264 human creator videos with wrapping HUD pipeline badges',
    ],
    media: VIDEOS.hero,
    specBadge: 'v7 Web Surface',
  },
  {
    id: 'cl-fcpxml',
    version: 'Engine · Export',
    date: 'Dec 2026',
    status: 'Live',
    title: 'FCPXML 1.9 timeline export & batch ZIP downloads',
    summary: 'Hand off single clips or 20-segment Studio timelines directly to Final Cut Pro and DaVinci Resolve without re-encoding source media.',
    highlights: [
      'GET & POST /projects/{id}/clips/{index}/export-xml via fcpxml.py',
      'Batch project archive download via POST /projects/{id}/export-zip',
      'Immutable SQLite revision history via GET /projects/{id}/revisions',
    ],
    media: VIDEOS.solBroadcast,
    specBadge: 'fcpxml.py · Ready',
  },
  {
    id: 'cl-reframe',
    version: 'Engine · Vision',
    date: 'Dec 2026',
    status: 'Live',
    title: 'OpenCV active-speaker tracking & smoothed 9:16 crop keyframes',
    summary: 'Automatic mouth-motion active-speaker reframing for multi-host podcasts and interviews with optional InsightFace upgrade.',
    highlights: [
      'vision.py Haar + mouth-activity speaker detection',
      'smooth_crop_keyframes eliminates whip-pan jitter',
      '9:16, 1:1, and 16:9 ReframeOptions on /edits and /timeline',
    ],
    media: VIDEOS.featPodcastDuo,
    specBadge: 'vision.py · Ready',
  },
  {
    id: 'cl-brand-audio',
    version: 'Engine · Finishing',
    date: 'Dec 2026',
    status: 'Live',
    title: 'Brand Kit assets, libass captions & FFmpeg -14 LUFS audio polish',
    summary: 'Persist logo watermarks, music ducking, local B-roll, karaoke/clean/bold captions, and afftdn + loudnorm audio cleanup locally.',
    highlights: [
      'GET/PUT /api/brand-kit and /api/brand-kit/assets/{kind} (logo, music, broll, intro)',
      'FFmpeg afftdn denoise, -14 LUFS loudnorm, and silence trim with caption timestamp remap',
      'Local SQLite publishing planner (publishing.py) with ready_manual status',
    ],
    media: VIDEOS.solEcommerce,
    specBadge: 'brandkit.py · audio_ops.py',
  },
  {
    id: 'cl-roadmap-queue-api',
    version: 'Roadmap · Platform',
    date: 'Upcoming',
    status: 'Planned',
    title: 'External IdP SSO/SAML & direct platform OAuth auto-posting',
    summary: 'With Bearer API keys, webhooks, Teams/RBAC/audit logs, 8-tool clipper-mcp, and local webhook/ZIP scheduling now live, the remaining enterprise roadmap focuses on external-IdP SSO/SAML and user-supplied platform OAuth.',
    highlights: [
      'External-IdP SAML / OIDC single sign-on for enterprise deployments',
      'Direct TikTok, YouTube & Instagram API auto-posting using user-supplied OAuth credentials',
      'Premiere XMEML / EDL export variants alongside live FCPXML 1.9',
    ],
    media: VIDEOS.solAgency,
    specBadge: 'Planned',
  },
];
