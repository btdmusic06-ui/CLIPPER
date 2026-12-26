import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import type { CaptionStyleId } from './format';

export const ROTATING_LINK_PLACEHOLDERS = [
  'Paste a direct MP4 file URL',
  'Paste a direct MOV file URL',
  'Paste a direct WebM file URL',
  'Or upload a video file',
  'Or say what to make, like “remove background”',
  'Or try “voiceover: welcome to my channel”',
] as const;

export interface StudioRecipe {
  id: string;
  label: string;
  poster: string;
  isNew?: boolean;
  target?: 'auto' | 'short' | 'medium' | 'long';
  query?: string;
  autoEdit?: boolean;
  navigateView?: StudioView;
  producerTab?: ProducerTabId;
}

export const STUDIO_RECIPES: StudioRecipe[] = [
  {
    id: 'clip-long',
    label: 'Clip long video',
    poster: '/media/feat-podcast-duo-poster.jpg',
    target: 'auto',
  },
  {
    id: 'clip-gaming',
    label: 'Clip gaming streams',
    poster: '/media/sol-livestream-poster.jpg',
    isNew: true,
    target: 'short',
    query: 'highlight clutch reaction',
  },
  {
    id: 'auto-edit-talking',
    label: 'Auto-edit talking videos',
    poster: '/media/creator-female-poster.jpg',
    isNew: true,
    target: 'auto',
    autoEdit: true,
  },
  {
    id: 'add-captions',
    label: 'Add captions',
    poster: '/media/creator-vertical-poster.jpg',
    navigateView: 'producer',
    producerTab: 'captions',
  },
  {
    id: 'openmotion',
    label: 'OpenMotion Auto-Edit',
    poster: '/media/creator-vertical-poster.jpg',
    isNew: true,
    navigateView: 'openmotion',
  },
  {
    id: 'ai-video-gen',
    label: 'AI Video Gen',
    poster: '/media/clipper-hero-poster.jpg',
    isNew: true,
    navigateView: 'videogen',
  },
  {
    id: 'ai-producer',
    label: 'AI Producer',
    poster: '/media/clipper-v1-poster.jpg',
    navigateView: 'producer',
    producerTab: 'produce',
  },
  {
    id: 'ai-dubbing',
    label: 'AI Video Dubbing',
    poster: '/media/feat-dubbing-poster.jpg',
    navigateView: 'producer',
    producerTab: 'dubbing',
  },
  {
    id: 'clip-anything',
    label: 'ClipAnything Search',
    poster: '/media/feat-broll-poster.jpg',
    navigateView: 'producer',
    producerTab: 'search',
  },
];

export interface DemoProjectItem {
  id: string;
  title: string;
  clips: number;
  score: number;
  poster: string;
  video: string;
  captionPreset: CaptionStyleId;
  summary: string;
  gradient: string;
}

export const DEMO_PROJECTS: DemoProjectItem[] = [
  {
    id: 'demo-podcast-systems',
    title: 'Creator Podcast: Scaling Content Systems',
    clips: 18,
    score: 96,
    poster: '/media/clipper-podcast-poster.jpg',
    video: '/media/clipper-podcast.mp4',
    captionPreset: 'karaoke',
    summary: 'Active-speaker reframing, silence trimming, and karaoke captions generated automatically from a long-form interview.',
    gradient: 'from-cyan-500/35 via-teal-700/20 to-black/90',
  },
  {
    id: 'demo-live-debate',
    title: 'Live Debate: Short-Form Hooks That Retain',
    clips: 12,
    score: 93,
    poster: '/media/creator-debate-poster.jpg',
    video: '/media/creator-debate.mp4',
    captionPreset: 'pop',
    summary: 'High-retention debate segments ranked by hook strength with punchy animated captions ready for vertical feeds.',
    gradient: 'from-sky-500/35 via-blue-900/25 to-black/90',
  },
  {
    id: 'demo-founder-keynote',
    title: 'Founder Keynote: Building a Media Engine',
    clips: 25,
    score: 98,
    poster: '/media/creator-business-poster.jpg',
    video: '/media/creator-business.mp4',
    captionPreset: 'box-highlight',
    summary: 'Multi-beat keynote highlights with studio speech cleanup and box-highlight typography styled from your Brand Kit.',
    gradient: 'from-orange-500/30 via-zinc-900/30 to-black/95',
  },
];

export interface MasterGuideItem {
  id: string;
  title: string;
  poster: string;
  video: string;
  summary: string;
  ctaLabel: string;
  targetView: StudioView;
  producerTab?: ProducerTabId;
}

export const MASTER_GUIDES: MasterGuideItem[] = [
  {
    id: 'guide-v7-producer',
    title: 'CLIPEX v7 Does More Than Just Clipping',
    poster: '/media/clipper-v1-poster.jpg',
    video: '/media/clipper-v1.mp4',
    summary: 'Combine AI Producer, smart B-roll, speech enhancement, and FCPXML 1.9 export in one local workflow.',
    ctaLabel: 'Open AI Producer',
    targetView: 'producer',
    producerTab: 'produce',
  },
  {
    id: 'guide-viral-shorts',
    title: 'Turn Any Video Into Viral Shorts in Minutes',
    poster: '/media/clipper-v2-poster.jpg',
    video: '/media/clipper-v2.mp4',
    summary: 'Drop a link or local MP4, pick a recipe, and get ranked clips with animated captions powered by your GPU.',
    ctaLabel: 'Start clipping',
    targetView: 'home',
  },
  {
    id: 'guide-top-features',
    title: "5 Top Features You Didn't Know About",
    poster: '/media/clipper-v3-poster.jpg',
    video: '/media/clipper-v3.mp4',
    summary: 'Explore ClipAnything visual search, offline AI dubbing, Inspiration presets, and batch ZIP exports inside CLIPEX Labs.',
    ctaLabel: 'Explore CLIPEX Labs',
    targetView: 'labs',
  },
  {
    id: 'guide-rtx-videogen',
    title: 'Generate AI Video Beats on Your RTX GPU',
    poster: '/media/clipper-hero-poster.jpg',
    video: '/media/clipper-hero.mp4',
    summary: 'Create stylized 2–5 second transitions and text-to-video beats with LTX-Video 2B directly from Studio.',
    ctaLabel: 'Open AI Video Gen',
    targetView: 'videogen',
  },
  {
    id: 'guide-shortcuts',
    title: 'Edit Faster with Keyboard Shortcuts',
    poster: '/media/sol-agency-poster.jpg',
    video: '/media/sol-agency.mp4',
    summary: 'Press Cmd/Ctrl+K anywhere in Studio to jump between projects, search transcripts, and launch AI tools.',
    ctaLabel: 'Browse My Projects',
    targetView: 'projects',
  },
];

export interface WhatsNewItem {
  id: string;
  title: string;
  tag: 'New feature' | 'Beta' | 'GPU';
  poster: string;
  description: string;
  targetView: StudioView;
  producerTab?: ProducerTabId;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    id: 'new-video-gen',
    title: 'AI Video Generation',
    tag: 'New feature',
    poster: '/media/clipper-hero-poster.jpg',
    description: 'Run LTX-Video 2B text, image, and transition jobs on your local RTX GPU or via approved hosted access.',
    targetView: 'videogen',
  },
  {
    id: 'new-ai-producer',
    title: 'AI Producer Workbench',
    tag: 'New feature',
    poster: '/media/feat-broll-poster.jpg',
    description: 'Direct multi-clip cuts, apply reference styles, and pin edit revisions inside one workspace.',
    targetView: 'producer',
    producerTab: 'produce',
  },
  {
    id: 'new-dubbing',
    title: 'Offline AI Dubbing',
    tag: 'Beta',
    poster: '/media/feat-dubbing-poster.jpg',
    description: 'Generate multilingual dubbed voice tracks locally with automatic original audio ducking.',
    targetView: 'producer',
    producerTab: 'dubbing',
  },
  {
    id: 'new-mcp',
    title: 'MCP Server & Webhooks',
    tag: 'Beta',
    poster: '/media/sol-broadcast-poster.jpg',
    description: 'Automate clip workflows with scoped API keys, HMAC webhooks, and the built-in 28-tool MCP server.',
    targetView: 'api',
  },
  {
    id: 'new-reframe',
    title: 'Active-Speaker Reframing',
    tag: 'GPU',
    poster: '/media/feat-podcast-duo-poster.jpg',
    description: 'Track speaking faces automatically with InsightFace and NVENC-accelerated vertical exports.',
    targetView: 'engines',
  },
];
