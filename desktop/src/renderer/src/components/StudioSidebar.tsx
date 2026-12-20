import { useEffect, useState } from 'react';
import {
  Activity,
  CalendarDays,
  ChevronDown,
  CreditCard,
  FolderOpen,
  Home,
  KeyRound,
  Languages,
  LayoutGrid,
  Library,
  LogOut,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import * as api from '../lib/api';
import type { Account, TeamItem } from '../lib/types';

export type StudioView =
  | 'home'
  | 'projects'
  | 'results'
  | 'editor'
  | 'brand'
  | 'assets'
  | 'calendar'
  | 'producer'
  | 'videogen'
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
  desktopBridge?: {
    openDataDir: () => Promise<unknown>;
    openLogsDir: () => Promise<unknown>;
    restartEngine: () => Promise<unknown>;
  };
}

export function StudioSidebar({
  activeView,
  activeProducerTab,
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
  desktopBridge,
}: StudioSidebarProps) {
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string>('personal');
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    if (!account || offline) return;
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
  }, [account, offline]);

  const workspaceName =
    workspaceId === 'personal'
      ? 'Personal Studio'
      : teams.find((t) => t.id === workspaceId)?.name || 'Personal Studio';

  const sections: Array<{ heading: string; items: NavItem[] }> = [
    {
      heading: 'Workspace',
      items: [
        { id: 'home', label: 'Home', icon: Home, targetView: 'home' },
        { id: 'projects', label: 'All Projects', icon: FolderOpen, targetView: 'projects', badge: projectsCount || undefined },
        { id: 'brand', label: 'Brand Templates', icon: Palette, targetView: 'brand' },
        { id: 'calendar', label: 'Calendar', icon: CalendarDays, targetView: 'calendar', badge: plansCount || undefined },
        { id: 'assets', label: 'Asset Library', icon: Library, targetView: 'assets' },
      ],
    },
    {
      heading: 'AI Tools',
      items: [
        { id: 'videogen', label: 'AI Video Gen', icon: Sparkles, targetView: 'videogen' },
        { id: 'producer', label: 'AI Producer', icon: Wand2, targetView: 'producer', producerTab: 'produce' },
        { id: 'clipanything', label: 'ClipAnything', icon: Search, targetView: 'producer', producerTab: 'search' },
        { id: 'dubbing', label: 'AI Dubbing', icon: Languages, targetView: 'producer', producerTab: 'dubbing' },
        { id: 'gallery', label: 'Inspiration', icon: LayoutGrid, targetView: 'gallery' },
      ],
    },
    {
      heading: 'System',
      items: [
        { id: 'teams', label: 'Teams', icon: Users, targetView: 'teams' },
        { id: 'api', label: 'API & Webhooks', icon: KeyRound, targetView: 'api' },
        { id: 'engines', label: 'Local Engines', icon: Activity, targetView: 'engines' },
      ],
    },
  ];

  function isItemActive(item: NavItem): boolean {
    if (item.id === 'projects') {
      return activeView === 'projects' || activeView === 'results' || activeView === 'editor';
    }
    if (item.targetView === 'producer') {
      if (activeView !== 'producer') return false;
      if (item.id === 'clipanything') return activeProducerTab === 'search';
      if (item.id === 'dubbing') return activeProducerTab === 'dubbing';
      return activeProducerTab !== 'search' && activeProducerTab !== 'dubbing';
    }
    return activeView === item.targetView;
  }

  const allowance = account?.allowance && account.allowance > 0 ? account.allowance : 0;
  const remaining = account?.remaining ?? 0;
  const pct = allowance > 0 ? Math.max(4, Math.min(100, Math.round((remaining / allowance) * 100))) : 0;

  const sidebarContent = (isMobile: boolean) => {
    const showFull = isMobile || !collapsed;
    return (
      <div className="flex h-full flex-col bg-[#111115]">
        {/* Brand Header */}
        <div className={`flex h-14 items-center border-b border-white/[0.06] ${showFull ? 'justify-between px-4' : 'justify-center px-2'}`}>
          <button
            type="button"
            onClick={() => {
              onNavigate('home');
              if (isMobile) onCloseMobile();
            }}
            className="flex min-w-0 items-center gap-2 focus:outline-none"
            title="CLIPPER Studio"
          >
            {showFull ? (
              <img src="/brand/clipper-lockup.png" alt="CLIPPER" className="h-6 w-auto" />
            ) : (
              <img src="/brand/clipper-mark.png" alt="CLIPPER" className="h-7 w-7" />
            )}
          </button>
          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          ) : showFull ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Workspace Switcher */}
        {showFull ? (
          <div className="relative px-3 pt-3 pb-2">
            <button
              type="button"
              onClick={() => setWsMenuOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-left transition-colors hover:border-white/15 hover:bg-white/[0.06]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-[10px] font-bold text-white">
                  {workspaceName.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-100">{workspaceName}</p>
                  <p className="truncate font-mono text-[10px] text-zinc-500">
                    {account ? `${account.plan} plan` : offline ? 'Offline browse' : 'Local Studio'}
                  </p>
                </div>
              </div>
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform ${wsMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {wsMenuOpen ? (
              <div className="absolute left-3 right-3 top-[60px] z-30 rounded-xl border border-white/12 bg-[#1a1a22] p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceId('personal');
                    setWsMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                    workspaceId === 'personal' ? 'bg-violet-500/20 text-white' : 'text-zinc-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <span>Personal Studio</span>
                  {workspaceId === 'personal' ? <span className="h-1.5 w-1.5 rounded-full bg-lime-400" /> : null}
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
                      workspaceId === team.id ? 'bg-violet-500/20 text-white' : 'text-zinc-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="truncate">{team.name}</span>
                    {workspaceId === team.id ? <span className="h-1.5 w-1.5 rounded-full bg-lime-400" /> : null}
                  </button>
                ))}
                <div className="my-1 border-t border-white/[0.06]" />
                <button
                  type="button"
                  onClick={() => {
                    setWsMenuOpen(false);
                    onNavigate('teams');
                    if (isMobile) onCloseMobile();
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 text-left text-[11px] text-violet-300 hover:bg-white/[0.06]"
                >
                  Manage teams &amp; roles →
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex justify-center pt-2.5 pb-1">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="grid h-9 w-9 place-items-center rounded-xl text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Navigation Sections */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4">
          {sections.map((section) => (
            <div key={section.heading} className="space-y-1">
              {showFull ? (
                <p className="px-2.5 pb-0.5 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                  {section.heading}
                </p>
              ) : null}
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => {
                      onNavigate(item.targetView, item.producerTab);
                      if (isMobile) onCloseMobile();
                    }}
                    className={`group flex w-full items-center rounded-xl transition-all ${
                      showFull ? 'justify-between gap-2.5 px-2.5 py-2' : 'justify-center p-2.5'
                    } ${
                      active
                        ? 'bg-gradient-to-r from-violet-500/20 to-violet-500/10 text-white shadow-[inset_0_0_0_1px_rgba(139,92,246,0.35)]'
                        : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-violet-300' : 'text-zinc-400 group-hover:text-zinc-200'
                        }`}
                      />
                      {showFull ? <span className="truncate text-[13px] font-medium">{item.label}</span> : null}
                    </span>
                    {showFull && item.badge ? (
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                          active ? 'bg-violet-500/30 text-violet-100' : 'bg-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Credits Card + Account */}
        <div className="border-t border-white/[0.06] p-2.5 space-y-2 relative">
          {showFull && account ? (
            <div className="rounded-xl border border-white/[0.08] bg-gradient-to-br from-[#191624] to-[#131318] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2 py-0.5 font-mono text-[10px] uppercase text-violet-200">
                  {account.plan}
                </span>
                <span className="font-mono text-[10px] text-lime-300">{remaining}m left</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-lime-400 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-500">
                  {remaining}/{allowance || remaining} min
                </span>
                <a
                  href="/account/billing"
                  className="font-medium text-violet-300 hover:text-violet-200 hover:underline"
                >
                  Billing
                </a>
              </div>
            </div>
          ) : !showFull && account ? (
            <a
              href="/account/billing"
              title={`${remaining} min remaining (${account.plan})`}
              className="mx-auto grid h-10 w-10 place-items-center rounded-xl border border-white/[0.08] bg-violet-500/10 text-violet-300 hover:bg-violet-500/20"
            >
              <CreditCard className="h-4 w-4" />
            </a>
          ) : null}

          <button
            type="button"
            title="Account"
            onClick={() => setAccountOpen((v) => !v)}
            className={`flex w-full items-center rounded-xl p-2 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white ${
              showFull ? 'justify-between gap-2' : 'justify-center'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] font-mono text-[11px] font-semibold text-white">
                {account ? account.email.slice(0, 1).toUpperCase() : '?'}
              </span>
              {showFull ? (
                <span className="truncate text-xs text-zinc-200">
                  {account ? account.email : 'Signed out'}
                </span>
              ) : null}
            </span>
            {showFull ? <Settings2 className="h-3.5 w-3.5 shrink-0 text-zinc-500" /> : null}
          </button>

          {accountOpen && account ? (
            <div
              className={`absolute bottom-14 z-40 w-64 rounded-2xl border border-white/12 bg-[#1a1a22] p-3 shadow-2xl space-y-2 ${
                showFull ? 'left-3' : 'left-16'
              }`}
            >
              <div>
                <p className="truncate text-sm font-medium text-white">{account.email}</p>
                <p className="text-xs text-zinc-400">
                  {account.remaining} minutes remaining · {account.plan}
                </p>
              </div>
              <div className="border-t border-white/[0.08] pt-2 space-y-1">
                <a
                  href="/account/billing"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
                >
                  <CreditCard className="h-3.5 w-3.5 text-violet-300" /> Manage plan &amp; billing
                </a>
                {desktopBridge ? (
                  <>
                    <button
                      type="button"
                      className="w-full rounded-lg px-2 py-1.5 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
                      onClick={() => void desktopBridge.openDataDir()}
                    >
                      Open data folder
                    </button>
                    <button
                      type="button"
                      className="w-full rounded-lg px-2 py-1.5 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
                      onClick={() => void desktopBridge.openLogsDir()}
                    >
                      Open logs folder
                    </button>
                    <button
                      type="button"
                      className="w-full rounded-lg px-2 py-1.5 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
                      onClick={() => void desktopBridge.restartEngine()}
                    >
                      Restart local engine
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    void onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-rose-300 hover:bg-rose-500/10"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop rail */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-white/[0.07] transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="relative z-10 h-full w-[260px] max-w-[85vw] border-r border-white/10 shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
