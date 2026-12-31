import { isFreeMode } from './lib/freeMode';
import './components/studio-ui.css';
import './views/creative-studio.css';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Crown,
  FlaskConical,
  FolderKanban,
  Headphones,
  HelpCircle,
  Home,
  Menu,
  Moon,
  MoreHorizontal,
  RefreshCw,
  Scissors,
  Search,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { CommandSearchModal } from './components/CommandSearchModal';
import { DesktopGuideCenter } from './components/DesktopGuideCenter';
import { StudioGuideLink } from './components/StudioGuideLink';
import type { Center } from './lib/studioGuides';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { QuickTourModal } from './components/QuickTourModal';
import { SoftAuthCard } from './components/SoftAuthCard';
import { StudioSidebar, type ProducerTabId, type StudioView } from './components/StudioSidebar';
import { ToastBar, type ToastItem, type ToastTone } from './components/ToastBar';
import { UpgradeResolutionModal } from './components/UpgradeResolutionModal';
import * as api from './lib/api';
import { useStudioTheme } from './lib/theme';
import { shortId } from './lib/format';
import {
  aiVideoModeOf, aiVideoModes, canGoBack, canGoForward, currentPlace, leaveThrough, previousPlace, PRIMARY_SECTIONS,
  pushPlace, replacePlace, sectionOf, startHistory, stepHistory,
  type AiVideoMode, type LeaveGuard, type Place, type SectionId,
} from './lib/studioNav';
import { setPendingVideoTool } from './lib/videoTools';
import type { Account, Capabilities, ProjectSummary, PublishingPlan } from './lib/types';
import { Dashboard } from './views/Dashboard';

const BrandKitView = lazy(() => import('./views/BrandKit').then((m) => ({ default: m.BrandKitView })));
const CalendarView = lazy(() => import('./views/Calendar').then((m) => ({ default: m.CalendarView })));
const DeveloperApiView = lazy(() => import('./views/DeveloperApiView').then((m) => ({ default: m.DeveloperApiView })));
const DefaultEditor = lazy(() => import('./workspace/Workspace'));
const EditHubView = lazy(() => import('./views/EditHubView').then((m) => ({ default: m.EditHubView })));
const EnginesView = lazy(() => import('./views/Engines').then((m) => ({ default: m.EnginesView })));
const CreativeStudioView = lazy(() => import('./views/CreativeStudioView').then((m) => ({ default: m.CreativeStudioView })));
const GalleryView = lazy(() => import('./views/GalleryView').then((m) => ({ default: m.GalleryView })));
const ProducerWorkbench = lazy(() => import('./views/ProducerWorkbench').then((m) => ({ default: m.ProducerWorkbench })));
const ProjectResults = lazy(() => import('./views/ProjectResults').then((m) => ({ default: m.ProjectResults })));
const ProjectsView = lazy(() => import('./views/ProjectsView').then((m) => ({ default: m.ProjectsView })));
const AnalyticsView = lazy(() => import('./views/StudioExtras').then((m) => ({ default: m.AnalyticsView })));
const LabsHubView = lazy(() => import('./views/StudioExtras').then((m) => ({ default: m.LabsHubView })));
const AiSettings = lazy(() => import('./views/AiSettings').then((m) => ({ default: m.AiSettings })));
const SocialAccountsView = lazy(() => import('./views/SocialAccountsView').then((m) => ({ default: m.SocialAccountsView })));
const TeamsView = lazy(() => import('./views/TeamsView').then((m) => ({ default: m.TeamsView })));
const VideoGenView = lazy(() => import('./views/VideoGenView').then((m) => ({ default: m.VideoGenView })));
const StickmanCreatorView = lazy(() => import('./views/StickmanCreatorView').then((m) => ({ default: m.StickmanCreatorView })));
const FacelessView = lazy(() => import('./views/FacelessView').then((m) => ({ default: m.FacelessView })));
const OpenMotionView = lazy(() => import('./views/OpenMotionView').then((m) => ({ default: m.OpenMotionView })));
const AllToolsView = lazy(() => import('./views/AllToolsView').then((m) => ({ default: m.AllToolsView })));
const VoiceStudioView = lazy(() => import('./views/VoiceStudioView').then((m) => ({ default: m.VoiceStudioView })));
const CutoutView = lazy(() => import('./views/CutoutView').then((m) => ({ default: m.CutoutView })));
const TrendsView = lazy(() => import('./views/TrendsView').then((m) => ({ default: m.TrendsView })));
const Scene3DView = lazy(() => import('./views/Scene3DView').then((m) => ({ default: m.Scene3DView })));
const Film3DView = lazy(() => import('./views/Film3DView').then((m) => ({ default: m.Film3DView })));
const VideoToolsView = lazy(() => import('./views/VideoToolsView').then((m) => ({ default: m.VideoToolsView })));

const viewFallback = (
  <div className="grid min-h-[260px] place-items-center text-zinc-500">
    <span className="font-mono text-[11px] uppercase tracking-[0.2em]">Loading view…</span>
  </div>
);

const TOOL_VIEW: Record<string, StudioView> = {
  effects: 'effects',
  edit: 'edit',
  editor: 'edit',
  'video-gen': 'videogen',
  'ai-video': 'videogen',
  faceless: 'faceless',
  'faceless-video': 'faceless',
  openmotion: 'openmotion',
  'auto-edit': 'openmotion',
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
  creative: 'creative',
  'creative-studio': 'creative',
  api: 'api',
  mcp: 'api',
  tools: 'tools',
  'all-tools': 'tools',
  'voice-studio': 'voice',
  'text-to-speech': 'voice',
  voiceover: 'voice',
  'remove-background': 'cutout',
  cutout: 'cutout',
  'video-tools': 'videotools',
  stabilize: 'videotools',
  'slow-motion': 'videotools',
  'resize-video': 'videotools',
  trends: 'trends',
  'trend-research': 'trends',
  '3d-scenes': 'scene3d',
  '3d-stickman': 'film3d',
  '3d-freestyle': 'film3d',
  freestyle: 'film3d',
  film3d: 'film3d',
  '3d-films': 'film3d',
};

const TOOL_LABEL: Record<string, string> = {
  effects: 'Effects in editor',
  'video-gen': 'AI Video Gen',
  'ai-video': 'AI Video Gen',
  openmotion: 'OpenMotion Auto-Edit',
  'auto-edit': 'OpenMotion Auto-Edit',
  'ai-producer': 'AI Producer',
  'clip-anything': 'ClipAnything',
  'ai-b-roll': 'AI B-Roll',
  edit: 'Edit',
  editor: 'Edit',
  'ai-dubbing': 'AI video dubbing',
  captions: 'Animated captions',
  scheduler: 'Social scheduler',
  analytics: 'Analytics',
  socials: 'Social accounts',
  labs: 'CLIPEX Labs',
  'export-xml': 'Export to XML',
  thumbnails: 'Thumbnail generator',
  'ai-reframe': 'AI Reframe',
  'brand-templates': 'Brand templates',
  workspace: 'Team workspace',
  'enhance-speech': 'Enhance speech',
  api: 'API',
  mcp: 'MCP',
  gallery: 'Clip templates',
  creative: 'Creative Studio',
  tools: 'All tools',
  'all-tools': 'All tools',
  'voice-studio': 'Voice Studio',
  'text-to-speech': 'Voice Studio',
  voiceover: 'Voice Studio',
  'remove-background': 'Remove background',
  cutout: 'Remove background',
  'video-tools': 'Video tools',
  stabilize: 'Video tools',
  'slow-motion': 'Video tools',
  'resize-video': 'Video tools',
  trends: 'Trend research',
  'trend-research': 'Trend research',
  '3d-scenes': '3D scenes',
  '3d-stickman': '3D films',
  '3d-freestyle': '3D films (Freestyle)',
  freestyle: '3D films (Freestyle)',
  film3d: '3D films',
  '3d-films': '3D films',
};

const VIEW_TITLE: Record<StudioView, string> = {
  home: 'Home',
  edit: 'Edit',
  projects: 'My Projects',
  results: 'Clip Results',
  editor: 'AI Editor',
  brand: 'Brand Kit',
  assets: 'Asset library',
  effects: 'Effects',
  calendar: 'Calendar',
  analytics: 'Analytics',
  socials: 'Social accounts',
  labs: 'CLIPEX Labs',
  producer: 'AI Producer',
  videogen: 'AI Video Generation',
  faceless: 'Faceless video',
  stickman: 'Stickman Creator',
  openmotion: 'OpenMotion Auto-Edit',
  teams: 'Team Workspaces',
  gallery: 'Clip templates',
  creative: 'Creative Studio',
  aiSettings: 'Settings',
  api: 'MCP & API',
  engines: 'Local AI Engines',
  tools: 'All Tools',
  voice: 'Voice Studio',
  cutout: 'Remove background',
  videotools: 'Video tools',
  trends: 'Trend research',
  scene3d: '3D scenes',
  film3d: '3D films',
};

const LABS_SUBNAV: Array<{
  id: string;
  label: string;
  view: StudioView;
  producerTab?: ProducerTabId;
}> = [
  { id: 'labs', label: 'Overview', view: 'labs' },
  { id: 'openmotion', label: 'OpenMotion', view: 'openmotion' },
  { id: 'producer', label: 'AI Producer', view: 'producer', producerTab: 'produce' },
  { id: 'clipanything', label: 'ClipAnything', view: 'producer', producerTab: 'search' },
  { id: 'dubbing', label: 'AI Dubbing', view: 'producer', producerTab: 'dubbing' },
  { id: 'gallery', label: 'Templates', view: 'gallery' },
  { id: 'engines', label: 'Local Engines', view: 'engines' },
];

function sameAccount(a: Account | null, b: Account): boolean {
  return Boolean(
    a &&
      a.email === b.email &&
      a.creative_owner_id === b.creative_owner_id &&
      a.role === b.role &&
      a.plan === b.plan &&
      a.free_mode === b.free_mode &&
      a.used === b.used &&
      a.allowance === b.allowance &&
      a.remaining === b.remaining &&
      JSON.stringify(a.entitlements ?? null) === JSON.stringify(b.entitlements ?? null),
  );
}

export default function App({ onReady, gateway = false, renderPhoneSignIn, Editor = DefaultEditor }: {
  Editor?: React.ComponentType<React.ComponentProps<typeof DefaultEditor>>;
  onReady?: () => void;
  gateway?: boolean;
  renderPhoneSignIn?: (onSignedIn: () => Promise<void>) => ReactNode;
}) {
  const [theme, setTheme] = useStudioTheme();
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [health, setHealth] = useState('Checking local engine…');
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [plans, setPlans] = useState<PublishingPlan[]>([]);
  // One history entry holds everything that says which page is open, so Back restores it exactly.
  const [nav, setNav] = useState(startHistory);
  const { view, producerTab, filmKind: film3DKind, projectId: activeProjectId, clipIndex: editorClipIndex,
    restoreId: editorRestoreId, initialTool: editorInitialTool } = currentPlace(nav);
  // While an editor is open it must save, or ask about, its draft before Studio navigates away.
  const leaveGuard = useRef<LeaveGuard | null>(null);
  const setLeaveGuard = useCallback((guard: LeaveGuard | null) => { leaveGuard.current = guard; }, []);
  const lastAiVideoMode = useRef<Pick<AiVideoMode, 'view' | 'filmKind'>>({ view: 'faceless' });
  const [lastProjectId, setLastProjectId] = useState<string>('');
  const [openMotionProjectId, setOpenMotionProjectId] = useState<string>('');
  const [openMotionClipIndex, setOpenMotionClipIndex] = useState<number>(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickTourOpen, setQuickTourOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsOrigin, setNotificationsOrigin] = useState('100% 0');
  const [supportOpen, setSupportOpen] = useState(false);
  const [guide, setGuide] = useState<{ center: Center; trigger: HTMLElement | null } | null>(null);
  const supportTrigger = useRef<HTMLButtonElement>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [engineLabel, setEngineLabel] = useState('starting');
  const [toast, setToast] = useState<ToastItem | null>(null);

  // Auth form
  const [signupMode, setSignupMode] = useState(false);

  // URL / AI Producer handoffs
  const [launchUrl, setLaunchUrl] = useState('');
  const [launchAutoEdit, setLaunchAutoEdit] = useState(false);
  const [launchQuery, setLaunchQuery] = useState('');
  // Text typed on Home that a tool should start with (a script for a faceless video or a voiceover).
  // Text typed elsewhere for a tool to start with. 'brief' is a description to write a script from.
  const [toolDraft, setToolDraft] = useState<{ view: StudioView; text: string; kind?: 'brief' } | null>(null);
  const [handoff, setHandoff] = useState<Record<string, unknown> | null>(null);

  const desktopBridge = typeof window !== 'undefined' ? window.clipper : undefined;
  const desktopApp = Boolean(desktopBridge) || window.location.protocol === 'app:';
  const nativeStickman = Boolean(desktopBridge) && window.location.protocol === 'app:' && window.location.hostname === 'clipper';

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  // The web build says whether it reaches the engine through the /gpu gateway, which serves approved
  // accounts only. Direct deployments (CLIPPER_API_URL set) get the full Studio on every domain.
  const hostedGpu = gateway;
  const refreshCapabilities = useCallback(async (refresh = false) => {
    try {
      setCaps(await api.getCapabilities(refresh));
    } catch {
      /* keep last known capabilities; the engine may still be restarting */
    }
  }, []);
  const refreshWorkspace = useCallback(async (syncSession = false) => {
    const [nextProjects, nextPlans] = await Promise.all([
      api.listProjects(),
      api.listPublishing(),
    ]);
    setProjects(nextProjects);
    setPlans(nextPlans);
    // Capabilities are cached and single-flight in the API layer, so this
    // never queues extra probes while the engine warms up.
    void refreshCapabilities();
    if (syncSession) {
      const session = await api.getSession();
      const nextAccount = session.account;
      if (nextAccount) setAccount((prev) => (sameAccount(prev, nextAccount) ? prev : nextAccount));
    }
  }, [refreshCapabilities]);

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
    const start: Partial<Place> = {};
    const nextUrl = params.get('url')?.trim() || '';
    if (nextUrl) setLaunchUrl(nextUrl);
    if (params.get('mode') === 'auto-edit') setLaunchAutoEdit(true);
    if (params.get('auth') === 'signup') setSignupMode(true);

    const projectParam = params.get('project')?.trim();
    if (projectParam) {
      start.projectId = projectParam;
      const clipParam = params.get('clip') || params.get('clipIndex');
      const revision = params.get('revision') || params.get('restoreRevision');
      const editorLink = ['editor', 'source-editor', 'source'].includes(params.get('view') || '') ||
        ['1', 'true'].includes(params.get('edit') || '') ||
        ['1', 'true', 'source', 'workspace'].includes(params.get('editor') || '') ||
        !!(revision && /^[a-f0-9]{32}$/.test(revision));
      if (editorLink) {
        const clip = Number(clipParam || '1');
        start.clipIndex = Number.isSafeInteger(clip) && clip > 0 ? clip : 1;
        start.restoreId = revision && /^[a-f0-9]{32}$/.test(revision) ? revision : undefined;
        start.view = 'editor';
      } else start.view = 'results';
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
        start.view = 'producer';
        notify('Loaded your AI Producer preset handoff.', 'success');
      }
    } catch {
      /* ignore malformed storage */
    }

    const tool = params.get('tool') || '';
    // A link to a project's own editor or results wins over the general Edit page.
    if (tool && TOOL_VIEW[tool] && !(projectParam && TOOL_VIEW[tool] === 'edit')) start.view = TOOL_VIEW[tool];
    if (tool === '3d-freestyle' || tool === 'freestyle') start.filmKind = 'freestyle';
    else if (tool === '3d-stickman') start.filmKind = 'stickman';
    if (tool === 'stabilize') setPendingVideoTool('stabilize');
    else if (tool === 'slow-motion') setPendingVideoTool('slow_motion');
    else if (tool === 'resize-video') setPendingVideoTool('resize');
    if (tool === 'thumbnails') start.producerTab = 'thumbnails';
    else if (tool === 'captions' || tool === 'enhance-speech') start.producerTab = 'captions';
    else if (tool === 'ai-dubbing') start.producerTab = 'dubbing';
    else if (tool === 'clip-anything') start.producerTab = 'search';
    setNav((current) => replacePlace(current, start));
    if (tool) {
      notify(`Opened ${TOOL_LABEL[tool] || tool}.`, 'info');
    }
  }, [notify]);

  useEffect(() => {
    let cancelled = false;
    // Check health asynchronously without blocking Studio or sign-in render.
    void api
      .getHealth()
      .then((live) => {
        if (!cancelled) setHealth(live.status === 'ok' ? 'Local engine ready' : 'Engine responded');
      })
      .catch(() => {
        if (!cancelled) setHealth('Local engine offline');
      });

    // Resolve session quickly with a safety timeout so slow/offline bridges never stall boot.
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setBooting(false);
    }, 1500);

    (async () => {
      try {
        const session = await api.getSession();
        if (!cancelled && session.authenticated && session.account) {
          setAccount(session.account);
          setBooting(false);
          void refreshWorkspace(false).catch(() => undefined);
          return;
        }
      } catch {
        /* signed out */
      } finally {
        window.clearTimeout(safetyTimer);
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
    };
  }, [refreshWorkspace]);

  const checkInFlight = useRef<Promise<void> | null>(null);

  const checkConnection = useCallback(
    async (manual = false) => {
      if (manual) setReconnecting(true);
      const running = checkInFlight.current;
      if (running) {
        // Collapse duplicate calls (for example the engine 'ready' event that
        // arrives while Reconnect is already refreshing) into the current run.
        if (!manual) return running;
        try {
          await running;
        } catch {
          /* the manual refresh below runs its own health check */
        }
      }
      const task = (async () => {
        try {
          if (manual && window.clipper) {
            const status = await window.clipper.engineStatus();
            if (status.state !== 'ready') await window.clipper.restartEngine();
          }
          const live = await api.getHealth();
          setHealth(live.status === 'ok' ? 'Local engine ready' : 'Engine responded');
          setBannerDismissed(false);
          try {
            const session = await api.getSession();
            const nextAccount = session.account;
            if (session.authenticated && nextAccount) {
              setAccount((prev) => (sameAccount(prev, nextAccount) ? prev : nextAccount));
              await refreshWorkspace(false).catch(() => undefined);
            }
          } catch {
            /* signed out or transient */
          }
          if (manual) notify('Studio refreshed and connected.', 'success');
        } catch {
          setHealth('Local engine offline');
          if (manual) notify('Backend unreachable — retrying automatically.', 'error');
        } finally {
          if (manual) setReconnecting(false);
        }
      })();
      checkInFlight.current = task;
      try {
        await task;
      } finally {
        if (checkInFlight.current === task) checkInFlight.current = null;
      }
    },
    [refreshWorkspace, notify],
  );

  useEffect(() => {
    if (health !== 'Local engine offline') return;
    const timer = window.setInterval(() => {
      void checkConnection(false);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [health, checkConnection]);

  useEffect(() => {
    const onOnline = () => {
      void checkConnection(false);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkConnection(false);
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkConnection]);

  useEffect(() => {
    if (!account || hostedGpu) return;
    const timer = window.setInterval(() => {
      void refreshWorkspace().catch(() => undefined);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [account, refreshWorkspace, hostedGpu]);

  useEffect(() => {
    if (window.clipper) return;
    setEngineLabel(
      health === 'Local engine ready' ? 'ready' : health === 'Local engine offline' ? 'offline' : 'web',
    );
  }, [health]);

  useEffect(() => {
    if (!window.clipper) return;
    const update = (status: { state: string }) => {
      setEngineLabel(status.state);
      if (status.state === 'ready') void checkConnection(false);
      if (status.state === 'error') setHealth('Local engine offline');
    };
    // Subscribe before reading the current state so a 'ready' event that fires
    // while the first read is in flight cannot be missed.
    const unsubscribe = window.clipper.on('engine:status', update);
    void window.clipper.engineStatus().then(update).catch(() => undefined);
    return unsubscribe;
  }, [checkConnection]);

  async function onStudioSignIn(nextEmail: string, nextPassword: string) {
    const next = await api.login(nextEmail, nextPassword);
    window.setTimeout(() => {
      setAccount(next);
      void refreshWorkspace();
      notify(`Welcome back, ${next.email}`, 'success');
    }, 650);
  }

  async function onStudioPhoneSignIn() {
    const session = await api.getSession();
    if (!session.authenticated || !session.account) throw new Error('Browser session could not be verified');
    setAccount(session.account);
    void refreshWorkspace();
    notify(`Welcome back, ${session.account.email}`, 'success');
  }

  async function onStudioJoin(displayName: string, nextEmail: string, nextPassword: string) {
    await api.register(nextEmail, nextPassword);
    const next = await api.login(nextEmail, nextPassword);
    window.setTimeout(() => {
      setAccount(next);
      void refreshWorkspace();
      notify(displayName ? `Welcome, ${displayName} — ready to clip!` : 'Account created — ready to clip!', 'success');
    }, 650);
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
    setLastProjectId('');
    setOpenMotionProjectId('');
    setOpenMotionClipIndex(0);
    // The next account must not be able to go Back into this one's projects.
    setNav(startHistory());
  }

  useEffect(() => {
    if (toolDraft && view !== toolDraft.view) setToolDraft(null);
  }, [view, toolDraft]);

  useEffect(() => {
    if (sectionOf(view) === 'aiVideo') lastAiVideoMode.current = { view, filmKind: film3DKind };
  }, [view, film3DKind]);

  function closePopovers() {
    setSearchOpen(false);
    setNotificationsOpen(false);
    setSupportOpen(false);
  }

  /** Runs `go` at once, or after the open editor has saved its draft. */
  function leaveEditor(go: () => void) {
    leaveThrough(leaveGuard.current, go);
  }

  /** Opens a page as a new Back step. */
  function openPlace(change: Partial<Place>) {
    closePopovers();
    leaveEditor(() => setNav((current) => pushPlace(current, change)));
  }

  function navigate(nextView: StudioView, nextProducerTab?: ProducerTabId, filmKind?: Place['filmKind']) {
    const safeView: StudioView = nextView === 'stickman' && !nativeStickman ? 'home' : nextView === 'engines' && account?.role !== 'admin' && account?.role !== 'owner' ? 'labs' : nextView;
    openPlace({
      view: safeView,
      ...(nextProducerTab ? { producerTab: nextProducerTab } : {}),
      ...(filmKind ? { filmKind } : {}),
      ...(nextView !== 'editor' && nextView !== 'results' ? { projectId: null, clipIndex: 1 } : {}),
    });
  }

  function openSection(section: SectionId) {
    if (section === 'aiVideo') {
      // Already inside: stay on the current mode rather than reloading it.
      if (sectionOf(view) !== 'aiVideo') navigate(lastAiVideoMode.current.view, undefined, lastAiVideoMode.current.filmKind);
      return;
    }
    navigate(section);
  }

  function stepNav(by: -1 | 1) {
    closePopovers();
    leaveEditor(() => setNav((current) => stepHistory(current, by)));
  }

  /** The editor's own Back: it has already saved its draft. A direct link has no earlier page. */
  function closeEditor() {
    setNav((current) => (canGoBack(current) ? stepHistory(current, -1) : replacePlace(current, { view: 'results', restoreId: undefined, initialTool: undefined })));
  }

  function openProjectResults(projectId: string) {
    setLastProjectId(projectId);
    openPlace({ view: 'results', projectId, clipIndex: 1 });
  }

  function openProjectEditor(projectId: string, clipIndex = 1, initialTool?: 'Effects') {
    setLastProjectId(projectId);
    openPlace({ view: 'editor', projectId, clipIndex, initialTool });
  }

  const stepNavRef = useRef(stepNav);
  stepNavRef.current = stepNav;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      // Alt+Arrow moves the caret by a word in some text fields. The editor sits in a shadow root.
      const target = event.composedPath()[0];
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) return;
      // A dialog above the page (including inside the editor shadow root) owns the keyboard.
      const dialogQuery = 'dialog[open], [role="dialog"], [aria-modal="true"]';
      if (document.querySelector(dialogQuery)) return;
      if (document.querySelector('[data-clipex-workspace="1"]')?.shadowRoot?.querySelector(dialogQuery)) return;
      event.preventDefault();
      stepNavRef.current(event.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!booting) onReady?.();
  }, [booting, onReady]);

  if (booting) return null;

  const offline = health === 'Local engine offline';
  const signInCard = (
    <SoftAuthCard
      overlay
      onBack={desktopApp ? undefined : () => window.location.assign('/')}
      forgotHref={desktopApp ? null : undefined}
      initialMode={signupMode ? 'join' : 'signin'}
      allowJoin={!hostedGpu}
      showProviders={!desktopApp}
      phoneSignIn={!desktopApp && !hostedGpu && !account ? renderPhoneSignIn?.(onStudioPhoneSignIn) : undefined}
      backendStarting={desktopApp && (engineLabel === 'starting' || reconnecting)}
      backendOffline={desktopApp && offline && engineLabel !== 'starting' && !reconnecting}
      onRetryEngine={desktopApp ? () => void checkConnection(true) : undefined}
      onOpenLogs={desktopApp ? () => void window.clipper?.openLogsDir() : undefined}
      onModeChange={(nextMode) => setSignupMode(nextMode === 'join')}
      onSignIn={onStudioSignIn}
      onJoin={onStudioJoin}
    />
  );

  function openGuide(center: Center, trigger: HTMLElement) {
    setGuide({ center, trigger });
    setSupportOpen(false);
  }
  const guideDialog = guide && desktopApp ? <DesktopGuideCenter initial={guide.center}
    returnFocus={guide.trigger} onClose={() => setGuide(null)} /> : null;

  if (desktopApp && !account) {
    return (
      <main className="studio-ui grid min-h-screen place-items-center bg-canvas px-4 py-8">
        {signInCard}
        <button type="button" aria-haspopup="dialog" onClick={e => openGuide('help', e.currentTarget)}
          className="fixed bottom-4 right-4 z-50 rounded-xl border border-white/15 bg-layer-2 px-4 py-2 text-sm text-white">Help center</button>
        {guideDialog}
      </main>
    );
  }

  const isAdmin = account?.role === 'admin' || account?.role === 'owner';
  const isEditor = view === 'editor';
  const labsSubnav = isAdmin ? LABS_SUBNAV : LABS_SUBNAV.filter((item) => item.id !== 'engines');
  const showLabsStrip =
    view === 'openmotion' || view === 'producer' || view === 'gallery' || (isAdmin && view === 'engines');
  const section = sectionOf(view);
  const sectionLabel = PRIMARY_SECTIONS.find((item) => item.id === section)?.label;
  const modes = aiVideoModes(nativeStickman);
  const activeMode = section === 'aiVideo' ? aiVideoModeOf(view, film3DKind) : null;
  const pageTitle = modes.find((mode) => mode.id === activeMode)?.label ?? VIEW_TITLE[view];
  const before = previousPlace(nav);
  const free = isFreeMode(account);
  const showUpgradePill = !free && (account?.plan === 'free' || account?.plan === 'starter');
  const activeEngine = caps?.faster_whisper.available
    ? caps.nvenc.available
      ? 'Whisper · NVENC'
      : 'Whisper ready'
    : caps?.ffmpeg.available
      ? 'FFmpeg ready'
      : 'Engine limited';

  return (
    <div className="studio-ui flex min-h-screen w-full max-w-full overflow-x-clip bg-canvas text-white">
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
        onOpenSection={openSection}
        onOpenQuickTour={() => setQuickTourOpen(true)}
        onOpenGuide={desktopApp ? openGuide : undefined}
        onLogout={onLogout}
        onOpenUpgrade={free ? undefined : () => setUpgradeOpen(true)}
        desktopBridge={desktopBridge}
        nativeStickman={nativeStickman}
      />

      <div
        className={`flex min-w-0 flex-1 flex-col ${
          account || offline ? '' : 'pointer-events-none select-none blur-sm'
        }`}
      >
        {/* Minimal obsidian top bar matching reference video */}
        {!isEditor ? (
          <header className="sticky top-0 z-20 flex min-h-14 min-w-0 items-center justify-between gap-2 bg-canvas/92 px-4 pt-[env(safe-area-inset-top)] sm:gap-2 sm:px-6 backdrop-blur-md border-b border-white/[0.05] lg:border-b-0">
            <div className="flex min-w-0 shrink items-center gap-2 sm:gap-2">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-layer-2 text-zinc-300 hover:bg-layer-3 sm:h-8 sm:w-8 sm:rounded-lg lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div role="group" aria-label="Page history" className="flex shrink-0 items-center rounded-lg border border-white/[0.08] bg-layer-2">
                <button
                  type="button"
                  disabled={!canGoBack(nav)}
                  onClick={() => stepNav(-1)}
                  title={before ? `Back to ${VIEW_TITLE[before.view]} (Alt+Left)` : 'Back'}
                  aria-label={before ? `Back to ${VIEW_TITLE[before.view]}` : 'Back'}
                  className="inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-l-lg px-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-40 disabled:hover:bg-transparent sm:h-8 sm:min-w-8"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">Back</span>
                </button>
                <button
                  type="button"
                  disabled={!canGoForward(nav)}
                  onClick={() => stepNav(1)}
                  title="Forward (Alt+Right)"
                  aria-label="Forward"
                  className="hidden h-8 w-8 place-items-center rounded-r-lg border-l border-white/[0.08] text-zinc-200 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-40 disabled:hover:bg-transparent sm:grid"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                title="Search projects & tools (⌘K)"
                aria-label="Search"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white sm:h-8 sm:w-8 sm:rounded-lg"
              >
                <Search className="h-4 w-4" />
              </button>
              <span aria-live="polite" className="truncate text-sm font-semibold text-white">
                {sectionLabel && sectionLabel !== pageTitle ? (
                  <span className="hidden font-normal text-zinc-400 sm:inline">{sectionLabel} / </span>
                ) : null}
                {pageTitle}
              </span>
            </div>

            {/* Centered Upgrade Pill */}
            {showUpgradePill ? (
              <div className="hidden md:flex items-center gap-2 rounded-lg border border-white/[0.07] bg-layer-2 py-1 pl-3 pr-1.5 text-xs text-zinc-200">
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">
                  Unlock more minutes and higher-resolution exports.
                </span>
                <button
                  type="button"
                  onClick={() => setUpgradeOpen(true)}
                  className="shrink-0 rounded-md bg-layer-3 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-layer-4"
                >
                  Upgrade plan
                </button>
              </div>
            ) : (
              <div />
            )}

            {/* Right Controls */}
            <div data-tap-row className="relative flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void checkConnection(true)}
                disabled={reconnecting}
                aria-label="Refresh Studio"
                title="Refresh & reconnect"
                className="grid h-8 w-8 place-items-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${reconnecting ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                title={theme === 'light' ? 'Dark mode' : 'Light mode'}
                className="grid h-8 w-8 place-items-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>
              <LanguageSwitcher compact />

              <button
                type="button"
                onClick={(event) => {
                  // The popover is 320px wide and 16px from the right edge: grow it from this button.
                  const bell = event.currentTarget.getBoundingClientRect();
                  const right = document.documentElement.clientWidth - 16;
                  setNotificationsOrigin(`calc(100% - ${Math.round(right - bell.left - bell.width / 2)}px) 0`);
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

              {!free ? <>
              <button
                type="button"
                onClick={() => setUpgradeOpen(true)}
                title={account ? `${account.remaining.toLocaleString()} minutes remaining` : 'Credits'}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-white transition-colors hover:bg-white/[0.05]"
              >
                <Zap className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                <span>{account ? account.remaining.toLocaleString() : 0}</span>
              </button>

              <button
                type="button"
                onClick={() => setUpgradeOpen(true)}
                className="rounded-lg border border-white/[0.08] bg-layer-3 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-layer-4 sm:px-4 sm:py-1.5"
              >
                <span className="hidden sm:inline">Add credits</span>
                <span className="sm:hidden">Credits</span>
              </button>
              </> : null}

              {/* Notifications & Engine Status Popover */}
              {notificationsOpen ? (
                <div style={{ transformOrigin: notificationsOrigin }} className="studio-menu fixed right-4 top-14 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/12 bg-layer-1 p-4 shadow-2xl space-y-3">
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

                  {isAdmin ? (
                  <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-layer-2 p-3 text-[11px]">
                    <span className="inline-flex items-center gap-2 text-zinc-200">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          offline ? 'bg-amber-400' : 'bg-orange-400'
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
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      setNotificationsOpen(false);
                      setSearchOpen(true);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-white/[0.07] bg-layer-2 p-3 text-xs text-zinc-300 hover:text-white"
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
            isEditor
              ? 'overflow-y-auto p-2 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:overflow-hidden'
              : 'overflow-y-auto px-4 py-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5 lg:pb-8'
          }`}
        >
          {offline && !bannerDismissed && !isEditor ? (
            <div
              role="status"
              className="mx-auto mb-6 flex max-w-[1160px] items-start justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200"
            >
              <span className="min-w-0 break-words">
                The local CLIPEX engine is unavailable. Reconnect to restart it. You can browse Studio while offline.
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={reconnecting}
                  onClick={() => void checkConnection(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-100 hover:bg-amber-400/25 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${reconnecting ? 'animate-spin' : ''}`} />
                  {reconnecting ? 'Connecting…' : 'Reconnect'}
                </button>
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  className="shrink-0 rounded-full border border-amber-400/30 px-2.5 py-0.5 text-[11px]"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : null}

          {/* AI Video Studio modes */}
          {section === 'aiVideo' ? (
            <nav aria-label="AI Video Studio modes" className="mx-auto mb-6 flex max-w-[1160px] items-center gap-1 overflow-x-auto scrollbar-none rounded-xl border border-white/[0.06] bg-layer-1 p-1">
              {modes.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  title={mode.hint}
                  aria-current={mode.id === activeMode ? 'page' : undefined}
                  onClick={() => navigate(mode.view, undefined, mode.filmKind)}
                  className={`min-h-9 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    mode.id === activeMode ? 'bg-layer-3 text-white' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </nav>
          ) : null}

          {/* Labs Navigation Strip for AI tools */}
          {showLabsStrip ? (
            <div className="mx-auto mb-6 flex max-w-[1160px] items-center gap-2 overflow-x-auto scrollbar-none rounded-xl border border-white/[0.06] bg-layer-1 p-1">
              <span className="hidden sm:inline-flex items-center gap-2 px-2.5 text-[11px] font-medium text-zinc-500 shrink-0">
                <FlaskConical className="h-3.5 w-3.5 text-orange-400" />
                Labs
              </span>
              {labsSubnav.map((item) => {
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
                        ? 'bg-layer-3 text-white'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <Suspense fallback={viewFallback}>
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
              onStartTool={(nextView, text, kind) => {
                setToolDraft({ view: nextView, text, kind });
                navigate(nextView);
              }}
              onOpenUpgrade={free ? undefined : () => setUpgradeOpen(true)}
              onCreated={async (id) => {
                notify(`Project ${shortId(id)} queued for clipping.`, 'success');
                await refreshWorkspace();
                openProjectResults(id);
              }}
            />
          ) : null}

          {view === 'edit' ? (
            <EditHubView
              key={account?.creative_owner_id || account?.email || 'signed-out'}
              projects={projects}
              owner={account?.creative_owner_id}
              offline={offline}
              canImport={!hostedGpu && caps?.features?.film_studio === true}
              onOpenEditor={(projectId, clipIndex) => openProjectEditor(projectId, clipIndex)}
              onImported={() => void refreshWorkspace().catch(() => undefined)}
              onClipLongVideo={() => navigate('home')}
              onNotify={notify}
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
              onOpenUpgrade={free ? undefined : () => setUpgradeOpen(true)}
              onNotify={notify}
            />
          ) : null}

          {view === 'results' && activeProjectId ? (
            <ProjectResults
              projectId={activeProjectId}
              account={account}
              onBack={() => (before?.view === 'projects' ? stepNav(-1) : navigate('projects'))}
              onEditClip={(idx) => openProjectEditor(activeProjectId, idx)}
              onOpenMotion={(pid, clipIdx) => {
                setOpenMotionProjectId(pid);
                setOpenMotionClipIndex(clipIdx);
                navigate('openmotion');
              }}
              onOpenTool={(tab) => navigate('producer', tab)}
              onRefreshPlans={refreshWorkspace}
              onOpenSocials={() => navigate('socials')}
              onNotify={notify}
            />
          ) : null}

          {view === 'editor' && activeProjectId ? (
            <Editor
              projectId={activeProjectId}
              initialClipIndex={editorClipIndex}
              restoreRevision={editorRestoreId}
              initialTool={editorInitialTool}
              caps={caps}
              account={account}
              onBack={closeEditor}
              backLabel={before ? `Back to ${VIEW_TITLE[before.view]}` : undefined}
              onLeaveGuard={setLeaveGuard}
              onNotify={notify}
              onRefreshPlans={refreshWorkspace}
              // The editor saves its draft before calling this, as it does for onBack.
              onOpenSocials={() => setNav((current) => pushPlace(current, { view: 'socials', projectId: null, clipIndex: 1 }))}
            />
          ) : null}

          {view === 'brand' ? <BrandKitView initialSection="templates" onNotify={notify} /> : null}
          {view === 'assets' ? <BrandKitView initialSection="assets" onNotify={notify} /> : null}

          {view === 'effects' ? (
            <section className="mx-auto max-w-4xl rounded-2xl border border-white/10 bg-layer-1 p-6">
              <h2 className="text-xl font-semibold text-white">Effects in your editor</h2>
              <p className="mt-2 text-sm text-zinc-400">Choose a completed project to apply original effects, transitions, filters, sounds and titles directly to its editable timeline.</p>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {projects.filter((project) => project.status === 'complete').map((project) => (
                  <button type="button" key={project.id} onClick={() => openProjectEditor(project.id, 1, 'Effects')}
                    className="rounded-xl border border-white/10 bg-layer-2 p-4 text-left hover:border-teal-400/50">
                    <span className="block font-medium text-white">{project.title || project.query || 'Project ' + shortId(project.id)}</span>
                    <span className="mt-1 block text-xs text-zinc-400">Open editor · Effects</span>
                  </button>
                ))}
              </div>
              {!projects.some((project) => project.status === 'complete') && (
                <button type="button" className="mt-5 rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-black" onClick={() => navigate('home')}>Import a video first</button>
              )}
            </section>
          ) : null}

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

          {view === 'aiSettings' ? (
            <AiSettings
              key={account?.creative_owner_id || account?.email}
              caps={caps}
              desktopMode={Boolean(desktopBridge)}
              onNavigate={navigate}
            />
          ) : null}
          {view === 'socials' ? (
            <SocialAccountsView plans={plans} onNavigate={navigate} onNotify={notify} />
          ) : null}

          {view === 'labs' || (view === 'engines' && !isAdmin) ? (
            <LabsHubView caps={caps} isAdmin={isAdmin} onNavigate={navigate} />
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

          {view === 'film3d' ? (
            <Film3DView
              key={account?.creative_owner_id || account?.email || 'signed-out'}
              owner={account?.creative_owner_id || account?.email || 'signed-out'}
              caps={caps}
              offline={offline}
              nativeCloud={Boolean(desktopBridge)}
              initialScript={toolDraft?.view === 'film3d' ? toolDraft.text : ''}
              initialKind={film3DKind}
              onKindChange={(filmKind) => setNav((current) => replacePlace(current, { filmKind }))}
              onOpenAiSettings={desktopBridge ? () => navigate('aiSettings') : undefined}
              onOpenInEditor={hostedGpu ? undefined : (projectId) => {
                void refreshWorkspace();
                openProjectEditor(projectId, 1);
              }}
              onNotify={notify}
            />
          ) : null}

          {view === 'scene3d' ? <Scene3DView onNotify={notify} /> : null}

          {view === 'stickman' && nativeStickman ? (
            <StickmanCreatorView key={account?.creative_owner_id || account?.email || 'signed-out'} offline={offline} />
          ) : null}

          {view === 'faceless' ? (
            <FacelessView
              key={account?.email || 'signed-out'}
              nativeCloud={Boolean(desktopBridge)}
              offline={offline}
              initialScript={toolDraft?.view === 'faceless' && toolDraft.kind !== 'brief' ? toolDraft.text : ''}
              initialBrief={toolDraft?.view === 'faceless' && toolDraft.kind === 'brief' ? toolDraft.text : ''}
              onNotify={notify}
            />
          ) : null}

          {view === 'videogen' ? (
            <VideoGenView
              key={account?.email || 'signed-out'}
              offline={offline}
              hostedGpu={hostedGpu}
              nativeCloud={Boolean(desktopBridge)}
              initialPrompt={toolDraft?.view === 'videogen' ? toolDraft.text : ''}
              onOpenAiSettings={desktopBridge ? () => navigate('aiSettings') : undefined}
              onOpenInEditor={(projectId) => {
                void refreshWorkspace();
                openProjectEditor(projectId, 1);
              }}
              onNotify={notify}
            />
          ) : null}

          {view === 'openmotion' ? (
            <OpenMotionView
              key={account?.email || 'signed-out'}
              projects={projects}
              offline={offline}
              initialProjectId={openMotionProjectId || lastProjectId}
              initialClipIndex={openMotionClipIndex}
              onNotify={notify}
            />
          ) : null}

          {view === 'tools' ? <AllToolsView caps={caps} onNavigate={navigate} /> : null}
          {view === 'voice' ? (
            <VoiceStudioView
              key={account?.email || 'signed-out'}
              caps={caps}
              offline={offline}
              initialText={toolDraft?.view === 'voice' ? toolDraft.text : ''}
              onNotify={notify}
            />
          ) : null}
          {view === 'cutout' ? <CutoutView caps={caps} offline={offline} hostedGpu={hostedGpu} website={!desktopApp} onNotify={notify} /> : null}
          {view === 'trends' ? (
            <TrendsView
              caps={caps}
              offline={offline}
              website={!desktopApp}
              initialTopic={toolDraft?.view === 'trends' ? toolDraft.text : ''}
              onMakeVideo={(text) => {
                setToolDraft({ view: 'faceless', text, kind: 'brief' });
                navigate('faceless');
              }}
              onClipUrl={(url) => {
                setLaunchUrl(url);
                navigate('home');
              }}
              onNotify={notify}
            />
          ) : null}
          {view === 'videotools' ? (
            <VideoToolsView caps={caps} offline={offline} website={!desktopApp} onOpenCutout={() => navigate('cutout')} onNotify={notify} />
          ) : null}
          {view === 'teams' ? <TeamsView offline={offline} /> : null}
          {view === 'creative' ? <CreativeStudioView key={account?.creative_owner_id || account?.email || 'guest-session'} owner={account?.creative_owner_id} onOpenClip={openProjectEditor} onNotify={notify} /> : null}
          {view === 'gallery' ? <GalleryView projects={projects} offline={offline} onNotify={notify} onOpenClip={openProjectEditor} /> : null}
          {view === 'api' ? <DeveloperApiView offline={offline} /> : null}
          {view === 'engines' && isAdmin ? (
            <EnginesView
              caps={caps}
              onRefresh={async () => {
                setCaps(await api.getCapabilities(true));
                notify('Engine status refreshed.', 'info');
              }}
            />
          ) : null}
          </Suspense>
        </main>
      </div>

      {/* Sticky Mobile Bottom Tab Bar (iPhone / Android full parity) */}
      {!isEditor && (account || offline) ? (
        <nav
          aria-label="Mobile Studio Navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.09] bg-canvas/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 px-1 py-1">
            {(
              [
                { id: 'home', label: 'Home', icon: Home, active: view === 'home', action: () => navigate('home') },
                { id: 'edit', label: 'Edit', icon: Scissors, active: section === 'edit', action: () => navigate('edit') },
                { id: 'projects', label: 'Projects', icon: FolderKanban, active: section === 'projects', action: () => navigate('projects') },
                { id: 'aiVideo', label: 'AI Video', icon: Clapperboard, active: section === 'aiVideo', action: () => openSection('aiVideo') },
                { id: 'more', label: 'More', icon: MoreHorizontal, active: mobileMenuOpen, action: () => setMobileMenuOpen(true) },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.action}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10.5px] font-medium transition-colors ${
                    item.active ? 'text-sky-300' : 'text-zinc-400 active:text-white'
                  }`}
                >
                  <span className={`grid h-7 w-10 place-items-center rounded-full transition-colors ${item.active ? 'bg-gradient-to-r from-sky-500/20 via-violet-500/20 to-orange-500/20 text-sky-300' : ''}`}>
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      ) : null}

      {guideDialog}
      {/* Floating Bottom-Right Help / Support Button */}
      {!isEditor ? (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 lg:bottom-5 lg:right-5">
          {supportOpen ? (
            <div className="studio-menu mb-3 w-64 origin-[calc(100%-22px)_calc(100%+34px)] rounded-2xl border border-white/12 bg-layer-1 p-4 shadow-2xl space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-white">CLIPEX Help</p>
                <button
                  type="button"
                  onClick={() => setSupportOpen(false)}
                  className="rounded p-0.5 text-zinc-400 hover:text-white"
                  aria-label="Close help menu"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <StudioGuideLink
                center="help" onOpen={desktopApp ? (center, el) => openGuide(center, supportTrigger.current || el) : undefined}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <HelpCircle className="h-3.5 w-3.5 text-zinc-400" /> Help center
              </StudioGuideLink>
              <StudioGuideLink
                center="learning" onOpen={desktopApp ? (center, el) => openGuide(center, supportTrigger.current || el) : undefined}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <BookOpen className="h-3.5 w-3.5 text-zinc-400" /> Learning center
              </StudioGuideLink>
              {isAdmin ? (
              <button
                type="button"
                onClick={() => navigate('engines')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <Activity className="h-3.5 w-3.5 text-zinc-400" /> Check local engines
              </button>
              ) : null}
              <button
                type="button"
                onClick={() => navigate('labs')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                <Sparkles className="h-3.5 w-3.5 text-orange-400" /> Explore CLIPEX Labs
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setNotificationsOpen(false);
              setSupportOpen((v) => !v);
            }}
            ref={supportTrigger}
            aria-label="Help and support"
            className="ml-auto grid h-11 w-11 place-items-center rounded-full border border-white/12 bg-layer-2 text-zinc-200 shadow-xl transition-colors hover:bg-layer-4 hover:text-white"
          >
            <Headphones className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Sign In / Create Account Overlay */}
      {!account && !offline ? (
        <div className="studio-overlay fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 px-4 py-8 backdrop-blur-md">
          <div className="fixed right-4 top-4 z-[60]">
            <LanguageSwitcher compact />
          </div>
          {signInCard}
        </div>
      ) : null}

      <UpgradeResolutionModal
        open={upgradeOpen && !free}
        freeMode={free}
        resolution={null}
        currentPlan={account?.plan}
        upgradeUrl="/pricing"
        onClose={() => setUpgradeOpen(false)}
      />

      {quickTourOpen ? (
        <QuickTourModal
          onClose={() => setQuickTourOpen(false)}
          onNavigate={(destination) => {
            setQuickTourOpen(false);
            navigate(destination);
          }}
        />
      ) : null}

      <CommandSearchModal
        open={searchOpen}
        projects={projects}
        offline={offline}
        isAdmin={isAdmin}
        onClose={() => setSearchOpen(false)}
        onOpenProject={openProjectResults}
        onNavigate={(targetView, nextTab) => navigate(targetView as StudioView, nextTab)}
      />

      <ToastBar toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
