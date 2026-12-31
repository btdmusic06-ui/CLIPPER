import { useMemo, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  Box,
  PersonStanding,
  CalendarDays,
  Captions,
  Clapperboard,
  Eraser,
  Film,
  ImageIcon,
  Languages,
  LayoutGrid,
  Mic,
  MonitorPlay,
  Palette,
  Ratio,
  Scissors,
  Search,
  Sparkles,
  TrendingUp,
  BarChart2,
  FlaskConical,
  KeyRound,
  Library,
  Link2,
  Users,
  Turtle,
  Vibrate,
  Wand2,
} from 'lucide-react';
import type { ProducerTabId, StudioView } from '../components/StudioSidebar';
import type { Capabilities, VideoToolId } from '../lib/types';
import { setPendingVideoTool } from '../lib/videoTools';

export type ToolCategory = 'video' | 'audio' | 'image' | 'ai' | 'publish';

export interface StudioToolEntry {
  id: string;
  title: string;
  desc: string;
  icon: typeof Sparkles;
  view: StudioView;
  tab?: ProducerTabId;
  categories: ToolCategory[];
  badge?: 'New' | 'Beta';
  /** Which fix the Video tools page opens on. */
  videoTool?: VideoToolId;
}

export const STUDIO_TOOLS: StudioToolEntry[] = [
  { id: 'creative', title: 'Creative Studio', desc: 'Design posts, stories and carousels with real photos, editable templates and image exports.', icon: Palette, view: 'creative', categories: ['image', 'video'], badge: 'New' },
  { id: 'edit', title: 'Timeline editor', desc: 'Import a video straight to the timeline, or carry on with a project you already started.', icon: Scissors, view: 'edit', categories: ['video'] },
  { id: 'effects', title: 'Effects in editor', desc: 'Open a finished project with effects, transitions, filters and titles ready to apply.', icon: Wand2, view: 'effects', categories: ['video'] },
  { id: 'shorts', title: 'Long video to shorts', desc: 'Drop a link or upload a video and get captioned short clips ranked by moment.', icon: Scissors, view: 'home', categories: ['video', 'ai'] },
  { id: 'faceless', title: 'Faceless video', desc: 'Turn a script into a narrated video with stock footage, voiceover and captions.', icon: Clapperboard, view: 'faceless', categories: ['video', 'ai'] },
  { id: 'videogen', title: 'AI video', desc: 'Generate short video beats from a prompt or a still image on your GPU.', icon: Sparkles, view: 'videogen', categories: ['video', 'ai'] },
  { id: 'film3d', title: '3D films', desc: 'Turn a script into a 3D film: Stickman characters with lip sync, or Freestyle with objects and places.', icon: PersonStanding, view: 'film3d', categories: ['video', 'ai'], badge: 'New' },
  { id: 'scene3d', title: '3D scenes', desc: 'Render a detailed 3D jet flying through a canyon, with your colors and camera, as a video.', icon: Box, view: 'scene3d', categories: ['video'], badge: 'New' },
  { id: 'motion', title: 'Motion graphics', desc: 'Add branded intros, lower-thirds, kinetic captions and waveforms to a clip.', icon: Wand2, view: 'openmotion', categories: ['video'] },
  { id: 'captions', title: 'Auto captions', desc: 'Animated caption styles, SRT and VTT files, and speech clean-up for any clip.', icon: Captions, view: 'producer', tab: 'captions', categories: ['video', 'audio'] },
  { id: 'voice', title: 'Voice Studio', desc: 'Type a script and pick from hundreds of natural voices in dozens of languages.', icon: Mic, view: 'voice', categories: ['audio', 'ai'], badge: 'New' },
  { id: 'dubbing', title: 'Video dubbing', desc: 'Translate a clip and add a dubbed voice track, with the original audio ducked.', icon: Languages, view: 'producer', tab: 'dubbing', categories: ['audio', 'video', 'ai'] },
  { id: 'cutout', title: 'Remove background', desc: 'Cut the subject out of a photo and download a transparent PNG.', icon: Eraser, view: 'cutout', categories: ['image', 'ai'], badge: 'New' },
  { id: 'trends', title: 'Trend research', desc: "See what's working on YouTube for a topic and get video ideas, hashtags and a 7-day plan.", icon: TrendingUp, view: 'trends', categories: ['ai'], badge: 'New' },
  { id: 'stabilize', title: 'Stabilize video', desc: 'Steady shaky handheld or action-camera footage in one step.', icon: Vibrate, view: 'videotools', videoTool: 'stabilize', categories: ['video'], badge: 'New' },
  { id: 'slowmo', title: 'Slow motion', desc: 'Slow a moment down 2x or 4x, with smooth in-between frames.', icon: Turtle, view: 'videotools', videoTool: 'slow_motion', categories: ['video', 'ai'], badge: 'New' },
  { id: 'resize', title: 'Resize video', desc: 'Change a video to 9:16, 1:1, 4:5 or 16:9 with a blurred, cropped or black fill.', icon: Ratio, view: 'videotools', videoTool: 'resize', categories: ['video'], badge: 'New' },
  { id: 'video-cutout', title: 'Remove video background', desc: 'Cut the person out of a short video, on a transparent, green, white or blurred background.', icon: MonitorPlay, view: 'videotools', videoTool: 'remove_background', categories: ['video', 'ai'], badge: 'New' },
  { id: 'thumbnails', title: 'Thumbnails', desc: 'Make 16:9, 9:16 and 1:1 covers from your best frames.', icon: ImageIcon, view: 'producer', tab: 'thumbnails', categories: ['image'] },
  { id: 'search', title: 'Moment search', desc: 'Find any spoken line or visual moment across all your projects.', icon: Search, view: 'producer', tab: 'search', categories: ['video', 'ai'] },
  { id: 'producer', title: 'AI Producer', desc: 'Direct multi-clip cuts and reference styles in one workspace.', icon: Film, view: 'producer', tab: 'produce', categories: ['video', 'ai'] },
  { id: 'brand', title: 'Brand kit', desc: 'Fonts, colours, logos and caption templates applied to every export.', icon: Palette, view: 'brand', categories: ['image', 'publish'] },
  { id: 'gallery', title: 'Clip templates', desc: '16 caption and layout looks. Use one on a clip in a click, or for every new clip.', icon: LayoutGrid, view: 'gallery', categories: ['video', 'image'], badge: 'New' },
  { id: 'calendar', title: 'Schedule posts', desc: 'Plan and queue clips for TikTok, YouTube, Instagram and more.', icon: CalendarDays, view: 'calendar', categories: ['publish'] },
  { id: 'audio', title: 'Speech clean-up', desc: 'Reduce background noise and level the voice in a clip.', icon: AudioLines, view: 'producer', tab: 'captions', categories: ['audio'] },
  { id: 'assets', title: 'Asset library', desc: 'Your logos, intros, B-roll and music, ready for any project.', icon: Library, view: 'assets', categories: ['video', 'image', 'audio'] },
  { id: 'analytics', title: 'Analytics', desc: 'See project and clip output at a glance.', icon: BarChart2, view: 'analytics', categories: ['publish'] },
  { id: 'socials', title: 'Social accounts', desc: 'Connect the channels you publish to.', icon: Link2, view: 'socials', categories: ['publish'] },
  { id: 'teams', title: 'Team workspaces', desc: 'Invite members and manage their roles.', icon: Users, view: 'teams', categories: ['publish'] },
  { id: 'labs', title: 'CLIPEX Labs', desc: 'Experimental AI tools in one place.', icon: FlaskConical, view: 'labs', categories: ['ai'] },
  { id: 'api', title: 'MCP & API', desc: 'Connect an AI assistant, API keys and webhooks.', icon: KeyRound, view: 'api', categories: ['publish'] },
];

const TABS: Array<{ id: 'all' | ToolCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'video', label: 'For videos' },
  { id: 'audio', label: 'For audio' },
  { id: 'image', label: 'For images' },
  { id: 'ai', label: 'Create with AI' },
  { id: 'publish', label: 'Publish' },
];

export function AllToolsView({
  caps,
  onNavigate,
}: {
  caps: Capabilities | null;
  onNavigate: (view: StudioView, producerTab?: ProducerTabId) => void;
}) {
  const [tab, setTab] = useState<'all' | ToolCategory>('all');
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDIO_TOOLS.filter((tool) => {
      if (tab !== 'all' && !tool.categories.includes(tab)) return false;
      if (!q) return true;
      return `${tool.title} ${tool.desc}`.toLowerCase().includes(q);
    });
  }, [tab, query]);

  const unavailable = (tool: StudioToolEntry): boolean => {
    if (!caps) return false;
    if (tool.id === 'voice') return caps.features?.voice_studio !== true;
    if (tool.id === 'cutout') return caps.features?.background_removal !== true;
    if (tool.view === 'videotools') return caps.features?.video_tools !== true;
    if (tool.view === 'trends') return caps.features?.trend_research !== true;
    return false;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">All Tools</h2>
          <p className="mt-1 text-sm text-zinc-400">Everything CLIPEX can make, in one place.</p>
        </div>
        <label className="flex w-full max-w-xs items-center gap-2 rounded-xl border border-white/[0.09] bg-layer-2 px-3 py-2 text-sm text-zinc-300 focus-within:border-white/25">
          <Search className="h-4 w-4 shrink-0 text-zinc-500" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search tools"
            aria-label="Search tools"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white placeholder:text-zinc-500 outline-none"
          />
        </label>
      </div>

      <div role="tablist" aria-label="Tool categories" className="flex flex-wrap gap-2">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-white/25 bg-white text-canvas'
                  : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-white/[0.08] bg-layer-1 p-8 text-center text-sm text-zinc-400">
          No tools match “{query.trim()}”.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((tool) => {
            const Icon = tool.icon;
            const off = unavailable(tool);
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  if (tool.videoTool) setPendingVideoTool(tool.videoTool);
                  onNavigate(tool.view, tool.tab);
                }}
                className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-layer-1 p-5 text-left transition-colors hover:border-white/20 hover:bg-layer-2"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/[0.08] bg-layer-3 text-white">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    {off ? (
                      <span className="text-[11px] font-medium text-zinc-500">Desktop app</span>
                    ) : tool.badge ? (
                      <span className="text-[11px] font-semibold text-orange-400">{tool.badge}</span>
                    ) : null}
                  </div>
                  <h3 className="mt-4 text-[15px] font-semibold text-white">{tool.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{tool.desc}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 group-hover:text-white">
                  Open <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
