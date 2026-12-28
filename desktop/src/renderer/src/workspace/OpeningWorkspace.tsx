import type { CSSProperties } from 'react';
import { ChevronLeft, Film, RefreshCw, LoaderCircle } from 'lucide-react';

export type OpeningDetails = {
  name: string;
  seconds: number;
  phase: string;
  draft?: { name: string; seconds: number; segments: number[]; layers: number } | null;
  canUseOriginal?: boolean;
  useOriginal?: () => void;
};

const panel: CSSProperties = { background: '#22211e', border: '1px solid #3d3933', borderRadius: 8, padding: 14, minHeight: 0 };
const button: CSSProperties = { color: '#f3eee6', background: '#3d3933', border: '1px solid #51483b', borderRadius: 6, padding: '7px 10px', display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' };
const fmt = (n: number) => Number.isFinite(n) && n >= 0 ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(n) + 's' : 'Unknown length';

export function OpeningWorkspace({ details, error, back, retry }: {
  details?: OpeningDetails | null;
  error?: string;
  back: () => void;
  retry: () => void;
}) {
  const title = details?.draft?.name || details?.name;
  const seconds = details?.draft?.seconds ?? details?.seconds;
  return (
    <main data-editor-opening="true" aria-label="Opening editor"
      style={{ position: 'fixed', inset: 0, zIndex: 85, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr) minmax(130px, 26%)', gap: 6, padding: 6, background: '#191816', color: '#f3eee6', font: '13px/1.5 Inter, system-ui, sans-serif', overflow: 'auto' }}>
      <header style={{ ...panel, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <button type="button" onClick={back} style={button}><ChevronLeft size={16}/>Back to clips</button>
        <b>CLIPEX</b>
        <strong style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title || 'Opening editor'}</strong>
        <button type="button" onClick={retry} style={button}><RefreshCw size={15}/>Retry</button>
      </header>
      <section style={{ display: 'grid', gridTemplateColumns: 'minmax(116px, 28%) minmax(0, 1fr) minmax(96px, 24%)', gap: 6, minHeight: 0 }}>
        <aside style={panel} aria-label="Project media">
          <b>Media</b>
          <div style={{ marginTop: 16, padding: 12, border: '1px solid #46413a', borderRadius: 6 }}>
            <Film size={26} style={{ color: '#c3baad' }}/>
            <div style={{ marginTop: 8, overflowWrap: 'anywhere' }}>{details?.name || 'Loading project details'}</div>
            {details && <small style={{ color: '#b9b1a5' }}>Original clip · {fmt(details.seconds)}</small>}
          </div>
          {details?.draft && <p style={{ color: '#c3baad' }}>Saved draft found. Your edits are unchanged.</p>}
        </aside>
        <section style={{ ...panel, display: 'flex', flexDirection: 'column', minWidth: 0 }} aria-label="Preview preparation">
          <b>Player</b>
          <div style={{ flex: 1, minHeight: 72, background: '#171613', display: 'grid', placeItems: 'center', marginTop: 10, borderRadius: 6, padding: 14, textAlign: 'center', overflow: 'auto' }}>
            <div style={{ maxWidth: 340 }}>
              {error ? null : <LoaderCircle size={25} className="animate-spin" style={{ margin: '0 auto 10px', color: '#d9cbb6' }}/>}
              <strong role={error ? 'alert' : 'status'}>{error || details?.phase || 'Checking project access'}</strong>
              <p style={{ color: '#c3baad', marginTop: 7 }}>{error ? 'Your saved clips and drafts are unchanged.' : 'The video preview is not ready yet. Editing and export will become available when the source is verified.'}</p>
              {details?.canUseOriginal && !error && <button type="button" style={button} onClick={details.useOriginal}>Edit original export instead</button>}
            </div>
          </div>
        </section>
        <aside style={panel} aria-label="Clip details">
          <b>Inspector</b>
          <p style={{ color: '#c3baad' }}>{details ? 'Source details' : 'Awaiting verified clip'}</p>
          {details && <dl><dt>Duration</dt><dd style={{ margin: 0 }}>{fmt(details.seconds)}</dd>{details.draft && <><dt style={{ marginTop: 12 }}>Saved tracks</dt><dd style={{ margin: 0 }}>{details.draft.layers} layers</dd></>}</dl>}
        </aside>
      </section>
      <section aria-label="Timeline preparation" style={{ ...panel, overflow: 'auto' }}>
        <b>Timeline</b>
        <span style={{ color: '#c3baad', marginLeft: 10 }}>{seconds == null ? 'Awaiting source metadata' : fmt(seconds)}</span>
        {details && <div style={{ display: 'flex', gap: 3, marginTop: 16, minHeight: 45, background: '#171613', borderRadius: 6 }}>
          {(details.draft?.segments || [details.seconds]).slice(0, 50).map((part, i) => <span key={i} style={{ flexGrow: Number.isFinite(part) && part > 0 ? part : 1, flexBasis: 0, background: '#38534d', border: '1px solid #658878', borderRadius: 4, padding: 5, overflow: 'hidden', whiteSpace: 'nowrap' }}>{details.draft ? 'Saved segment ' + (i + 1) : 'Source clip'}</span>)}
        </div>}
      </section>
    </main>
  );
}
