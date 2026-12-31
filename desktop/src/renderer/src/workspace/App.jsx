import React, { useEffect, useRef, useState } from 'react';
import { useStudioState } from './studio';
import { openProject, allowedResolutionsFor } from './project';
import { Editor, Button, Icon, Select, pointerDrag, useStudio } from './ui';
import { clamp, file, find, finish, time, lane } from './model';
import { Library } from './Library';
import { Player, Dialogs } from './Player';
import { Inspector } from './Inspector';
import { Timeline } from './Timeline';
function Header() {
  const s = useStudio(),
    { project, updateProject, mobile, narrow, phone, setMobile, askFiles, showModal, reset, focus, focusPlayer } =
      s;
  const [menu, open] = useState(false),
    [editing, edit] = useState(false),
    [name, rename] = useState('');
  const group = useRef();
  useEffect(() => {
    const close = (e) => {
      if (!e.composedPath().includes(group.current) || e.key === 'Escape') open(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, []);
  const apply = () => {
    if (name.trim() && name !== project.name) updateProject({ ...project, name: name.trim() });
    edit(false);
  };
  return (
    <header className="topbar">
      <div className="bar-start" ref={group}>
        <Button icon="ChevronLeft" size={18} label={s.host.backLabel || 'Back to clips'} onClick={() => s.leave(s.host.onBack)} />
        {mobile && phone && !narrow ? (
          <Button label="Desktop view" icon="Monitor" size={18} onClick={() => setMobile(false)} />
        ) : (
          <div className="wordmark">
            <img src={file('brand/clipper-mark.png')} alt="" />
            <b>CLIPEX</b>
          </div>
        )}
        <Button className="menu-btn" aria-expanded={menu} label="Project menu" onClick={() => open(!menu)}>
          {!mobile && 'Menu'}
          <Icon name={mobile ? 'Menu' : 'ChevronDown'} size={mobile ? 18 : 13} />
        </Button>
        {!mobile && (
          <Button
            className="local-status"
            label="Save draft on this device"
            icon="HardDrive"
            size={14}
            onClick={() => s.save(true)}
          >
            {s.saveState}
          </Button>
        )}
        {menu && (
          <div className="popup menu">
            <Button
              icon="Save"
              onClick={() => {
                open(false);
                s.save(true);
              }}
            >
              Save draft on this device
            </Button>
            <Button
              icon="History"
              onClick={() => {
                open(false);
                s.chooseTab('Media');
              }}
            >
              Project media &amp; revisions
            </Button>
            {s.session.clips.length > 1 && (
              <Select
                label="Clip"
                value={String(s.session.index)}
                options={s.session.clips.map((clip, i) => [String(i + 1), 'Clip ' + (i + 1)])}
                set={(i) => s.leave(() => s.host.changeClip(Number(i)))}
              />
            )}
            <hr />
            <Button
              icon="FolderOpen"
              onClick={() => {
                open(false);
                askFiles();
              }}
            >
              Import media
            </Button>
            <Button
              icon="RotateCcw"
              onClick={() => {
                open(false);
                reset();
              }}
            >
              Reset to source
            </Button>
            <hr />
            <Button
              icon="Keyboard"
              onClick={() => {
                open(false);
                showModal('shortcuts');
              }}
            >
              Keyboard shortcuts
            </Button>
            <Button
              icon="Ratio"
              onClick={() => {
                open(false);
                showModal('ratio');
              }}
            >
              Aspect ratio
            </Button>
            {!narrow && (
              <Button
                icon={mobile ? 'Monitor' : 'Smartphone'}
                onClick={() => {
                  open(false);
                  setMobile(!mobile);
                }}
              >
                {mobile ? 'Desktop view' : 'Mobile view'}
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="project-title">
        {editing ? (
          <input
            aria-label="Project name"
            maxLength={70}
            value={name}
            onChange={(e) => rename(e.target.value)}
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={apply}
            onKeyDown={(e) => {
              if (e.key === 'Enter') apply();
              if (e.key === 'Escape') {
                e.stopPropagation();
                edit(false);
              }
            }}
          />
        ) : (
          <button
            title="Rename project"
            onClick={() => {
              rename(project.name);
              edit(true);
            }}
          >
            <span>{project.name}</span>
            <Icon name="Pencil" size={12} />
          </button>
        )}
      </div>
      <div className="bar-end">
        {!mobile && (
          <>
            <Button icon="Smartphone" label="Mobile view" onClick={() => setMobile(true)} />
            <i className="sep" />
            <Button icon="Keyboard" label="Keyboard shortcuts" size={17} onClick={() => showModal('shortcuts')} />
          </>
        )}
        <Button
          className="primary export-btn"
          icon="Upload"
          size={15}
          disabled={!s.total || !s.frameReady}
          onClick={() => showModal('export')}
        >
          Export
        </Button>
      </div>
    </header>
  );
}
function Dock() {
  const s = useStudio(),
    {
      chooseTab,
      openPanel,
      performSplit,
      choose,
      sel,
      current,
      duplicate,
      discard,
      showModal,
      pickMedia,
      panel,
      patch,
      toast,
      sheet,
      drawer,
    } = s;
  const available = [
    ['Edit', 'Scissors', () => (current ? choose(current.id) : chooseTab('Media'))],
    ['Audio', 'Music2', () => chooseTab('Audio')],
    ['Text', 'Type', () => chooseTab('Text')],
    ['Stickers', 'Sticker', () => chooseTab('Stickers')],
    ['Overlay', 'Layers', () => pickMedia({ overlay: true })],
    ['Effects', 'Sparkles', () => chooseTab('Effects')],
    ['Captions', 'Captions', () => chooseTab('Captions')],
    ['Aspect ratio', 'Ratio', () => showModal('ratio')],
    ['Templates', 'LayoutTemplate', () => chooseTab('Templates')],
    ['Transitions', 'BetweenVerticalStart', () => chooseTab('Transitions')],
    ['Filters', 'Blend', () => chooseTab('Filters')],
    ['Media', 'Film', () => chooseTab('Media')],
  ];
  const cut = ['Split', 'Scissors', () => performSplit()],
    remove = ['Delete', 'Trash2', () => discard()],
    copy = ['Duplicate', 'CopyPlus', duplicate];
  const speed = ['Speed', 'Gauge', () => openPanel('Speed')],
    motion = ['Animation', 'Sparkles', () => openPanel('Animation')];
  const voice = [
    'Enhance voice',
    'AudioLines',
    () => {
      if (sel) {
        patch(sel.id, { enhance: sel.enhance ? 0 : 65 });
        openPanel(sel.kind === 'video' ? 'Audio' : 'Basic');
      }
    },
  ];
  const change = ['Replace', 'Replace', () => pickMedia({ replace: sel.id })];
  const items = !sel
    ? available
    : sel.kind === 'video'
      ? [
          cut,
          speed,
          motion,
          ['Style', 'Palette', () => chooseTab('Filters')],
          remove,
          voice,
          ['Adjust', 'SlidersHorizontal', () => openPanel('Adjust')],
          ['Transform', 'Scan', () => openPanel('Video')],
          change,
          copy,
          ...(sel.group ? [['Slots', 'LayoutTemplate', () => openPanel('Template')]] : []),
        ]
      : sel.kind === 'audio'
        ? [
            cut,
            ['Volume', 'Volume2', () => openPanel('Basic')],
            speed,
            voice,
            ['Voice changer', 'Mic', () => openPanel('Voice changer')],
            remove,
            copy,
          ]
        : [
            ['Edit', 'Pencil', () => choose(sel.id, undefined, true)],
            cut,
            motion,
            copy,
            remove,
            ...(sel.asset ? [change] : []),
          ];
  return (
    <nav className="dock" aria-label="Mobile toolbar">
      {sel && (
        <Button
          icon="ChevronLeft"
          size={23}
          label="Deselect clip"
          className="dock-back"
          onClick={() => choose(null)}
        />
      )}
      <div className="dock-list" key={sel?.id || 'global'}>
        {items.map(([name, icon, fn]) => (
          <Button key={name} size={21} icon={icon} onClick={fn}>
            {name}
          </Button>
        ))}
      </div>
    </nav>
  );
}
function Shell() {
  const { root, focus, mobile, phone, narrow, drawer, sheet, message, importFiles, filePicker, project } =
    useStudio();
  const [left, L] = useState(null),
    [right, R] = useState(null),
    [bottom, B] = useState(null);
  const resize = (e, edge) => {
    const el = root.current,
      from = el
        .querySelector(edge === 'left' ? '.library' : edge === 'right' ? '.inspector' : '.timeline')
        .getBoundingClientRect();
    pointerDrag(e, (dx, dy) => {
      if (edge === 'bottom') B(clamp(from.height - dy, 180, el.clientHeight * 0.65));
      if (edge === 'left')
        L(clamp(from.width + dx, 313, el.clientWidth - (right || el.clientWidth * 0.238) - 332));
      if (edge === 'right')
        R(clamp(from.width - dx, 250, el.clientWidth - (left || el.clientWidth * 0.355) - 332));
    });
  };
  return (
    <div className={'editor-wrap ' + (phone && !narrow ? 'emulating' : '')}>
      <main
        className={'clipex ' + (mobile ? 'mobile ' : 'desktop ') + (focus ? 'focus-mode' : '')}
        ref={root}
        style={
          !mobile
            ? {
                '--library': left ? left + 'px' : undefined,
                '--inspector': right ? right + 'px' : undefined,
                '--timeline': bottom ? bottom + 'px' : undefined,
              }
            : undefined
        }
        onDragOver={(e) => {
          if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
        }}
        onDrop={(e) => {
          if (e.defaultPrevented) return;
          e.preventDefault();
          if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
        }}
      >
        <Header />
        <div className="upper">
          {!mobile && (
            <>
              <Library />
              <div
                className="splitter vertical"
                onDoubleClick={() => L(null)}
                onPointerDown={(e) => resize(e, 'left')}
              />
            </>
          )}
          <Player />
          {!mobile && (
            <>
              <div
                className="splitter vertical"
                onDoubleClick={() => R(null)}
                onPointerDown={(e) => resize(e, 'right')}
              />
              <Inspector />
            </>
          )}
        </div>
        {!mobile && (
          <div
            className="splitter horizontal"
            onDoubleClick={() => B(null)}
            onPointerDown={(e) => resize(e, 'bottom')}
          />
        )}
        <Timeline />
        {mobile && <Dock />}
        {mobile && drawer && (
          <>
            <button aria-label="Dismiss panel" className="sheet-backdrop" onClick={() => sheet(null)} />
            <div className="sheet">{drawer === 'library' ? <Library /> : <Inspector />}</div>
          </>
        )}
        <input
          type="file"
          ref={filePicker}
          multiple
          hidden
          accept="image/*,video/*,audio/*"
          aria-label="Import local files"
          onChange={(e) => {
            importFiles(Array.from(e.target.files));
            e.target.value = '';
          }}
        />
        <Dialogs />
        {message && (
          <div role="status" className="notice">
            <Icon name="Info" size={16} />
            {message}
          </div>
        )}
      </main>
    </div>
  );
}
export function App(host) {
  const [session, ready] = useState(null),
    [error, fail] = useState(''), [opening, setOpening] = useState(null);
  useEffect(() => {
    const controller = new AbortController(),
      urls = new Set();
    const { signal } = controller;
    const finish = setTimeout(() => {
      controller.abort();
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
      setOpening(null);
      fail('Opening the clip took too long. Your saved work is unchanged. Retry or return to clips.');
    }, 50000);
    openProject(host, signal, urls, details => { if (!signal.aborted) setOpening(details); })
      .then((data) => {
        if (!signal.aborted) ready({ ...data, urls });
      })
      .catch((e) => {
        if (!signal.aborted) {
          controller.abort();
          for (const url of urls) URL.revokeObjectURL(url);
          urls.clear();
          setOpening(null); // Never retain private opening metadata after a failed open.
          fail(e.message || 'The clip could not be opened.');
        }
      }).finally(() => clearTimeout(finish));
    return () => {
      clearTimeout(finish);
      controller.abort();
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);
  useEffect(() => {
    if (!session || !host.caps?.features) return;
    if (session.features && Object.keys(session.features).length > 0) return;
    const features = host.caps.features;
    ready((prev) =>
      prev && Object.keys(prev.features || {}).length === 0
        ? {
            ...prev,
            features,
            allowedResolutions: allowedResolutionsFor(features, prev.account),
            dubbingReady: host.caps.wave_b?.ai_video_dubbing === 'ready',
            dubLanguages: host.caps.tts?.languages || prev.dubLanguages,
          }
        : prev,
    );
  }, [session, host.caps]);
  if (error) return host.onError(error, opening);
  if (!session) return opening ? host.onOpening(opening) : host.pending;
  return <WorkspaceEditor session={session} host={host} />;
}
function WorkspaceEditor({ session, host }) {
  const [narrow, set] = useState(() => window.innerWidth < 900);
  useEffect(() => {
    const on = () => set(window.innerWidth < 900);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const s = useStudioState(narrow, session, host);
  // Studio navigation outside the editor (history shortcuts, search) leaves through the same
  // save-or-confirm step as the editor's own Back button.
  const leave = useRef(s.leave);
  leave.current = s.leave;
  useEffect(() => {
    host.onLeaveGuard?.((go) => void leave.current(go));
    return () => host.onLeaveGuard?.(null);
  }, [host.onLeaveGuard]);
  return (
    <Editor.Provider value={s}>
      <Shell />
    </Editor.Provider>
  );
}
