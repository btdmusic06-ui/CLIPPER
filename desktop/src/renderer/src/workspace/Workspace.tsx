'use client';

import {
  Component,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { OpeningWorkspace, type OpeningDetails } from './OpeningWorkspace';
import workspaceStyles from '../../../../../web/public/workspace.css?raw';
import gamingStyles from './gaming-split.css?raw';
import type { Account, Capabilities } from '../lib/types';
import type { LeaveGuard } from '../lib/studioNav';
import { App } from './App';

export type EditorProps = {
  projectId: string;
  initialClipIndex?: number;
  onClipChange?: (index: number) => void;
  restoreRevision?: string;
  initialTool?: 'Effects';
  localBrowser?: boolean;
  caps: Capabilities | null;
  account?: Account | null;
  onBack: () => void;
  /** Where Back goes, for example "Back to Edit". Defaults to the project's clips. */
  backLabel?: string;
  /** Receives the open editor's save-or-confirm step, and null once it has closed. */
  onLeaveGuard?: (guard: LeaveGuard | null) => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onRefreshPlans?: () => Promise<void>;
  onOpenSocials?: () => void;
};

class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// The editing surface has its own sizing, color scheme and controls. Keep the main
// Studio navigation, themes and desktop app isolated from the workspace stylesheet.
function Surface({ children, pending }: { children: ReactNode; pending: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const host = box.current!;
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    // Bundle the exact existing workspace stylesheet with the lazy editor.
    // No external stylesheet load event can strand the opening screen.
    const css = document.createElement('style'), mount = document.createElement('div');
    mount.id = 'root';
    css.textContent = workspaceStyles + '\n' + gamingStyles;
    root.replaceChildren(css, mount);
    setTarget(mount);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      root.replaceChildren();
    };
  }, []);
  return createPortal(
    <>
      <div
        ref={box}
        data-clipex-workspace="1"
        style={{ position: 'fixed', inset: 0, zIndex: 80, background: '#0b0b0d', isolation: 'isolate' }}
      />
      {target ? createPortal(children, target) : pending}
    </>,
    document.body,
  );
}

export default function Workspace(props: EditorProps) {
  const [attempt, retry] = useState(0);
  const clipIndex = props.initialClipIndex || 1;
  // A new launch of the parent editor must not carry a previous clip selection.
  const [selection, select] = useState({ project: props.projectId, initial: clipIndex, current: clipIndex });
  const index = selection.project === props.projectId && selection.initial === clipIndex ? selection.current : clipIndex;
  const again = () => retry(i => i + 1);
  const status = (details?: OpeningDetails | null, error?: string) =>
    <OpeningWorkspace back={props.onBack} backLabel={props.backLabel} retry={again} details={details} error={error} />;
  const pending = status();
  const fallback = status(null, "The editor couldn't open. Retry or return to clips.");
  const key = [props.account?.creative_owner_id || props.account?.email, props.projectId, index, props.restoreRevision || '', props.initialTool || '', attempt].join('/');
  return (
    <Guard key={key} fallback={fallback}>
      <Surface pending={pending}>
        <App {...props} index={index} changeClip={(current) => {
            select({ project: props.projectId, initial: clipIndex, current });
            props.onClipChange?.(current);
          }}
          pending={pending} onOpening={(details) => status(details)} onError={(error, details) => status(details, error)} />
      </Surface>
    </Guard>
  );
}
