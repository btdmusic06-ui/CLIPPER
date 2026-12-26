'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Check, CheckCircle2, Copy, Download } from 'lucide-react';

// Must match CLIPPER_PUBLIC_URL on the engine: AI apps check that the two agree.
export const MCP_URL = 'https://clipper.chaseros.eu/mcp';
export const ADD_TO_CLAUDE =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=CLIPEX&connectorUrl=' +
  encodeURIComponent(MCP_URL);
const CHATGPT_PLUGINS = 'https://chatgpt.com/plugins';

export type App = {
  id: string;
  name: string;
  steps: string[];
  copy: { label: string; text: string }[];
};

// Also shown on /features/mcp, so the two pages give the same setup steps.
export const APPS: App[] = [
  {
    id: 'claude',
    name: 'Claude',
    steps: [
      'Press “Add to Claude”, or open Customize → Connectors → Add → Add custom connector.',
      'Use the name CLIPEX and the address below, then Continue and Add.',
      'Press Connect, sign in to CLIPEX and choose Allow.',
    ],
    copy: [{ label: 'Connector address', text: MCP_URL }],
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    steps: [
      'Open Plugins, press the plus button and choose Add custom MCP server.',
      'Name it CLIPEX, paste the address below and pick OAuth sign-in.',
      'Accept the notice, create the plugin, sign in to CLIPEX and choose Allow. Work and school accounts may need an admin to add it.',
    ],
    copy: [{ label: 'Server URL', text: MCP_URL }],
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    steps: ['Run the command below.', 'Inside Claude Code, type /mcp, pick clipper and sign in.'],
    copy: [{ label: 'Terminal', text: `claude mcp add --transport http clipper ${MCP_URL}` }],
  },
  {
    id: 'codex',
    name: 'Codex',
    steps: ['Add the server with the first command.', 'Sign in with the second.'],
    copy: [
      { label: 'Add', text: `codex mcp add clipper --url ${MCP_URL}` },
      { label: 'Sign in', text: 'codex mcp login clipper' },
    ],
  },
  {
    id: 'cursor',
    name: 'Cursor',
    steps: ['Add this to ~/.cursor/mcp.json.', 'Open Cursor’s MCP settings and follow the sign-in prompt.'],
    copy: [{ label: 'mcp.json', text: `{ "mcpServers": { "clipper": { "url": "${MCP_URL}" } } }` }],
  },
];

const PROMPTS = [
  {
    id: 'link',
    label: 'Clip a video link',
    text: 'Use CLIPEX to import this video: [paste link]. Find the best moments about [topic], tell me what happens in each clip and give me the download links.',
  },
  {
    id: 'clean',
    label: 'Clean cut + captions',
    text: 'Use CLIPEX on my latest project. Tighten clip 1 with jump cuts, remove the pauses and filler words, add karaoke captions and give me the download link.',
  },
  {
    id: 'motion',
    label: 'Motion graphics + B-roll',
    text: 'Use CLIPEX to edit clip 1 of my latest project: add zooms, a title, a progress bar and B-roll from my brand kit. Tell me which effects were actually applied.',
  },
  {
    id: 'hooks',
    label: 'Hooks + thumbnails',
    text: 'Use CLIPEX to read the clips in my latest project, suggest three honest hooks for each, then make a thumbnail for the ones I pick.',
  },
];

// Files come from clipper/skills via scripts/build_skills.py.
const SKILLS = [
  { slug: 'clip-long-video', name: 'Clip a long video', body: 'Link or upload in, captioned clips and download links out.' },
  { slug: 'clean-cut-captions', name: 'Clean cut + captions', body: 'Cuts pauses and filler words, adds word-synced captions.' },
  { slug: 'motion-graphics-broll', name: 'Motion graphics + B-roll', body: 'Zooms, title, progress bar and your own B-roll.' },
  { slug: 'hooks-and-thumbnails', name: 'Hooks + thumbnails', body: 'Opening lines that match the clip, with thumbnails.' },
];

const STEPS = [
  ['Connect', 'Add CLIPEX to your AI app once and sign in with your CLIPEX account.'],
  ['Give it a video', 'Provide an authorized direct video-file URL, or upload a video file in Studio and name the project.'],
  ['Ask for changes', 'Review the clips, ask for another cut in plain words, then download the finished MP4.'],
];

const EDITS = [
  'Picking the strongest moments',
  'Jump cuts, pauses and filler words',
  'Word-synced captions in several styles',
  'Zooms, titles, progress bar and fades',
  'B-roll and music from your brand kit',
  '9:16, 1:1, 16:9 and 4:5 framing',
  'Thumbnails and dubbed versions',
  'Timeline export for your editing software',
];

const QUESTIONS = [
  [
    'Can I drop a video file into the chat?',
    'No. Give the chat a link, or upload the file in CLIPEX Studio first and ask for that project by name.',
  ],
  [
    'What does Claude or ChatGPT get to see?',
    'Your project names, clip text and timings, and download links. The video files are not sent through the chat, and the links only open when you are signed in to CLIPEX.',
  ],
  [
    'Does anything need to be running?',
    'Yes. The CLIPEX engine does the transcribing and rendering, so the chat tools only work while it is online.',
  ],
  [
    'How do I disconnect an app?',
    'Open MCP & API in Studio and revoke the connection with that app’s name. It stops working straight away.',
  ],
];

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('failed');
    }
    window.setTimeout(() => setState('idle'), 2000);
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 transition-colors"
    >
      {state === 'done' ? <Check className="w-3.5 h-3.5 text-cyan-300" /> : <Copy className="w-3.5 h-3.5" />}
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Select and copy' : label}</span>
    </button>
  );
}

const PANEL = 'rounded-2xl border border-white/[0.12] bg-[#09090b]';

export function ConnectAiApps() {
  const [appId, setAppId] = useState(APPS[0].id);
  const [promptId, setPromptId] = useState(PROMPTS[0].id);
  const app = APPS.find((a) => a.id === appId) ?? APPS[0];
  const prompt = PROMPTS.find((p) => p.id === promptId) ?? PROMPTS[0];

  function openChatGPT() {
    setAppId('chatgpt');
    navigator.clipboard?.writeText(MCP_URL).catch(() => {});
  }

  return (
    <section id="ai-apps" className="scroll-mt-24 max-w-7xl mx-auto px-6 space-y-10">
      <div className="max-w-3xl mx-auto text-center space-y-4">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">For Claude and ChatGPT</p>
        <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">Edit your videos by chatting</h2>
        <p className="text-base text-zinc-400 leading-relaxed">
          Connect CLIPEX to the AI app you already use. Ask for clips in plain words and CLIPEX does the cutting,
          captioning and rendering.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <a
            href={ADD_TO_CLAUDE}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setAppId('claude')}
            className="inline-flex items-center gap-2 rounded-full bg-white text-black px-6 py-3 text-sm font-semibold hover:bg-zinc-200 transition-colors"
          >
            Add to Claude <ArrowUpRight className="w-4 h-4" />
          </a>
          <a
            href={CHATGPT_PLUGINS}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openChatGPT}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-medium text-white hover:bg-white/10 transition-colors"
          >
            Connect ChatGPT <ArrowUpRight className="w-4 h-4" />
          </a>
          <Link href="/studio" className="inline-flex items-center gap-1.5 px-2 py-2 text-sm text-cyan-300 hover:underline">
            Edit in browser <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-zinc-400">
          {['Sign in once, remove any time', 'Rendering runs on the CLIPEX engine', 'Included from the Pro plan'].map((t) => (
            <li key={t} className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-cyan-300" /> {t}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`${PANEL} min-w-0 p-5 sm:p-6 space-y-5`}>
          <div role="tablist" aria-label="Choose your AI app" className="flex flex-wrap gap-2">
            {APPS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={a.id === app.id}
                onClick={() => setAppId(a.id)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  a.id === app.id
                    ? 'border-white bg-white text-black'
                    : 'border-white/15 text-zinc-300 hover:bg-white/10'
                }`}
              >
                {a.name}
              </button>
            ))}
          </div>
          <ol className="space-y-3">
            {app.steps.map((step, i) => (
              <li key={step} className="flex gap-3 text-sm text-zinc-300 leading-relaxed">
                <span className="font-mono text-xs text-cyan-300 pt-0.5">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          {app.copy.map((c) => (
            <div key={c.text} className="rounded-xl border border-white/10 bg-black p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">{c.label}</span>
                <CopyButton text={c.text} />
              </div>
              <code className="mt-2 block break-all text-xs text-zinc-200">{c.text}</code>
            </div>
          ))}
        </div>

        <div className={`${PANEL} min-w-0 p-5 sm:p-6 space-y-5`}>
          <p className="text-sm font-semibold text-white">Start with one of these</p>
          <div className="flex flex-wrap gap-2">
            {PROMPTS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === prompt.id}
                onClick={() => setPromptId(p.id)}
                className={`rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                  p.id === prompt.id
                    ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-200'
                    : 'border-white/15 text-zinc-300 hover:bg-white/10'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="rounded-xl border border-white/10 bg-black p-4 text-sm text-zinc-200 leading-relaxed">
            {prompt.text}
          </p>
          <CopyButton text={prompt.text} label="Copy prompt" />
        </div>
      </div>

      <div id="skills" className="scroll-mt-24 space-y-4">
        <div className="space-y-1">
          <h3 className="text-xl font-semibold text-white">Skills</h3>
          <p className="text-sm text-zinc-400">
            Short plain-text instructions that teach your AI app how to edit with CLIPEX. In Claude, upload the .zip
            under Customize → Skills. Anywhere else, paste the text into the chat.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SKILLS.map((s) => (
            <div key={s.slug} className={`${PANEL} flex flex-col p-5`}>
              <p className="text-sm font-semibold text-white">{s.name}</p>
              <p className="mt-2 flex-1 text-xs text-zinc-400 leading-relaxed">{s.body}</p>
              <div className="mt-4 flex items-center gap-4 text-xs">
                <a
                  href={`/skills/${s.slug}.zip`}
                  download
                  className="inline-flex items-center gap-1.5 font-medium text-white hover:underline"
                >
                  <Download className="w-3.5 h-3.5" /> .zip
                </a>
                <a href={`/skills/${s.slug}.md`} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">
                  Read text
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {STEPS.map(([title, body], i) => (
          <div key={title} className={`${PANEL} p-5`}>
            <p className="font-mono text-xs text-cyan-300">0{i + 1}</p>
            <p className="mt-2 text-sm font-semibold text-white">{title}</p>
            <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{body}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="space-y-4">
          <h3 className="text-xl font-semibold text-white">What you can ask it to do</h3>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {EDITS.map((t) => (
              <li key={t} className="flex items-start gap-2 text-sm text-zinc-300">
                <CheckCircle2 className="mt-0.5 w-4 h-4 shrink-0 text-cyan-300" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-2">
          {QUESTIONS.map(([q, a]) => (
            <details key={q} className={`${PANEL} px-4 py-3`}>
              <summary className="cursor-pointer text-sm font-medium text-white">{q}</summary>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
