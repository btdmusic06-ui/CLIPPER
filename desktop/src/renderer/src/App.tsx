import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Menu, Plus, Search } from 'lucide-react';
import { CommandSearchModal } from './components/CommandSearchModal';
import { StudioSidebar, type ProducerTabId, type StudioView } from './components/StudioSidebar';
import { ToastBar, type ToastItem, type ToastTone } from './components/ToastBar';
import * as api from './lib/api';
import { shortId } from './lib/format';
import { ProviderSignIn } from './components/ProviderSignIn';
import type { Account, Capabilities, ProjectSummary, PublishingPlan } from './lib/types';
import { BrandKitView } from './views/BrandKit';
import { CalendarView } from './views/Calendar';
import { Dashboard } from './views/Dashboard';
import { DeveloperApiView } from './views/DeveloperApiView';
import { Editor } from './views/Editor';
import { EnginesView } from './views/Engines';
import { GalleryView } from './views/GalleryView';
import { ProducerWorkbench } from './views/ProducerWorkbench';
import { ProjectResults } from './views/ProjectResults';
import { ProjectsView } from './views/ProjectsView';
import { TeamsView } from './views/TeamsView';
import { VideoGenView } from './views/VideoGenView';

const TOOL_VIEW: Record<string, StudioView> = {
  'video-gen': 'videogen',
  'ai-video': 'videogen',
  'ai-producer': 'producer',
  'clip-anything': 'producer',
  'ai-dubbing': 'producer',
  thumbnails: 'producer',
  captions: 'producer',
  'enhance-speech': 'producer',
  'ai-b-roll': 'assets',
  'brand-templates': 'brand',
  brand: 'brand',
  scheduler: 'calendar',
  workspace: 'teams',
  gallery: 'gallery',
  api: 'api',
  mcp: 'api',
};

const TOOL_LABEL: Record<string, string> = {
  'video-gen': 'AI Video Gen',
  'ai-video': 'AI Video Gen',
  'ai-producer': 'AI Producer',
  'clip-anything': 'ClipAnything',
  'ai-b-roll': 'AI B-Roll',
  editor: 'Editor',
  'ai-dubbing': 'AI video dubbing',
  captions: 'Animated captions',
  scheduler: 'Social scheduler',
  'export-xml': 'Export to XML',
  thumbnails: 'Thumbnail generator',
  'ai-reframe': 'AI Reframe',
  'brand-templates': 'Brand templates',
  workspace: 'Team workspace',
  'enhance-speech': 'Enhance speech',
  api: 'API',
  mcp: 'MCP',
  gallery: 'Inspiration gallery',
};

const VIEW_TITLE: Record<StudioView, string> = {
  home: 'Home',
  projects: 'All Projects',
  results: 'Clip Results',
  editor: 'AI Editor',
  brand: 'Brand Templates',
  assets: 'Asset Library',
  calendar: 'Content Calendar',
  producer: 'AI Producer',
  videogen: 'AI Video Generation',
  teams: 'Team Workspaces',
  gallery: 'Inspiration Gallery',
  api: 'API & Webhooks',
  engines: 'Local AI Engines',
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [health, setHealth] = useState('Checking local engine…');
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [plans, setPlans] = useState<PublishingPlan[]>([]);
  const [view, setView] = useState<StudioView>('home');
  const [producerTab, setProducerTab] = useState<ProducerTabId>('produce');
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [lastProjectId, setLastProjectId] = useState<string>('');
  const [editorClipIndex, setEditorClipIndex] = useState<number>(1);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [engineLabel, setEngineLabel] = useState('ready');
  const [toast, setToast] = useState<ToastItem | null>(null);

  // Auth form
  const [authError, setAuthError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signupMode, setSignupMode] = useState(false);

  // URL / AI Producer handoffs
  const [launchUrl, setLaunchUrl] = useState('');
  const [launchAutoEdit, setLaunchAutoEdit] = useState(false);
  const [launchQuery, setLaunchQuery] = useState('');
  const [handoff, setHandoff] = useState<Record<string, unknown> | null>(null);

  const desktopBridge = typeof window !== 'undefined' ? window.clipper : undefined;

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  const hostedGpu = window.location.hostname === 'clipper-wheat.vercel.app';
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

  // Keyboard shortcut Cmd/Ctrl + K for command palette
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Parse URL params & sessionStorage handoff
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextUrl = params.get('url')?.trim() || '';
    if (nextUrl) setLaunchUrl(nextUrl);
    if (params.get('mode') === 'auto-edit') setLaunchAutoEdit(true);
    if (params.get('auth') === 'signup') setSignupMode(true);

    const projectParam = params.get('project')?.trim();
    if (projectParam) {
      setActiveProjectId(projectParam);
      setView('results');
    }

    try {
      const rawPending = sessionStorage.getItem('clipper_pending_import');
      if (rawPending) {
        const parsed = JSON.parse(rawPending) as {
          url?: string;
          query?: string;
          auto_edit?: boolean;
          [k: string]: unknown;
        };
        setHandoff(parsed);
        if (parsed.url) setLaunchUrl(parsed.url);
        if (parsed.query) setLaunchQuery(parsed.query);
        if (parsed.auto_edit) setLaunchAutoEdit(true);
        sessionStorage.removeItem('clipper_pending_import');
        setView('producer');
        notify('Loaded your AI Producer preset handoff.', 'success');
      }
    } catch {
      /* ignore malformed storage */
    }

    const tool = params.get('tool') || '';
    if (tool && TOOL_VIEW[tool]) setView(TOOL_VIEW[tool]);
    if (tool === 'thumbnails') setProducerTab('thumbnails');
    else if (tool === 'captions' || tool === 'enhance-speech') setProducerTab('captions');
    else if (tool === 'ai-dubbing') setProducerTab('dubbing');
    else if (tool === 'clip-anything') setProducerTab('search');
    if (tool) {
      notify(`Opened ${TOOL_LABEL[tool] || tool}.`, 'info');
    }
  }, [notify]);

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
    if (!account || hostedGpu) return;
    const timer = window.setInterval(() => {
      void refreshWorkspace().catch(() => undefined);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [account, refreshWorkspace, hostedGpu]);

  useEffect(() => {
    if (!window.clipper) {
      setEngineLabel(
        health === 'Local engine ready' ? 'ready' : health === 'Local engine offline' ? 'offline' : 'web',
      );
      return;
    }
    void window.clipper
      .engineStatus()
      .then((status) => setEngineLabel(status.state))
      .catch(() => undefined);
    return window.clipper.on('engine:status', (status) => setEngineLabel(status.state));
  }, [health]);

  async function onLogin(event: FormEvent) {
    event.preventDefault();
    setAuthError('');
    try {
      const next = await api.login(email, password);
      setAccount(next);
      await refreshWorkspace();
      notify(`Welcome back, ${next.email}`, 'success');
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
      notify('Account created — ready to clip!', 'success');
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
    setActiveProjectId(null);
    setView('home');
  }

  function navigate(nextView: StudioView, nextProducerTab?: ProducerTabId) {
    setView(nextView);
    if (nextProducerTab) setProducerTab(nextProducerTab);
    if (nextView !== 'editor' && nextView !== 'results') {
      setActiveProjectId(null);
    }
  }

  function openProjectResults(projectId: string) {
    setActiveProjectId(projectId);
    setLastProjectId(projectId);
    setView('results');
    setSearchOpen(false);
  }

  function openProjectEditor(projectId: string, clipIndex = 1) {
    setActiveProjectId(projectId);
    setLastProjectId(projectId);
    setEditorClipIndex(clipIndex);
    setView('editor');
    setSearchOpen(false);
  }

  if (booting) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#09090b] text-zinc-400">
        <div className="space-y-3 text-center">
          <img src="/brand/clipper-mark.png" alt="CLIPPER" className="mx-auto h-12 w-12" />
          <p className="font-mono text-[11px] uppercase tracking-[0.22em]">Loading CLIPPER Studio</p>
        </div>
      </div>
    );
  }

  const offline = health === 'Local engine offline';
  const isEditor = view === 'editor';
  const activeEngine = caps?.faster_whisper.available
    ? caps.nvenc.available
      ? 'Whisper · NVENC'
      : 'Whisper ready'
    : caps?.ffmpeg.available
      ? 'FFmpeg ready'
      : 'Engine limited';

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-hidden bg-[#09090b] text-[#f4f4f5]">
      <StudioSidebar
        activeView={view}
        activeProducerTab={producerTab}
        account={account}
        offline={offline}
        projectsCount={projects.length}
        plansCount={plans.length}
        collapsed={isEditor ? true : sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={navigate}
        onLogout={onLogout}
        desktopBridge={desktopBridge}
      />

      <div
        className={`flex min-w-0 flex-1 flex-col ${
          account || offline ? '' : 'pointer-events-none select-none blur-sm'
        }`}
      >
        {/* Slim contextual top bar (hidden inside Editor for max canvas height) */}
        {!isEditor ? (
          <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#09090b]/85 px-3 sm:px-6 backdrop-blur-xl">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 text-zinc-300 hover:bg-white/[0.06] lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <h1 className="truncate text-sm font-semibold text-white">{VIEW_TITLE[view]}</h1>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-white/[0.09] bg-[#111115] px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-200"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Search…</span>
                <kbd className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
                  ⌘K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 text-zinc-300 sm:hidden"
                aria-label="Search"
              >
                <Search className="h-4 w-4" />
              </button>

              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-[#111115] px-2.5 py-1 font-mono text-[10px] text-zinc-300">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    offline ? 'bg-amber-400' : 'bg-lime-400 shadow-[0_0_6px_#a3e635]'
                  }`}
                />
                {activeEngine} · {engineLabel}
              </span>

              <button
                type="button"
                onClick={() => navigate('home')}
                className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-3 py-1.5 text-xs font-semibold text-white shadow-md hover:opacity-95"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Project</span>
              </button>
            </div>
          </header>
        ) : null}

        <main
          className={`min-w-0 flex-1 overflow-x-hidden ${
            isEditor ? 'overflow-hidden p-2' : 'overflow-y-auto px-3 py-5 sm:px-6'
          }`}
        >
          {offline && !bannerDismissed && !isEditor ? (
            <div
              role="status"
              className="mx-auto mb-4 flex max-w-6xl items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200"
            >
              <span className="min-w-0 break-words">
                Local CLIPPER backend offline — run <code>python -m clipper.serve</code>. You can browse every Studio tab while offline.
              </span>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                className="shrink-0 rounded-full border border-amber-400/30 px-2.5 py-0.5 text-[11px]"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {view === 'home' ? (
            <Dashboard
              projects={projects}
              caps={caps}
              initialUrl={launchUrl}
              initialAutoEdit={launchAutoEdit}
              initialQuery={launchQuery}
              onOpen={openProjectResults}
              onEdit={(id) => openProjectEditor(id, 1)}
              onNavigate={navigate}
              onCreated={async (id) => {
                notify(`Project ${shortId(id)} queued for clipping.`, 'success');
                await refreshWorkspace();
                openProjectResults(id);
              }}
            />
          ) : null}

          {view === 'projects' ? (
            <ProjectsView
              projects={projects}
              account={account}
              caps={caps}
              onOpenResults={openProjectResults}
              onEdit={(id) => openProjectEditor(id, 1)}
              onNewImport={() => navigate('home')}
              onNotify={notify}
            />
          ) : null}

          {view === 'results' && activeProjectId ? (
            <ProjectResults
              projectId={activeProjectId}
              account={account}
              onBack={() => navigate('projects')}
              onEditClip={(idx) => openProjectEditor(activeProjectId, idx)}
              onOpenTool={(tab) => navigate('producer', tab)}
              onRefreshPlans={refreshWorkspace}
              onNotify={notify}
            />
          ) : null}

          {view === 'editor' && activeProjectId ? (
            <Editor
              projectId={activeProjectId}
              initialClipIndex={editorClipIndex}
              caps={caps}
              account={account}
              onBack={() => setView('results')}
              onNotify={notify}
              onRefreshPlans={refreshWorkspace}
            />
          ) : null}

          {view === 'brand' ? <BrandKitView initialSection="templates" onNotify={notify} /> : null}
          {view === 'assets' ? <BrandKitView initialSection="assets" onNotify={notify} /> : null}

          {view === 'calendar' ? (
            <CalendarView
              plans={plans}
              projects={projects}
              onRefresh={refreshWorkspace}
              onOpen={openProjectResults}
              onNotify={notify}
            />
          ) : null}

          {view === 'producer' ? (
            <ProducerWorkbench
              projects={projects}
              account={account}
              offline={offline}
              initialTab={producerTab}
              initialProjectId={lastProjectId}
              onOpenProject={openProjectResults}
              handoff={handoff}
            />
          ) : null}

          {view === 'videogen' ? (
            <VideoGenView
              key={account?.email || 'signed-out'}
              offline={offline}
              onOpenInEditor={(projectId) => {
                void refreshWorkspace();
                openProjectEditor(projectId, 1);
              }}
              onNotify={notify}
            />
          ) : null}

          {view === 'teams' ? <TeamsView offline={offline} /> : null}
          {view === 'gallery' ? <GalleryView projects={projects} offline={offline} onNotify={notify} /> : null}
          {view === 'api' ? <DeveloperApiView offline={offline} /> : null}
          {view === 'engines' ? (
            <EnginesView
              caps={caps}
              onRefresh={async () => {
                setCaps(await api.getCapabilities(true));
                notify('Engine status refreshed.', 'info');
              }}
            />
          ) : null}
        </main>
      </div>

      {/* Sign In / Create Account Overlay */}
      {!account && !offline ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 px-4 backdrop-blur-md">
          <section className="studio-hero-glow max-h-[92dvh] overflow-y-auto w-full max-w-md rounded-3xl border border-white/12 p-7 shadow-[0_32px_90px_rgba(0,0,0,0.85)]">
            <img src="/brand/clipper-lockup.png" alt="CLIPPER" className="mb-5 h-7" />
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              {signupMode ? 'Create your Studio account' : 'Sign in to CLIPPER Studio'}
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              {hostedGpu ? 'GPU access is by approval only. Sign in with an account approved on LILCHASER.' : 'Your projects, brand templates, and clip exports stay private to this local workspace.'}
            </p>
            {hostedGpu && <ProviderSignIn />}
            <form className="mt-6 space-y-4" onSubmit={(e) => void onLogin(e)}>
              <label className="block space-y-1.5 text-xs">
                <span className="text-zinc-300">Email</span>
                <input
                  className="w-full rounded-xl border border-white/12 bg-black/70 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500/70"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1.5 text-xs">
                <span className="text-zinc-300">Password (min 12 chars)</span>
                <input
                  className="w-full rounded-xl border border-white/12 bg-black/70 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500/70"
                  type="password"
                  autoComplete="current-password"
                  minLength={12}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>
              <div className="flex gap-2 pt-1">
                <button
                  className="flex-1 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-2.5 text-sm font-semibold text-white shadow-lg hover:opacity-95"
                  type={signupMode ? 'button' : 'submit'}
                  onClick={signupMode ? () => void onRegister() : undefined}
                >
                  {signupMode ? 'Create account' : 'Sign in'}
                </button>
                {!hostedGpu && <button
                  className="flex-1 rounded-xl border border-white/15 bg-white/[0.03] py-2.5 text-sm text-zinc-200 hover:bg-white/[0.08]"
                  type="button"
                  onClick={() => (signupMode ? setSignupMode(false) : void onRegister())}
                >
                  {signupMode ? 'Have an account' : 'Create account'}
                </button>}
              </div>
              {authError ? <p className="text-xs text-rose-400">{authError}</p> : null}
            </form>
            <p className="mt-5 flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-400" /> {health}
            </p>
          </section>
        </div>
      ) : null}

      <CommandSearchModal
        open={searchOpen}
        projects={projects}
        offline={offline}
        onClose={() => setSearchOpen(false)}
        onOpenProject={openProjectResults}
        onNavigate={(targetView, nextTab) => navigate(targetView as StudioView, nextTab)}
      />

      <ToastBar toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
