import { VIDEOS, type Media } from './catalog';

export const PROOF_CHIPS = [
  'Local-First Pipeline',
  'Zero Cloud Uploads',
  'Premiere & Resolve FCPXML',
  'OpenAPI REST Backend',
];

export type MarqueeClip = {
  id: string;
  media: Media;
  title: string;
  badge: string;
  href: string;
  portrait?: boolean;
};

// 6 distinct portrait clips with object-top framing so faces are never cropped
export const MARQUEE_CLIPS: MarqueeClip[] = [
  { id: 'm1', media: VIDEOS.featCooking, title: 'Creator daily vertical', badge: '9:16 · libass', href: '/features/captions', portrait: true },
  { id: 'm2', media: VIDEOS.solEcommerce, title: 'Product demo cutaway', badge: 'Brand Kit · B-Roll', href: '/features/ai-b-roll', portrait: true },
  { id: 'm3', media: VIDEOS.solAdvertiser, title: 'Paid creative hook', badge: '20-Segment Cut', href: '/features/editor', portrait: true },
  { id: 'm4', media: VIDEOS.featDubbing, title: 'Multilingual workflow', badge: 'Ready · Dubbing', href: '/features/ai-dubbing', portrait: true },
  { id: 'm5', media: VIDEOS.v1, title: 'Studio highlight reel', badge: 'NVENC · 1080×1920', href: '/business/teams', portrait: true },
  { id: 'm6', media: VIDEOS.v2, title: 'Short-form promo cut', badge: 'FCPXML 1.9', href: '/features/export-xml', portrait: true },
];

export const API_WORKFLOW_STAGES = [
  { step: '01', title: 'Local Media / MAM', detail: 'MP4, MOV, MKV, WebM on local disk or NAS' },
  { step: '02', title: 'FastAPI Ingestion', detail: 'POST /projects (4 GiB default) or SSRF-guarded URL' },
  { step: '03', title: 'CLIPEX Local Engine', detail: 'Faster-Whisper, OpenCV Reframe, libass, FFmpeg' },
  { step: '04', title: 'Premiere / Resolve FCPXML', detail: 'GET/POST .../export-xml linked to source masters' },
  { step: '05', title: 'Publish Ready', detail: 'MP4, batch ZIP & local SQLite publishing plan' },
];

export type BizFeatureRow = {
  id: string;
  eyebrow: string;
  status: 'Ready' | 'Partial';
  title: string;
  body: string;
  bullets: string[];
  ctaLabel: string;
  ctaHref: string;
  media: Media;
  specBadge: string;
};

// 3 distinct landscape clips not used in hero (solBroadcast) or final CTA (solRealEstate)
export const BIZ_FEATURE_ROWS: BizFeatureRow[] = [
  {
    id: 'row-reframe',
    eyebrow: 'Active-Speaker Reframe',
    status: 'Ready',
    title: 'Keep the active speaker centered across 9:16, 1:1, and 16:9',
    body: 'vision.py detects faces with OpenCV Haar (or optional InsightFace + ONNX), tracks mouth-region activity, and smooths crop keyframes so multi-host interviews never whip-pan.',
    bullets: [
      'Automatic mouth-motion speaker lock on 16:9 two-shots',
      'Smoothed FFmpeg crop filter expressions via build_reframe_filter',
      'Export 9:16, 1:1, and 16:9 immutable revisions from one master',
    ],
    ctaLabel: 'Explore AI Reframe',
    ctaHref: '/features/ai-reframe',
    media: VIDEOS.featPodcastDuo,
    specBadge: 'vision.py · Ready',
  },
  {
    id: 'row-batch',
    eyebrow: 'High-Volume Local Batch & Brand Kit',
    status: 'Ready',
    title: 'Standardize client deliverables with Brand Kit & batch ZIP export',
    body: 'Store logo watermarks, music beds with automatic speech ducking, local B-roll cutaways, and libass caption typography once in SQLite, then export batch ZIPs or FCPXML 1.9 timelines.',
    bullets: [
      'GET/PUT /api/brand-kit + /api/brand-kit/assets/{logo|music|broll|intro}',
      'Immutable SQLite revisions let teams compare cuts without overwriting',
      'Zero cloud upload latency on 4K client masters',
    ],
    ctaLabel: 'Explore Teams & Agencies',
    ctaHref: '/business/teams',
    media: VIDEOS.solAgency,
    specBadge: 'brandkit.py · Batch ZIP',
  },
  {
    id: 'row-api',
    eyebrow: 'Developer REST API & clipper-mcp',
    status: 'Ready',
    title: 'Drive local clipping programmatically via FastAPI OpenAPI',
    body: 'Drive local clipping programmatically via FastAPI OpenAPI with Bearer API keys (/api/keys), HMAC webhooks (/api/webhooks), X-RateLimit-* headers, and the 12-tool clipper-mcp server.',
    bullets: [
      'Bearer API keys (GET/POST /api/keys) + X-RateLimit-* & HTTP 429',
      'Webhooks (GET/POST /api/webhooks + /test) & 12-tool clipper-mcp',
      'Full OpenAPI docs at /docs with SSRF guard & local SQLite',
    ],
    ctaLabel: 'Read Developer API docs',
    ctaHref: '/business/api',
    media: VIDEOS.solMarketer,
    specBadge: 'FastAPI · OpenAPI /docs',
  },
];

export const WHY_BIZ_CARDS = [
  {
    title: '100% Local Data Control',
    status: 'Live' as const,
    body: 'Raw footage stays on your workstation or NAS. Zero cloud uploads and zero third-party model training.',
    href: '/business/security',
    linkLabel: 'Security & local control',
  },
  {
    title: 'Scriptable OpenAPI Backend',
    status: 'Live' as const,
    body: 'Trigger ingest, clip scoring, rendering, and FCPXML export via Bearer API keys, webhooks, and clipper-mcp.',
    href: '/business/api',
    linkLabel: 'Developer API',
  },
  {
    title: 'Agency & Studio Workflows',
    status: 'Live' as const,
    body: 'Teams (/api/teams), owner/admin/editor/viewer RBAC, audit logs, Brand Kit, and FCPXML 1.9 handoff.',
    href: '/business/teams',
    linkLabel: 'Teams & agencies',
  },
  {
    title: 'Catalog & Archive Search',
    status: 'Live' as const,
    body: 'Live SQLite FTS5 cross-project transcript & face search via GET /api/catalog/search.',
    href: '/business/catalog-search',
    linkLabel: 'Explore Catalog Search',
  },
];

export const CATALOG_SEARCH_ROWS = [
  {
    id: 'cs-1',
    title: 'Query local transcripts across every archived project',
    body: 'GET /api/catalog/search indexes transcripts across every local project in SQLite FTS5 with project_id and has_face filters.',
    query: '"product launch pricing" · 2025–2026 local archive',
    result: '00:14:22 – 00:15:08 · Founder keynote master',
    media: VIDEOS.solLivestream,
    specBadge: 'Live · SQLite FTS5',
  },
  {
    id: 'cs-2',
    title: 'Jump straight to speaker timecodes & verify context',
    body: 'Preview matched Faster-Whisper transcript spans alongside source video frames before committing to a render or NLE export.',
    query: '"active speaker" · speaker: Host B · min 25s',
    result: '00:31:05 – 00:31:48 · Episode 14 studio cut',
    media: VIDEOS.solChurch,
    specBadge: 'Live · has_face Filter',
  },
  {
    id: 'cs-3',
    title: 'Send matched archive spans straight to FCPXML 1.9',
    body: 'Assemble a multi-clip highlight reel from local archive hits and export an FCPXML timeline pointing directly at your original masters.',
    query: 'Export 4 matched spans → FCPXML 1.9 (9:16)',
    result: 'Linked directly to local source masters (0 re-encodes)',
    media: VIDEOS.featBroll,
    specBadge: 'Live · Archive → XML',
  },
];

export const AT_A_GLANCE_METRICS = [
  { value: '0', label: 'Cloud Uploads Required', note: 'Runs 100% on your local machine' },
  { value: '3', label: 'Export Aspect Ratios', note: '9:16 vertical, 1:1 square, 16:9 widescreen' },
  { value: '16', label: 'Live Local Engine Modules', note: 'API Keys, Teams/RBAC, FTS5 Search, Dubbing, MCP & more' },
  { value: '100%', label: 'Local Media Ownership', note: 'Raw masters & SQLite stay on your disk' },
];

export const API_ENDPOINTS = [
  { method: 'POST', path: '/projects', status: 'Ready', desc: 'Upload local video (up to 4 GiB default) or import an authorized direct video-file URL with optional topic query and auto_edit.' },
  { method: 'GET', path: '/projects/{id}/clips', status: 'Ready', desc: 'Fetch ranked clip candidates, word-level Faster-Whisper timestamps, and lexical/Ollama scores.' },
  { method: 'POST', path: '/projects/{id}/clips/{index}/edits', status: 'Ready', desc: 'Render a single clip with ReframeOptions, Brand Kit captions, AudioOptions (-14 LUFS), and resolution up to 4K.' },
  { method: 'GET', path: '/projects/{id}/clips/{index}/export-xml', status: 'Ready', desc: 'Download FCPXML 1.9 timeline linked to your local source file for Final Cut Pro or DaVinci Resolve.' },
  { method: 'GET / PUT', path: '/api/brand-kit', status: 'Ready', desc: 'Read or update persisted caption style (karaoke/clean/bold), font size, colors, and safe-zone position.' },
  { method: 'GET / POST', path: '/api/keys', status: 'Ready', desc: 'Create and list Bearer API keys (DELETE /api/keys/{key_id}) with X-RateLimit-* headers and HTTP 429 protection.' },
  { method: 'GET / POST', path: '/api/webhooks', status: 'Ready', desc: 'Manage event webhooks (DELETE /api/webhooks/{id}, POST .../test) for automated local pipelines.' },
];

export const ARCHIVE_PREVIEW_CLIPS = [
  { id: 'ar1', title: 'Broadcast studio panel — Q4 outlook', topic: 'broadcast', speaker: 'Host A', timecode: '00:12:14 – 00:12:58', media: VIDEOS.solBroadcast, specBadge: '16:9 · Master' },
  { id: 'ar2', title: 'Two-host podcast — audio workflow deep dive', topic: 'podcast', speaker: 'Host B', timecode: '00:24:09 – 00:24:51', media: VIDEOS.featPodcastDuo, specBadge: 'OpenCV · Two-Shot' },
  { id: 'ar3', title: 'Agency post-production review session', topic: 'agency', speaker: 'Producer', timecode: '00:08:40 – 00:09:19', media: VIDEOS.solAgency, specBadge: 'FCPXML · Client Cut' },
  { id: 'ar4', title: 'Property walkthrough — sunlit living room', topic: 'real estate', speaker: 'Agent', timecode: '00:03:11 – 00:03:49', media: VIDEOS.solRealEstate, specBadge: 'Walkthrough · -14 LUFS' },
];
