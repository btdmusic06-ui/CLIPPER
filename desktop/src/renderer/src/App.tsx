import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Crown,
  FlaskConical,
  Headphones,
  HelpCircle,
  Menu,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { CommandSearchModal } from './components/CommandSearchModal';
import { ProviderSignIn } from './components/ProviderSignIn';
import { StudioSidebar, type ProducerTabId, type StudioView } from './components/StudioSidebar';
import { ToastBar, type ToastItem, type ToastTone } from './components/ToastBar';
import { UpgradeResolutionModal } from './components/UpgradeResolutionModal';
import * as api from './lib/api';
import { shortId } from './lib/format';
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
import { AnalyticsView, LabsHubView, SocialAccountsView } from './views/StudioExtras';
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
  analytics: 'analytics',
  socials: 'socials',
  labs: 'labs',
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
  analytics: 'Analytics',
  socials: 'Social accounts',
  labs: 'CLIPPER Labs',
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
  projects: 'My projects',
  results: 'Clip Results',
  editor: 'AI Editor',
  brand: 'Brand kit',
  assets: 'Asset library',
  calendar: 'Calendar',
  analytics: 'Analytics',
  socials: 'Social accounts',
  labs: 'CLIPPER Labs',
  producer: 'AI Producer',
  videogen: 'AI Video Generation',
  teams: 'Team Workspaces',
  gallery: 'Inspiration Gallery',
  api: 'MCP & API',
  engines: 'Local AI Engines',
};

const LABS_SUBNAV: Array<{
  id: string;
  label: string;
  view: StudioView;
  producerTab?: ProducerTabId;
}> = [
  { id: 'labs', label: 'Overview', view: 'labs' },
  { id: 'videogen', label: 'AI Video Gen', view: 'videogen' },
  { id: 'producer', label: 'AI Producer', view: 'producer', producerTab: 'produce' },
  { id: 'clipanything', label: 'ClipAnything', view: 'producer', producerTab: 'search' },
  { id: 'dubbing', label: 'AI Dubbing', view: 'producer', producerTab: 'dubbing' },
  { id: 'gallery', label: 'Inspiration', view: 'gallery' },
  { id: 'engines', label: 'Local Engines', view: 'engines' },
];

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
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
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
    setNotificationsOpen(false);
    setSupportOpen(false);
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
    setNotificationsOpen(false);
  }

  function openProjectEditor(projectId: string, clipIndex = 1) {
    setActiveProjectId(projectId);
    setLastProjectId(projectId);
    setEditorClipIndex(clipIndex);
    setView('editor');
    setSearchOpen(false);
    setNotificationsOpen(false);
  }

  if (booting) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#0e0e10] text-zinc-400">
        <div className="space-y-3 text-center">
          <img src="/brand/clipper-mark.png" alt="CLIPPER" className="mx-auto h-11 w-11" />
          <p className="font-mono text-[11px] uppercase tracking-[0.22em]">Loading CLIPPER Studio</p>
        </div>
      </div>
    );
  }

  const offline = health === 'Local engine offline';
  const isEditor = view === 'editor';
  const showLabsStrip =
    view === 'videogen' || view === 'producer' || view === 'gallery' || view === 'engines';
  const showUpgradePill = !account || account.plan === 'free' || account.plan === 'starter';
  const activeEngine = caps?.faster_whisper.available
    ? caps.nvenc.available
      ? 'Whisper · NVENC'
      : 'Whisper ready'
    : caps?.ffmpeg.available
      ? 'FFmpeg ready'
      : 'Engine limited';

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-hidden bg-[#0e0e10] text-[#f4f4f5]">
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
        onOpenUpgrade={() => setUpgradeOpen(true)}
        desktopBridge={desktopBridge}
      />

      <div
        className={`flex min-w-0 flex-1 flex-col ${
          account || offline ? '' : 'pointer-events-none select-none blur-sm'
        }`}
      >
        {/* Minimal obsidian top bar matching reference video */}
        {!isEditor ? (
          <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center justify-between gap-3 bg-[#0e0e10]/90 px-4 sm:px-6 backdrop-blur-md">
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-[#1a1a1e] text-zinc-300 hover:bg-[#242429] lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                title="Search projects & tools (⌘K)"
                aria-label="Search"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <Search className="h-4 w-4" />
              </button>
              <span className="sr-only">{VIEW_TITLE[view]}</span>
            </div>

            {/* Centered Upgrade Pill */}
            {showUpgradePill ? (
              <div className="hidden md:flex items-center gap-3 rounded-lg border border-white/[0.07] bg-[#1a1a1e] py-1 pl-3 pr-1.5 text-xs text-zinc-200">
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">
                  Unlock watermark-free exports and make your content look pro.
                </span>
                <button
                  type="button"
                  onClick={() => setUpgradeOpen(true)}
                  className="shrink-0 rounded-md bg-[#28282d] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#323239]"
                >
                  Upgrade plan
                </button>
              </div>
            ) : (
              <div />
            )}

            {/* Right Controls */}
            <div className="relative flex shrink-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  setSupportOpen(false);
                  setNotificationsOpen((v) => !v);
                }}
                aria-label="Notifications and engine status"
                className="relative grid h-8 w-8 place-items-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <Bell className="h-4 w-4" />
                {projects.length > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 min-w-[16px] rounded-full bg-red-500 px-1 text-center text-[9px] font-bold leading-[16px] text-white">
                    {projects.length > 99 ? '99' : projects.length}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => setUpgradeOpen(true)}
                title={account ? `${account.remaining} minutes remaining` : 'Credits'}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-white transition-colors hover:bg-white/[0.05]"
              >
                <Zap className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                <span>{account ? account.remaining : 0}</span>
              </button>

              <button
                type="button"
                onClick={() => setUpgradeOpen(true)}
                className="rounded-lg border border-white/[0.08] bg-[#232328] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#2e2e35]"
              >
                Add credits
              </button>

              {/* Notifications & Engine Status Popover */}
              {notificationsOpen ? (
                <div className="fixed right-4 top-14 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/12 bg-[#16161a] p-4 shadow-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-white">Activity &amp; Engine</p>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      className="rounded p-0.5 text-zinc-400 hover:text-white"
                      aria-label="Close notifications"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#1e1e23] px-3 py-2 text-[11px]">
                    <span className="inline-flex items-center gap-2 text-zinc-200">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          offline ? 'bg-amber-400' : 'bg-emerald-400'
                        }`}
                      />
                      {activeEngine} · {engineLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('engines')}
                      className="font-medium text-zinc-300 hover:text-white hover:underline"
                    >
                      Inspect
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setNotificationsOpen(false);
                      setSearchOpen(true);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-white/[0.07] bg-[#1e1e23] px-3 py-2 text-xs text-zinc-300 hover:text-white"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Search className="h-3.5 w-3.5" /> Search projects &amp; transcripts
                    </span>
                    <kbd className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
                      ⌘K
                    </kbd>
                  </button>

                  <div className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
                    <p className="text-[11px] font-medium text-zinc-500">Recent projects</p>
                    {projects.length === 0 ? (
                      <p className="py-2 text-xs text-zinc-500">No projects processed yet.</p>
                    ) : (
                      projects.slice(0, 4).map((project) => (
                        <button
                          key={project.id}
                          type="button"
                          onClick={() => openProjectResults(project.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/[0.05]"
                        >
                          <span className="truncate text-zinc-200">
                            {project.title || `Project ${shortId(project.id)}`}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] capitalize text-zinc-500">
                            {project.status}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </header>
        ) : null}

        <main
          className={`min-w-0 flex-1 overflow-x-hidden ${
            isEditor ? 'overflow-hidden p-2' : 'overflow-y-auto px-4 py-5 sm:px-6'
          }`}
        >
          {offline && !bannerDismissed && !isEditor ? (
            <div
              role="status"
              className="mx-auto mb-5 flex max-w-[1160px] items-start justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200"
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

          {/* Labs Navigation Strip for AI tools */}
          {showLabsStrip ? (
            <div className="mx-auto mb-5 flex max-w-[1160px] items-center gap-1.5 overflow-x-auto scrollbar-none rounded-xl border border-white/[0.06] bg-[#141416] p-1">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium text-zinc-500 shrink-0">
                <FlaskConical className="h-3.5 w-3.5 text-emerald-400" />
                Labs
              </span>
              {LABS_SUBNAV.map((item) => {
                const active =
                  item.view === 'producer'
                    ? view === 'producer' && producerTab === item.producerTab
                    : view === item.view;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.view, item.producerTab)}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#25252a] text-white'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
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
              onOpenUpgrade={() => setUpgradeOpen(true)}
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
              onOpenUpgrade={() => setUpgradeOpen(true)}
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

          {view === 'analytics' ? (
            <AnalyticsView
              projects={projects}
              plans={plans}
              account={account}
              onOpenResults={openProjectResults}
              onEdit={(id) => openProjectEditor(id, 1)}
              onNewImport={() => navigate('home')}
            />
          ) : null}

          {view === 'socials' ? (
            <SocialAccountsView plans={plans} onNavigate={navigate} />
          ) : null}

          {view === 'labs' ? (
            <LabsHubView caps={caps} onNavigate={navigate} />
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

      {/* Floating Bottom-Right Help / Support Button */}
      {!isEditor ? (
        <div className="fixed bottom-5 right-5 z-30">
          {supportOpen ? (
            <div className="mb-3 w-64 rounded-2xl border border-white/12 bg-[#16161a] p-3.5 shadow-2xl space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-white">CLIPPER Help</p>
                <button
                  type="button"
                  onClick={() => setSupportOpen(false)}
                  className="rounded p-0.5 text-zinc-400 hover:text-white"
                  aria-label="Close help menu"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <a
                href="/resources/help-center"
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <HelpCircle className="h-3.5 w-3.5 text-zinc-400" /> Help center
              </a>
              <a
                href="/resources/learning-center"
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <BookOpen className="h-3.5 w-3.5 text-zinc-400" /> Learning center
              </a>
              <button
                type="button"
                onClick={() => navigate('engines')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <Activity className="h-3.5 w-3.5 text-zinc-400" /> Check local engines
              </button>
              <button
                type="button"
                onClick={() => navigate('labs')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" /> Explore CLIPPER Labs
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setNotificationsOpen(false);
              setSupportOpen((v) => !v);
            }}
            aria-label="Help and support"
            className="ml-auto grid h-11 w-11 place-items-center rounded-full border border-white/12 bg-[#1e1e23] text-zinc-200 shadow-xl transition-colors hover:bg-[#2a2a31] hover:text-white"
          >
            <Headphones className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Sign In / Create Account Overlay */}
      {!account && !offline ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 px-4 backdrop-blur-md">
          <section className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/12 bg-[#141416] p-7 shadow-[0_32px_90px_rgba(0,0,0,0.85)]">
            <img src="/brand/clipper-lockup.png" alt="CLIPPER" className="mb-5 h-7" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {signupMode ? 'Create your Studio account' : 'Sign in to CLIPPER Studio'}
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              {hostedGpu
                ? 'GPU access is by approval only. Sign in with an account approved on LILCHASER.'
                : 'Your projects, brand templates, and clip exports stay private to this local workspace.'}
            </p>
            {hostedGpu && <ProviderSignIn />}
            <form className="mt-6 space-y-4" onSubmit={(e) => void onLogin(e)}>
              <label className="block space-y-1.5 text-xs">
                <span className="text-zinc-300">Email</span>
                <input
                  className="w-full rounded-xl border border-white/12 bg-[#0e0e10] px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/35"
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
                  className="w-full rounded-xl border border-white/12 bg-[#0e0e10] px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/35"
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
                  className="flex-1 rounded-xl bg-white py-2.5 text-sm font-semibold text-[#111111] transition-colors hover:bg-zinc-200"
                  type={signupMode ? 'button' : 'submit'}
                  onClick={signupMode ? () => void onRegister() : undefined}
                >
                  {signupMode ? 'Create account' : 'Sign in'}
                </button>
                {!hostedGpu ? (
                  <button
                    className="flex-1 rounded-xl border border-white/12 bg-[#222226] py-2.5 text-sm font-medium text-zinc-200 hover:bg-[#2c2c32]"
                    type="button"
                    onClick={() => (signupMode ? setSignupMode(false) : void onRegister())}
                  >
                    {signupMode ? 'Have an account' : 'Create account'}
                  </button>
                ) : null}
              </div>
              {authError ? <p className="text-xs text-rose-400">{authError}</p> : null}
            </form>
            <p className="mt-5 flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {health}
            </p>
          </section>
        </div>
      ) : null}

      <UpgradeResolutionModal
        open={upgradeOpen}
        resolution={null}
        currentPlan={account?.plan}
        upgradeUrl="/pricing"
        onClose={() => setUpgradeOpen(false)}
      />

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
