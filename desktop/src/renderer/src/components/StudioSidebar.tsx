import { isFreeMode } from '../lib/freeMode';
import { useEffect, useState } from 'react';
import {
  PanelLeftClose,
  Box,
  Ellipsis,
  Palette,
  Scissors,
  PersonStanding,
  SlidersHorizontal,
  Captions,
  Eraser,
  MonitorPlay,
  TrendingUp,
  Film,
  Languages,
  LayoutGrid,
  Mic,
  Plus,
  Sparkles,
  ImageIcon,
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
  Compass,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import * as api from '../lib/api';
import { PRIMARY_SECTIONS, sectionOf, type SectionId } from '../lib/studioNav';
import type { Center } from '../lib/studioGuides';
import { StudioGuideLink } from './StudioGuideLink';
import { DesktopUpdatePanel } from './DesktopUpdatePanel';
import type { Account, TeamItem } from '../lib/types';

export type StudioView =
  | 'home'
  | 'edit'
  | 'projects'
  | 'results'
  | 'editor'
  | 'brand'
  | 'assets'
  | 'effects'
  | 'calendar'
  | 'aiSettings'
  | 'analytics'
  | 'socials'
  | 'labs'
  | 'producer'
  | 'videogen'
  | 'faceless'
  | 'stickman'
  | 'openmotion'
  | 'teams'
  | 'gallery'
  | 'api'
  | 'engines'
  | 'tools'
  | 'creative'
  | 'voice'
  | 'cutout'
  | 'videotools'
  | 'trends'
  | 'scene3d'
  | 'film3d';

export type ProducerTabId = 'produce' | 'comments' | 'thumbnails' | 'captions' | 'dubbing' | 'search';

const SECTION_ICON: Record<SectionId, typeof Home> = {
  home: Home,
  edit: Scissors,
  projects: FolderOpen,
  tools: LayoutGrid,
  creative: Layers,
  aiVideo: Clapperboard,
  brand: Palette,
};

const CREATE_MENU: Array<{
  heading: string;
  items: Array<{ label: string; icon: typeof Plus; view: StudioView; tab?: ProducerTabId }>;
}> = [
  {
    heading: 'Make',
    items: [
      { label: 'Edit a video', icon: Scissors, view: 'edit' },
      { label: 'Shorts from a long video', icon: Film, view: 'home' },
      { label: 'Faceless video', icon: Clapperboard, view: 'faceless' },
      { label: 'Stickman Creator', icon: Film, view: 'stickman' },
      { label: 'AI video', icon: Sparkles, view: 'videogen' },
      { label: '3D films', icon: PersonStanding, view: 'film3d' },
      { label: '3D scene', icon: Box, view: 'scene3d' },
      { label: 'Voiceover', icon: Mic, view: 'voice' },
    ],
  },
  {
    heading: 'Quick tools',
    items: [
      { label: 'Auto captions', icon: Captions, view: 'producer', tab: 'captions' },
      { label: 'Video dubbing', icon: Languages, view: 'producer', tab: 'dubbing' },
      { label: 'Remove background', icon: Eraser, view: 'cutout' },
      { label: 'Video tools', icon: MonitorPlay, view: 'videotools' },
      { label: 'Thumbnails', icon: ImageIcon, view: 'producer', tab: 'thumbnails' },
      { label: 'All tools', icon: LayoutGrid, view: 'tools' },
    ],
  },
];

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
  onOpenSection: (section: SectionId) => void;
  onOpenQuickTour: () => void;
  onOpenGuide?: (center: Center, trigger: HTMLElement) => void;
  onLogout: () => Promise<void>;
  onOpenUpgrade?: () => void;
  nativeStickman?: boolean;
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
  onOpenSection,
  onOpenQuickTour,
  onOpenGuide,
  onLogout,
  onOpenUpgrade,
  desktopBridge,
  nativeStickman = false,
}: StudioSidebarProps) {
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string>('personal');
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!createOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCreateOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [createOpen]);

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

  const free = isFreeMode(account);
  const planText = free ? (offline ? 'Offline' : 'Free') : account
    ? account.plan.charAt(0).toUpperCase() + account.plan.slice(1).toLowerCase()
    : offline
      ? 'Offline'
      : 'Free';

  const teamCount = workspaceId === 'personal' ? teams.length : 1;

  const activeSection = sectionOf(activeView);
  const badges: Partial<Record<SectionId, number>> = { projects: projectsCount };
  const secondary: Array<{ label: string; icon: typeof Home; view: StudioView; badge?: number }> = [
    { label: 'Asset library', icon: Library, view: 'assets' },
    { label: 'Calendar', icon: CalendarDays, view: 'calendar', badge: plansCount },
    { label: 'Analytics', icon: BarChart2, view: 'analytics' },
    { label: 'Social accounts', icon: Link2, view: 'socials' },
    { label: 'CLIPEX Labs', icon: FlaskConical, view: 'labs' },
  ];
  const settingsActive = activeView === 'aiSettings';
  const rowClass = (showFull: boolean, active: boolean) =>
    `flex w-full items-center rounded-lg transition-colors ${showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'} ${
      active ? 'bg-layer-3 font-medium text-white' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
    }`;

  const sidebarContent = (isMobile: boolean) => {
    const showFull = isMobile || !collapsed;
    return (
      <div className="flex h-full flex-col bg-layer-1">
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
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-layer-2 text-zinc-400 hover:bg-layer-3 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          ) : showFull ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] bg-layer-2 text-zinc-400 transition-colors hover:bg-layer-3 hover:text-white"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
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
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-layer-2 p-3 text-left transition-colors hover:border-white/15 hover:bg-layer-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <div className="relative shrink-0">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-layer-4 text-xs font-semibold text-white">
                    {workspaceLabel.slice(0, 1).toUpperCase()}
                  </span>
                  {offline ? (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-layer-2 bg-red-500" />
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
              <div className="studio-menu absolute left-3 right-3 top-[66px] z-40 origin-top rounded-2xl border border-white/12 bg-layer-2 p-2 shadow-2xl space-y-1">
                {account ? (
                  <div className="px-2.5 py-1.5 border-b border-white/[0.06]">
                    <p className="truncate text-xs font-medium text-white">{account.email}</p>
                    <p className="text-[11px] text-zinc-400">
                      {free ? 'Free Studio' : `${account.remaining.toLocaleString()} min left · ${planText}`}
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
                    workspaceId === 'personal' ? 'bg-layer-4 text-white' : 'text-zinc-300 hover:bg-white/[0.05]'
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
                      workspaceId === team.id ? 'bg-layer-4 text-white' : 'text-zinc-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="truncate">{team.name}</span>
                    {workspaceId === team.id ? <span className="h-1.5 w-1.5 rounded-full bg-orange-400" /> : null}
                  </button>
                ))}

                <div className="border-t border-white/[0.06] pt-1 space-y-0.5">
                  {!free && onOpenUpgrade ? (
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
                  {!free ? <a
                    href="/account/billing"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.05]"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-zinc-400" /> Manage billing
                  </a> : null}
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
                  ? 'bg-layer-3 text-white'
                  : 'text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              <UserPlus className="h-4 w-4 shrink-0 text-zinc-300" />
              <span className="truncate">Invite members</span>
              {!free ? <Crown className="ml-auto h-3.5 w-3.5 shrink-0 text-amber-400" /> : null}
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 px-2">
            <button
              type="button"
              onClick={() => setWsMenuOpen((v) => !v)}
              title={workspaceLabel}
              className="grid h-9 w-9 place-items-center rounded-full bg-layer-4 text-xs font-semibold text-white hover:bg-layer-4"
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
              <div className="studio-menu absolute left-16 top-20 z-40 w-56 origin-top-left rounded-2xl border border-white/12 bg-layer-2 p-2 shadow-2xl space-y-1">
                <p className="truncate px-2 py-1 text-xs font-medium text-white">{account.email}</p>
                {!free ? <a
                  href="/account/billing"
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.05]"
                >
                  <CreditCard className="h-3.5 w-3.5 text-zinc-400" /> Billing
                </a> : null}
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

        {/* Create menu */}
        <div className={`relative mt-4 ${showFull ? 'px-2.5' : 'flex justify-center px-2'}`}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={createOpen}
            title="Create"
            onClick={() => setCreateOpen((open) => !open)}
            className={`studio-cta flex items-center justify-center gap-2 rounded-xl bg-white font-semibold text-canvas transition-colors hover:bg-zinc-200 ${
              showFull ? 'w-full px-3 py-2 text-[13px]' : 'h-10 w-10'
            }`}
          >
            <Plus className="h-4 w-4" />
            {showFull ? <span>Create</span> : null}
          </button>
          {createOpen ? (
            <>
              <div className="fixed inset-0 z-30" aria-hidden="true" onClick={() => setCreateOpen(false)} />
              <div
                role="menu"
                aria-label="Create"
                className={`studio-menu absolute z-40 w-60 rounded-2xl border border-white/12 bg-layer-2 p-2 shadow-2xl ${
                  showFull ? 'left-2.5 top-full mt-1.5' : 'left-14 top-0'
                }`}
              >
                {CREATE_MENU.map((group) => (
                  <div key={group.heading} className="py-1">
                    <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wide text-zinc-500">{group.heading}</p>
                    {group.items.filter(entry => entry.view !== 'stickman' || nativeStickman).map((entry) => {
                      const EntryIcon = entry.icon;
                      return (
                        <button
                          key={entry.label}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setCreateOpen(false);
                            onNavigate(entry.view, entry.tab);
                            if (isMobile) onCloseMobile();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] text-zinc-200 hover:bg-white/[0.06] hover:text-white"
                        >
                          <EntryIcon className="h-4 w-4 shrink-0 text-zinc-400" />
                          <span className="truncate">{entry.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>

        {/* One scroll region: primary sections first at full height, utilities beneath */}
        <div data-rail-scroll className="mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* The seven primary sections */}
        <nav aria-label="Studio sections" className="shrink-0 space-y-0.5 px-2.5 pb-3">
          {PRIMARY_SECTIONS.map((section) => {
            const Icon = SECTION_ICON[section.id];
            const active = section.id === activeSection;
            const badge = badges[section.id];
            return (
              <button
                key={section.id}
                type="button"
                title={section.label}
                aria-label={showFull ? undefined : section.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  onOpenSection(section.id);
                  if (isMobile) onCloseMobile();
                }}
                className={rowClass(showFull, active)}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {showFull ? <span className="truncate text-[13px]">{section.label}</span> : null}
                {showFull && badge ? (
                  <span className="ml-auto shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">{badge}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Secondary: settings, publishing and help */}
        <div data-rail-utilities className="mt-auto shrink-0 space-y-0.5 border-t border-white/[0.05] px-2.5 py-3">
          <button
            type="button"
            title="Settings"
            aria-label={showFull ? undefined : 'Settings'}
            aria-current={settingsActive ? 'page' : undefined}
            onClick={() => {
              onNavigate('aiSettings');
              if (isMobile) onCloseMobile();
            }}
            className={rowClass(showFull, settingsActive)}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            {showFull ? <span className="truncate text-[13px]">Settings</span> : null}
          </button>
          <button
            type="button"
            title="More"
            aria-label={showFull ? undefined : 'More'}
            aria-expanded={showFull && moreOpen}
            onClick={() => {
              if (showFull) return setMoreOpen((open) => !open);
              setMoreOpen(true);
              onToggleCollapse();
            }}
            className={rowClass(showFull, !(showFull && moreOpen) && activeSection === null && secondary.some((item) => item.view === activeView))}
          >
            <Ellipsis className="h-4 w-4 shrink-0" />
            {showFull ? (
              <>
                <span className="truncate text-[13px]">More</span>
                <ChevronDown className={`ml-auto h-3.5 w-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              </>
            ) : null}
          </button>
          {showFull && moreOpen ? secondary.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.view}
                type="button"
                aria-current={activeView === item.view ? 'page' : undefined}
                onClick={() => {
                  onNavigate(item.view);
                  if (isMobile) onCloseMobile();
                }}
                className={rowClass(true, activeView === item.view)}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate text-[13px]">{item.label}</span>
                {item.badge ? (
                  <span className="ml-auto shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">{item.badge}</span>
                ) : null}
              </button>
            );
          }) : null}
          {desktopBridge ? (showFull ? <DesktopUpdatePanel /> : (
            <button type="button" onClick={onToggleCollapse} title="Software updates" aria-label="Expand software update controls" className="grid w-full place-items-center rounded-lg p-2.5 text-zinc-400 hover:bg-white/[0.05] hover:text-white">
              <Download className="h-4 w-4" />
            </button>
          )) : null}
          <button
            type="button"
            title="Quick tour"
            aria-label="Quick tour"
            aria-haspopup="dialog"
            data-testid="quick-tour-open"
            onClick={() => {
              onOpenQuickTour();
              if (isMobile) onCloseMobile();
            }}
            className={`flex w-full items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-zinc-100 ${
              showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
            }`}
          >
            <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
            {showFull ? <span className="truncate text-[13px]">Quick tour</span> : null}
          </button>

          <StudioGuideLink
            center="learning" onOpen={onOpenGuide}
            className={`flex w-full items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-zinc-100 ${
              showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
            }`}
          >
            <BookOpen className="h-4 w-4 shrink-0" />
            {showFull ? <span className="truncate text-[13px]">Learning center</span> : null}
          </StudioGuideLink>

          <StudioGuideLink
            center="help" onOpen={onOpenGuide}
            className={`flex w-full items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-zinc-100 ${
              showFull ? 'gap-2 px-2.5 py-2' : 'justify-center p-3'
            }`}
          >
            <HelpCircle className="h-4 w-4 shrink-0" />
            {showFull ? <span className="truncate text-[13px]">Help center</span> : null}
          </StudioGuideLink>
        </div>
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
          <aside className="studio-drawer relative z-10 h-full w-[268px] max-w-[85vw] border-r border-white/10 bg-layer-1 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
