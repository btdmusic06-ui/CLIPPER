'use client';

import {
  Component,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, LoaderCircle, RefreshCw } from 'lucide-react';
import type { Account, Capabilities } from '../lib/types';
import { App } from './App';

export type EditorProps = {
  projectId: string;
  initialClipIndex?: number;
  restoreRevision?: string;
  initialTool?: 'Effects';
  caps: Capabilities | null;
  account?: Account | null;
  onBack: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onRefreshPlans?: () => Promise<void>;
  onOpenSocials?: () => void;
};

function Status({
  back,
  retry,
  error,
}: {
  back: () => void;
  retry?: () => void;
  error?: string;
}) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        display: 'grid',
        placeItems: 'center',
        background: '#191816',
        color: '#f3eee6',
        padding: 24,
      }}
    >
      <div className="flex flex-col items-center gap-5 text-center" style={{ maxWidth: 480 }}>
        {!error && <LoaderCircle className="animate-spin" style={{ color: '#d9cbb6' }} />}
        <p role={error ? 'alert' : 'status'}>{error || 'Preparing your clip…'}</p>
        <div className="flex flex-wrap justify-center gap-4 text-sm">
          <button type="button" className="flex items-center gap-1" onClick={back}>
            <ChevronLeft size={16} />
            Back to clips
          </button>
          {retry && (
            <button type="button" className="flex items-center gap-1" onClick={retry}>
              <RefreshCw size={16} />
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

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
function Surface({ children, pending, failure }: { children: ReactNode; pending: ReactNode; failure: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const host = box.current!;
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    const css = document.createElement('link'),
      mount = document.createElement('div');
    mount.id = 'root';
    css.rel = 'stylesheet';
    css.onload = () => setTarget(mount);
    css.onerror = () => setFailed(true);
    css.href = '/workspace.css?v=3';
    root.replaceChildren(css, mount);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      css.onload = css.onerror = null;
      document.body.style.overflow = previous;
      root.replaceChildren();
    };
  }, []);
  return createPortal(
    <>
      <div
        ref={box}
        data-clipex-workspace="1"
        style={{ position: 'fixed', inset: 0, zIndex: 80, background: '#191816', isolation: 'isolate' }}
      />
      {failed ? failure : target ? createPortal(children, target) : pending}
    </>,
    document.body,
  );
}

export default function Workspace(props: EditorProps) {
  const [attempt, retry] = useState(0);
  const [index, setIndex] = useState(props.initialClipIndex || 1);
  const pending = <Status back={props.onBack} />;
  const fallback = (
    <Status
      back={props.onBack}
      retry={() => retry((i) => i + 1)}
      error="The editor couldn’t open. Your clips and saved revisions are unchanged. Retry or return to clips."
    />
  );
  const key = [props.account?.creative_owner_id || props.account?.email, props.projectId, index, props.restoreRevision || '', props.initialTool || '', attempt].join(
    '/',
  );
  return (
    <Guard key={key} fallback={fallback}>
      <Surface pending={pending} failure={fallback}>
        <App
          {...props}
          index={index}
          changeClip={setIndex}
          pending={pending}
          onError={(error: string) => (
            <Status back={props.onBack} retry={() => retry((i) => i + 1)} error={error} />
          )}
        />
      </Surface>
    </Guard>
  );
}
