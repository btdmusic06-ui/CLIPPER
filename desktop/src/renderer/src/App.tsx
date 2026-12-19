import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CalendarDays,
  FolderOpen,
  Home,
  LogOut,
  Palette,
  Plus,
  Search,
  Settings2,
} from 'lucide-react';
import * as api from './lib/api';
import { shortId } from './lib/format';
import type { Account, Capabilities, ProjectSummary, PublishingPlan } from './lib/types';
import { Dashboard } from './views/Dashboard';
import { Editor } from './views/Editor';
import { CalendarView } from './views/Calendar';
import { BrandKitView } from './views/BrandKit';
import { EnginesView } from './views/Engines';

type View = 'home' | 'projects' | 'calendar' | 'brand' | 'engines' | 'editor';

const NAV: Array<{ id: View; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'brand', label: 'Brand Kit', icon: Palette },
  { id: 'engines', label: 'AI Engines', icon: Activity },
];

const TOOL_VIEW: Record<string, View> = {
  'brand-templates': 'brand', brand: 'brand', scheduler: 'calendar', workspace: 'projects',
  api: 'engines', mcp: 'engines', 'enhance-speech': 'engines', 'ai-dubbing': 'engines',
};
const TOOL_LABEL: Record<string, string> = {
  'ai-producer': 'AI Producer', 'clip-anything': 'ClipAnything', 'ai-b-roll': 'AI B-Roll', editor: 'Editor', 'ai-dubbing': 'AI video dubbing',
  captions: 'Animated captions', scheduler: 'Social scheduler', 'export-xml': 'Export to XML', thumbnails: 'Thumbnail generator',
  'ai-reframe': 'AI Reframe', 'brand-templates': 'Brand template', workspace: 'Team workspace', 'enhance-speech': 'Enhance speech',
  api: 'API', mcp: 'MCP', gallery: 'Inspiration gallery',
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [health, setHealth] = useState('Checking local API…');
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [plans, setPlans] = useState<PublishingPlan[]>([]);
  const [view, setView] = useState<View>('home');
  const [message, setMessage] = useState('');
  const [authError, setAuthError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [editorProject, setEditorProject] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<Array<{ projectId: string; clipIndex: number; text: string }>>([]);
  const [engineLabel, setEngineLabel] = useState('Engine');
  const [launchUrl, setLaunchUrl] = useState('');
  const [launchAutoEdit, setLaunchAutoEdit] = useState(false);
  const [signupMode, setSignupMode] = useState(false);
  const desktopBridge = typeof window !== 'undefined' ? window.clipper : undefined;

  const refreshWorkspace = useCallback(async () => {
    const [nextProjects, nextPlans, nextCaps] = await Promise.all([
      api.listProjects(),
      api.listPublishing(),
      api.getCapabilities(),
    ]);
    setProjects(nextProjects);
    setPlans(nextPlans);
    setCaps(nextCaps);
    const session = await api.getSession();
    if (session.account) setAccount(session.account);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextUrl = params.get('url')?.trim() || '';
    if (nextUrl) setLaunchUrl(nextUrl);
    if (params.get('mode') === 'auto-edit') setLaunchAutoEdit(true);
    if (params.get('auth') === 'signup') setSignupMode(true);
    const tool = params.get('tool') || '';
    if (tool && TOOL_VIEW[tool]) setView(TOOL_VIEW[tool]);
    if (tool) setMessage(`Opened ${TOOL_LABEL[tool] || tool}. ${TOOL_VIEW[tool] ? 'This panel holds its local settings and engine status.' : 'Import a video to use it in the AI Editor.'}`);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const live = await api.getHealth();
        if (!cancelled) setHealth(live.status === 'ok' ? 'Local engine ready' : 'Engine responded');
      } catch {
        if (!cancelled) setHealth('Local engine offline');
      }
      try {
        const session = await api.getSession();
        if (!cancelled && session.authenticated && session.account) {
          setAccount(session.account);
          await refreshWorkspace();
        }
      } catch {
        /* signed out */
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshWorkspace]);

  useEffect(() => {
    if (!account) return;
    const timer = window.setInterval(() => {
      void refreshWorkspace().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [account, refreshWorkspace]);

  useEffect(() => {
    if (!window.clipper) {
      setEngineLabel(health === 'Local engine ready' ? 'ready' : health === 'Local engine offline' ? 'offline' : 'web');
      return;
    }
    void window.clipper.engineStatus().then((status) => setEngineLabel(status.state)).catch(() => undefined);
    return window.clipper.on('engine:status', (status) => setEngineLabel(status.state));
  }, [health]);

  async function onLogin(event: FormEvent) {
    event.preventDefault();
    setAuthError('');
    try {
      const next = await api.login(email, password);
      setAccount(next);
      await refreshWorkspace();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Login failed');
    }
  }

  async function onRegister() {
    setAuthError('');
    try {
      await api.register(email, password);
      const next = await api.login(email, password);
      setAccount(next);
      await refreshWorkspace();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Registration failed');
    }
  }

  async function onLogout() {
    try {
      await api.logout();
    } catch {
      /* cookie may already be gone */
    }
    setAccount(null);
    setProjects([]);
    setPlans([]);
    setView('home');
    setEditorProject(null);
    setAccountOpen(false);
  }

  async function runSearch() {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchHits([]);
      return;
    }
    const hits: Array<{ projectId: string; clipIndex: number; text: string }> = [];
    for (const project of projects) {
      if (project.id.includes(q) || (project.title || '').toLowerCase().includes(q)) {
        hits.push({ projectId: project.id, clipIndex: 0, text: `Project ${shortId(project.id)} · ${project.status}` });
      }
      if (project.status !== 'complete') continue;
      try {
        const clips = await api.getClips(project.id);
        clips.forEach((clip, index) => {
          const text = clip.words.map((word) => word.text).join(' ');
          if (text.toLowerCase().includes(q)) hits.push({ projectId: project.id, clipIndex: index + 1, text });
        });
      } catch {
        /* incomplete projects stay skipped */
      }
    }
    setSearchHits(hits);
  }

  function openProject(id: string) {
    setEditorProject(id);
    setView('editor');
    setSearchOpen(false);
  }

  if (booting) {
    return (
      <div className="min-h-screen grid place-items-center bg-black text-zinc-400">
        <div className="text-center space-y-3">
          <img src="/brand/clipper-mark.png" alt="" className="w-14 h-14 mx-auto" />
          <p className="font-mono text-xs tracking-[0.2em] uppercase">Loading CLIPPER Studio</p>
        </div>
      </div>
    );
  }

  const title = view === 'editor' ? 'AI Editor' : view === 'home' ? 'Home' : view === 'brand' ? 'Brand Kit' : view === 'engines' ? 'AI Engines' : view === 'calendar' ? 'Calendar' : 'Projects';
  const activeEngine = caps?.faster_whisper.available ? 'Whisper ready' : caps?.ffmpeg.available ? 'FFmpeg ready' : 'Engine limited';

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white flex">
      <aside className="w-[72px] shrink-0 border-r border-white/[0.08] bg-[rgba(28,28,30,0.72)] backdrop-blur-xl flex flex-col items-center py-4 gap-2">
        <img src="/brand/clipper-mark.png" alt="CLIPPER" className="w-8 h-8 mb-3" />
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = view === item.id || (item.id === 'projects' && view === 'editor');
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => {
                setView(item.id);
                if (item.id !== 'projects') setEditorProject(null);
              }}
              className={`w-12 h-12 rounded-2xl grid place-items-center ${active ? 'bg-white text-black' : 'text-zinc-400 hover:bg-white/5 hover:text-white'}`}
            >
              <Icon className="w-5 h-5" />
            </button>
          );
        })}
        <div className="mt-auto relative">
          <button type="button" title="Account" onClick={() => setAccountOpen((value) => !value)} className="w-12 h-12 rounded-2xl grid place-items-center text-zinc-400 hover:bg-white/5">
            <Settings2 className="w-5 h-5" />
          </button>
          {accountOpen && account ? (
            <div className="absolute left-14 bottom-0 w-64 rounded-2xl border border-white/10 bg-[#141417] p-3 space-y-2 z-30">
              <p className="text-sm font-medium truncate">{account.email}</p>
              <p className="text-xs text-zinc-400">{account.remaining} minutes remaining · {account.plan}</p>
              {desktopBridge ? (
                <>
                  <button type="button" className="w-full text-left text-sm py-1" onClick={() => void desktopBridge.openDataDir()}>Open data folder</button>
                  <button type="button" className="w-full text-left text-sm py-1" onClick={() => void desktopBridge.openLogsDir()}>Open logs folder</button>
                  <button type="button" className="w-full text-left text-sm py-1" onClick={() => void desktopBridge.restartEngine()}>Restart engine</button>
                </>
              ) : (
                <p className="text-xs text-zinc-500">Data folders and engine restart are available in the Windows desktop app.</p>
              )}
              <button type="button" className="w-full flex items-center gap-2 text-sm py-1 text-rose-300" onClick={() => void onLogout()}><LogOut className="w-4 h-4" /> Sign out</button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className={`flex-1 min-w-0 flex flex-col ${account ? '' : 'blur-sm pointer-events-none select-none'}`}>
        <header className="h-16 border-b border-white/[0.08] px-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] tracking-[0.2em] text-zinc-500 uppercase">CLIPPER Studio</p>
            <h1 className="text-lg font-semibold">{title}</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/10 px-3 py-1 text-xs font-mono">{account ? `${account.remaining} min left` : 'Signed out'}</span>
            <span className="rounded-full border border-white/10 px-3 py-1 text-xs">{activeEngine} · {engineLabel}</span>
            <button type="button" onClick={() => setSearchOpen(true)} className="w-9 h-9 rounded-full border border-white/10 grid place-items-center"><Search className="w-4 h-4" /></button>
            <button type="button" onClick={() => { setView('home'); setEditorProject(null); }} className="rounded-full bg-white text-black text-sm font-semibold px-4 py-2 flex items-center gap-1"><Plus className="w-4 h-4" /> New Import</button>
          </div>
        </header>

        <main className={`flex-1 overflow-auto ${view === 'editor' ? 'p-3' : 'p-6'}`}>
          {message && view !== 'editor' ? <p className="mb-4 text-sm text-amber-200">{message}</p> : null}
          {view === 'home' && (
            <Dashboard
              projects={projects}
              caps={caps}
              initialUrl={launchUrl}
              initialAutoEdit={launchAutoEdit}
              onOpen={openProject}
              onCreated={async (id) => {
                setMessage(`Project ${shortId(id)} queued`);
                await refreshWorkspace();
              }}
            />
          )}
          {view === 'projects' && (
            <div className="space-y-3">
              {projects.map((project) => (
                <button key={project.id} type="button" onClick={() => openProject(project.id)} className="w-full rounded-2xl border border-white/[0.08] bg-[#141417] p-4 text-left flex justify-between">
                  <span>{project.title || shortId(project.id)}</span>
                  <span className="text-sm text-zinc-400">{project.status}</span>
                </button>
              ))}
              {!projects.length ? <p className="text-sm text-zinc-500">No projects for this account.</p> : null}
            </div>
          )}
          {view === 'calendar' && <CalendarView plans={plans} projects={projects} onRefresh={refreshWorkspace} onOpen={openProject} />}
          {view === 'brand' && <BrandKitView />}
          {view === 'engines' && <EnginesView caps={caps} onRefresh={async () => setCaps(await api.getCapabilities(true))} />}
          {view === 'editor' && editorProject && <Editor projectId={editorProject} caps={caps} onBack={() => setView('projects')} />}
          {view === 'editor' && !editorProject && <p className="text-zinc-400">Open a completed project to edit clips.</p>}
        </main>
      </div>

      {!account ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 backdrop-blur-md px-4">
          <section className="w-full max-w-md rounded-[28px] border border-white/12 bg-[rgba(28,28,30,0.72)] p-7 shadow-2xl backdrop-blur-[28px]">
            <img src="/brand/clipper-lockup.png" alt="CLIPPER" className="h-7 mb-4" />
            <h1 className="text-2xl font-extrabold">{signupMode ? 'Create a CLIPPER account' : 'Sign in to CLIPPER'}</h1>
            <p className="text-sm text-zinc-400 mt-2">Local accounts keep projects, clips, and publishing plans private to this machine.</p>
            <form className="mt-6 space-y-4" onSubmit={onLogin}>
              <label className="block space-y-1.5 text-sm">
                <span>Email</span>
                <input className="w-full rounded-xl bg-black border border-white/10 px-3 py-2.5" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className="block space-y-1.5 text-sm">
                <span>Password</span>
                <input className="w-full rounded-xl bg-black border border-white/10 px-3 py-2.5" type="password" autoComplete="current-password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              <div className="flex gap-2">
                <button className="flex-1 rounded-full bg-white text-black font-semibold py-2.5" type={signupMode ? 'button' : 'submit'} onClick={signupMode ? () => void onRegister() : undefined}>{signupMode ? 'Create account' : 'Sign in'}</button>
                <button className="flex-1 rounded-full border border-white/15 py-2.5" type="button" onClick={() => signupMode ? setSignupMode(false) : void onRegister()}>{signupMode ? 'Have an account' : 'Create account'}</button>
              </div>
              {authError ? <p className="text-sm text-rose-400">{authError}</p> : null}
            </form>
            <p className="mt-4 text-xs font-mono text-zinc-500">{health}</p>
          </section>
        </div>
      ) : null}

      {searchOpen ? (
        <div className="fixed inset-0 z-40 bg-black/60 grid place-items-start justify-center pt-24 px-4" onClick={() => setSearchOpen(false)}>
          <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#141417] p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex gap-2">
              <input className="flex-1 rounded-xl bg-black border border-white/10 px-3 py-2" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search project IDs or clip transcript text" />
              <button type="button" className="rounded-full bg-white text-black px-4 font-semibold" onClick={() => void runSearch()}>Search</button>
            </div>
            {searchHits.map((hit, index) => (
              <button key={`${hit.projectId}-${hit.clipIndex}-${index}`} type="button" className="w-full text-left rounded-xl border border-white/10 p-3" onClick={() => openProject(hit.projectId)}>
                <p className="font-mono text-xs text-zinc-500">{shortId(hit.projectId)} {hit.clipIndex ? `· clip ${hit.clipIndex}` : ''}</p>
                <p className="text-sm mt-1 line-clamp-2">{hit.text}</p>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
