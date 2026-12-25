import { useEffect, useState } from 'react';
import {
  ArrowLeftToLine,
  BarChart2,
  BookOpen,
  CalendarDays,
  ChevronDown,
  Clapperboard,
  CreditCard,
  Crown,
  Download,
  FlaskConical,
  FolderOpen,
  HelpCircle,
  Home,
  Layers,
  Library,
  Link2,
  LogOut,
  PanelLeftOpen,
  Plug,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import * as api from '../lib/api';
import { DesktopUpdatePanel } from './DesktopUpdatePanel';
import type { Account, TeamItem } from '../lib/types';

export type StudioView =
  | 'home'
  | 'projects'
  | 'results'
  | 'editor'
  | 'brand'
  | 'assets'
  | 'calendar'
  | 'analytics'
  | 'socials'
  | 'labs'
  | 'producer'
  | 'videogen'
  | 'faceless'
  | 'openmotion'
  | 'teams'
  | 'gallery'
  | 'api'
  | 'engines';

export type ProducerTabId = 'produce' | 'comments' | 'thumbnails' | 'captions' | 'dubbing' | 'search';

interface NavItem {
  id: string;
  label: string;
  icon: typeof Home;
  targetView: StudioView;
  producerTab?: ProducerTabId;
  badge?: number;
  crown?: boolean;
  dot?: boolean;
}

export interface StudioSidebarProps {
  activeView: StudioView;
  activeProducerTab: ProducerTabId;
  account: Account | null;
  offline: boolean;
  projectsCount: number;
  plansCount: number;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNavigate: (view: StudioView, producerTab?: ProducerTabId) => void;
  onLogout: () => Promise<void>;
  onOpenUpgrade?: () => void;
  desktopBridge?: {
    openDataDir: () => Promise<unknown>;
    openLogsDir: () => Promise<unknown>;
    restartEngine: () => Promise<unknown>;
  };
}

export function StudioSidebar({
  activeView,
  account,
  offline,
  projectsCount,
  plansCount,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  onLogout,
  onOpenUpgrade,
  desktopBridge,
}: StudioSidebarProps) {
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string>('personal');
  const [wsMenuOpen, setWsMenuOpen] = useState(false);

  const accountEmail = account?.email ?? '';
  useEffect(() => {
    if (!accountEmail || offline) return;
    let cancelled = false;
    void api
      .listTeams()
      .then((list) => {
        if (!cancelled) setTeams(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [accountEmail, offline]);

  const workspaceLabel =
    workspaceId === 'personal'
      ? account
        ? account.email.split('@')[0] || account.email
        : 'Local Studio'
      : teams.find((t) => t.id === workspaceId)?.name || 'Workspace';

  const planText = account
    ? account.plan.charAt(0).toUpperCase() + account.plan.slice(1).toLowerCase()
    : offline
      ? 'Offline'
      : 'Free';

  const teamCount = workspaceId === 'personal' ? teams.length : 1;

  const sections: Array<{ heading: string; items: NavItem[] }> = [
    {
      heading: 'Create',
      items: [
        { id: 'home', label: 'Home', icon: Home, targetView: 'home' },
        { id: 'projects', label: 'My projects', icon: FolderOpen, targetView: 'projects', badge: projectsCount || undefined },
        { id: 'faceless', label: 'Faceless video', icon: Clapperboard, targetView: 'faceless' },
        { id: 'brand', label: 'Brand kit', icon: Layers, targetView: 'brand', crown: true, dot: true },
        { id: 'assets', label: 'Asset library', icon: Library, targetView: 'assets' },
      ],
    },
    {
      heading: 'Post',
      items: [
        { id: 'calendar', label: 'Calendar', icon: CalendarDays, targetView: 'calendar', badge: plansCount || undefined },
        { id: 'analytics', label: 'Analytics', icon: BarChart2, targetView: 'analytics' },
        { id: 'socials', label: 'Social accounts', icon: Link2, targetView: 'socials' },
      ],
    },
  ];

  function isItemActive(targetView: StudioView): boolean {
    if (targetView === 'projects') {
      return activeView === 'projects' || activeView === 'results' || activeView === 'editor';
    }
    if (targetView === 'labs') {
      return (
        activeView === 'labs' ||
        activeView === 'videogen' ||
        activeView === 'openmotion' ||
        activeView === 'producer' ||
        activeView === 'gallery' ||
        activeView === 'engines'
      );
    }
    return activeView === targetView;
  }

  const sidebarContent = (isMobile: boolean) => {
    const showFull = isMobile || !collapsed;
    return (
      <div className="flex h-full flex-col bg-[#1c1f24]">
        {/* Brand Header */}
        <div className={`flex h-14 items-center ${showFull ? 'justify-between px-4' : 'justify-center px-2'}`}>
          <button
            type="button"
            onClick={() => {
              onNavigate('home');
              if (isMobile) onCloseMobile();
            }}
            className="flex min-w-0 items-center gap-2 focus:outline-none"
            title="CLIPEX Studio"
          >
            <img src="/brand/clipper-mark.png" alt="CLIPEX" className="h-7 w-7 shrink-0" />
            {showFull ? (
              <span className="truncate text-[15px] font-bold tracking-tight text-white">CLIPEX</span>
            ) : null}
          </button>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-[#262a31] text-zinc-400 hover:bg-[#30343c] hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          ) : showFull ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-[#262a31] text-zinc-400 transition-colors hover:bg-[#30343c] hover:text-white"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <ArrowLeftToLine className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Collapsed expand control */}
        {!showFull ? (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="grid h-9 w-9 place-items-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Compact Account / Workspace Card */}
        {showFull ? (
          <div className="relative px-3 pt-1">
            <button
              type="button"
              onClick={() => setWsMenuOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#262a31] p-3 text-left transition-colors hover:border-white/15 hover:bg-[#262a31]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <div className="relative shrink-0">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-[#3a3f48] text-xs font-semibold text-white">
                    {workspaceLabel.slice(0, 1).toUpperCase()}
                  </span>
                  {offline ? (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#262a31] bg-red-500" />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-white leading-tight">{workspaceLabel}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                      <Users className="h-3 w-3" /> {teamCount}
                    </span>
                    <span className="rounded bg-white/[0.09] px-1.5 py-0.5 text-[10px] font-medium leading-none text-zinc-200">
                      {planText}
                    </span>
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform ${wsMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {wsMenuOpen ? (
              <div className="studio-menu absolute left-3 right-3 top-[66px] z-40 origin-top rounded-2xl border border-white/12 bg-[#262a31] p-2 shadow-2xl space-y-1">
                {account ? (
                  <div className="px-2.5 py-1.5 border-b border-white/[0.06]">
                    <p className="truncate text-xs font-medium text-white">{account.email}</p>
                    <p className="text-[11px] text-zinc-400">
                      {account.remaining.toLocaleString()} min left · {planText}
                    </p>
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceId('personal');
                    setWsMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                    workspaceId === 'personal' ? 'bg-[#3a3f48] text-white' : 'text-zinc-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <span>Personal Studio</span>
                  {workspaceId === 'personal' ? <span className="h-1.5 w-1.5 rounded-full bg-orange-400" /> : null}
                </button>

                {teams.map((team) => (
                  <button
                    key={team.id}
                    type="button"
                    onClick={() => {
                      setWorkspaceId(team.id);
                      setWsMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                      workspaceId === team.id ? 'bg-[#3a3f48] text-white' : 'text-zinc-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="truncate">{team.name}</span>
                    {workspaceId === team.id ? <span className="h-1.5 w-1.5 rounded-full bg-orange-400" /> : null}
                  </button>
                ))}

                <div className="border-t border-white/[0.06] pt-1 space-y-0.5">
                  {onOpenUpgrade ? (
                    <button
                      type="button"
                      onClick={() => {
                        setWsMenuOpen(false);
                        onOpenUpgrade();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-amber-300 hover:bg-white/[0.05]"
                    >
                      <Crown className="h-3.5 w-3.5" /> Upgrade plan
                    </button>
                  ) : null}
                  <a
                    href="/account/billing"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.05]"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-zinc-400" /> Manage billing
                  </a>
                  {desktopBridge ? (
                    <>
                      <button
                        type="button"
                        className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-300 hover:bg-white/[0.05]"
                        onClick={() => {
                          setWsMenuOpen(false);
                          void desktopBridge.openDataDir();
                        }}
                      >
                        Open data folder
                      </button>
                      <button
                        type="button"
                        className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-300 hover:bg-white/[0.05]"
                        onClick={() => {
                          setWsMenuOpen(false);
                          void desktopBridge.openLogsDir();
                        }}
                      >
                        Open logs folder
                      </button>
                      <button
                        type="button"
                        className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-300 hover:bg-white/[0.05]"
                        onClick={() => {
                          setWsMenuOpen(false);
                          void desktopBridge.restartEngine();
                        }}
                      >
                        Restart local engine
                      </button>
                    </>
                  ) : null}
                  {account ? (
                    <button
                      type="button"
                      onClick={() => {
                        setWsMenuOpen(false);
                        void onLogout();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-rose-300 hover:bg-rose-500/10"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign out
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Invite members button */}
            <button
              type="button"
              onClick={() => {
                onNavigate('teams');
                if (isMobile) onCloseMobile();
              }}
              className={`mt-2 flex w-full items-center gap-2 rounded-xl border border-white/[0.08] px-3 py-2 text-[13px] font-medium transition-colors ${
                activeView === 'teams'
                  ? 'bg-[#30343c] text-white'
                  : 'text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              <UserPlus className="h-4 w-4 shrink-0 text-zinc-300" />
              <span className="truncate">Invite members</span>
              <Crown className="ml-auto h-3.5 w-3.5 shrink-0 text-amber-400" />
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 px-2">
            <button
              type="button"
              onClick={() => setWsMenuOpen((v) => !v)}
              title={workspaceLabel}
              className="grid h-9 w-9 place-items-center rounded-full bg-[#3a3f48] text-xs font-semibold text-white hover:bg-[#3a3f48]"
            >
              {workspaceLabel.slice(0, 1).toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('teams')}
              title="Invite members"
              className="grid h-9 w-9 place-items-center rounded-lg border border-white/[0.08] text-zinc-300 hover:bg-white/[0.05] hover:text-white"
            >
              <UserPlus className="h-4 w-4" />
            </button>
            {wsMenuOpen && account ? (
              <div className="studio-menu absolute left-16 top-20 z-40 w-56 origin-top-left rounded-2xl border border-white/12 bg-[#262a31] p-2 shadow-2xl space-y-1">
                <p className="truncate px-2 py-1 text-xs font-medium text-white">{account.email}</p>
                <a
                  href="/account/billing"
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.05]"
                >
                  <CreditCard className="h-3.5 w-3.5 text-zinc-400" /> Billing
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setWsMenuOpen(false);
                    void onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-rose-300 hover:bg-rose-500/10"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </div>
            ) : null}
          </div>
        )}

        {/* Primary Navigation Sections */}
        <nav className="mt-4 flex-1 space-y-6 overflow-y-auto px-2.5">
          {sections.map((section) => (
            <div key={section.heading} className="space-y-0.5">
              {showFull ? (
                <p className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500">{section.heading}</p>
              ) : null}
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item.targetView);
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => {
                      onNavigate(item.targetView, item.producerTab);
                      if (isMobile) onCloseMobile();
                    }}
                    className={`flex w-full items-center rounded-lg transition-colors ${
                      showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
                    } ${
                      active
                        ? 'bg-[#30343c] font-medium text-white'
                        : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                    }`}
                  >
                    <span className="relative shrink-0">
                      <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-zinc-400'}`} />
                      {item.dot && !active ? (
                        <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-red-500" />
                      ) : null}
                    </span>
                    {showFull ? (
                      <>
                        <span className="truncate text-[13px]">{item.label}</span>
                        {item.crown ? (
                          <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        ) : null}
                        {item.badge ? (
                          <span className="ml-auto shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                            {item.badge}
                          </span>
                        ) : null}
                      </>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Pinned Bottom Utility Links */}
        <div className="mt-auto space-y-0.5 border-t border-white/[0.05] px-2.5 py-3">
          {desktopBridge ? (showFull ? <DesktopUpdatePanel /> : (
            <button type="button" onClick={onToggleCollapse} title="Software updates" aria-label="Expand software update controls" className="grid w-full place-items-center rounded-lg p-2.5 text-zinc-400 hover:bg-white/[0.05] hover:text-white">
              <Download className="h-4 w-4" />
            </button>
          )) : null}
          <button
            type="button"
            title="CLIPEX Labs"
            onClick={() => {
              onNavigate('labs');
              if (isMobile) onCloseMobile();
            }}
            className={`flex w-full items-center rounded-lg transition-colors ${
              showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
            } ${
              isItemActive('labs')
                ? 'bg-[#30343c] font-medium text-white'
                : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
            }`}
          >
            <FlaskConical className={`h-4 w-4 shrink-0 ${isItemActive('labs') ? 'text-white' : 'text-zinc-400'}`} />
            {showFull ? <span className="truncate text-[13px]">CLIPEX Labs</span> : null}
          </button>

          <button
            type="button"
            title="MCP & API"
            onClick={() => {
              onNavigate('api');
              if (isMobile) onCloseMobile();
            }}
            className={`flex w-full items-center rounded-lg transition-colors ${
              showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
            } ${
              activeView === 'api'
                ? 'bg-[#30343c] font-medium text-white'
                : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
            }`}
          >
            <Plug className={`h-4 w-4 shrink-0 ${activeView === 'api' ? 'text-white' : 'text-zinc-400'}`} />
            {showFull ? (
              <>
                <span className="truncate text-[13px]">MCP &amp; API</span>
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              </>
            ) : null}
          </button>

          <a
            href="/resources/learning-center"
            title="Learning center"
            className={`flex w-full items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-zinc-100 ${
              showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
            }`}
          >
            <BookOpen className="h-4 w-4 shrink-0" />
            {showFull ? <span className="truncate text-[13px]">Learning center</span> : null}
          </a>

          <a
            href="/resources/help-center"
            title="Help center"
            className={`flex w-full items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-zinc-100 ${
              showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
            }`}
          >
            <HelpCircle className="h-4 w-4 shrink-0" />
            {showFull ? <span className="truncate text-[13px]">Help center</span> : null}
          </a>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop rail */}
      <aside
        className={`relative hidden lg:block shrink-0 border-r border-white/[0.06] transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[224px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="studio-overlay fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="studio-drawer relative z-10 h-full w-[268px] max-w-[85vw] border-r border-white/10 bg-[#1c1f24] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
