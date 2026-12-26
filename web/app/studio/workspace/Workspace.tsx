'use client';

import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, LoaderCircle, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { Editor } from '@studio/views/Editor';
import { App } from './App';

export type EditorProps = ComponentProps<typeof Editor>;
const SourceEditor = lazy(() => import('@studio/views/Editor').then((m) => ({ default: m.Editor })));

function Status({
  back,
  source,
  retry,
  error,
}: {
  back: () => void;
  source: () => void;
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
        background: '#141518',
        color: '#f3f4f6',
        padding: 24,
      }}
    >
      <div className="flex flex-col items-center gap-5 text-center" style={{ maxWidth: 480 }}>
        {!error && <LoaderCircle className="animate-spin text-teal-300" />}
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
          <button type="button" className="flex items-center gap-1 text-teal-300" onClick={source}>
            <SlidersHorizontal size={16} />
            Source editor
          </button>
        </div>
      </div>
    </div>
  );
}

class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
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
    css.href = '/workspace.css?v=1';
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
        style={{ position: 'fixed', inset: 0, zIndex: 80, background: '#101113', isolation: 'isolate' }}
      />
      {failed ? failure : target ? createPortal(children, target) : pending}
    </>,
    document.body,
  );
}

export default function Workspace(props: EditorProps) {
  const [source, setSource] = useState(false);
  const [restoreId, setRestoreId] = useState<string>();
  const [attempt, retry] = useState(0);
  const [index, setIndex] = useState(props.initialClipIndex || 1);
  const legacy = () => setSource(true);
  const restore = (revision: string) => {
    setRestoreId(revision);
    setSource(true);
  };
  const pending = <Status back={props.onBack} source={legacy} />;
  const fallback = (
    <Status
      back={props.onBack}
      source={legacy}
      retry={() => retry((i) => i + 1)}
      error="The workspace couldn’t open. Your saved revisions are available in the source editor."
    />
  );
  if (source)
    return (
      <Suspense fallback={pending}>
        <SourceEditor {...props} initialClipIndex={index} restoreRevision={restoreId} />
      </Suspense>
    );
  const key = [props.account?.creative_owner_id || props.account?.email, props.projectId, index, attempt].join(
    '/',
  );
  return (
    <Guard key={key} fallback={fallback}>
      <Surface pending={pending} failure={fallback}>
        <App
          {...props}
          index={index}
          changeClip={setIndex}
          openSource={legacy}
          restoreSource={restore}
          pending={pending}
          onError={(error: string) => (
            <Status back={props.onBack} source={legacy} retry={() => retry((i) => i + 1)} error={error} />
          )}
        />
      </Surface>
    </Guard>
  );
}
