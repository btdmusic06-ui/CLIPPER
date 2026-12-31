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

const panel: CSSProperties = { background: '#111114', border: '1px solid #2a2a30', borderRadius: 8, padding: 14, minHeight: 0 };
const button: CSSProperties = { color: '#f5f0e6', background: '#2a2a30', border: '1px solid #3a3020', borderRadius: 6, padding: '7px 10px', display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' };
const fmt = (n: number) => Number.isFinite(n) && n >= 0 ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(n) + 's' : 'Unknown length';

export function OpeningWorkspace({ details, error, back, backLabel = 'Back to clips', retry }: {
  details?: OpeningDetails | null;
  error?: string;
  back: () => void;
  backLabel?: string;
  retry: () => void;
}) {
  const title = details?.draft?.name || details?.name;
  const seconds = details?.draft?.seconds ?? details?.seconds;
  return (
    <main data-editor-opening="true" aria-label="Opening editor"
      style={{ position: 'fixed', inset: 0, zIndex: 85, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr) minmax(130px, 26%)', gap: 6, padding: 6, background: '#0b0b0d', color: '#f5f0e6', font: '13px/1.5 Inter, system-ui, sans-serif', overflow: 'auto' }}>
      <header style={{ ...panel, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <button type="button" onClick={back} style={button}><ChevronLeft size={16}/>{backLabel}</button>
        <b>CLIPEX</b>
        <strong style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title || 'Opening editor'}</strong>
        <button type="button" onClick={retry} style={button}><RefreshCw size={15}/>Retry</button>
      </header>
      <section style={{ display: 'grid', gridTemplateColumns: 'minmax(116px, 28%) minmax(0, 1fr) minmax(96px, 24%)', gap: 6, minHeight: 0 }}>
        <aside style={panel} aria-label="Project media">
          <b>Media</b>
          <div style={{ marginTop: 16, padding: 12, border: '1px solid #35353c', borderRadius: 6 }}>
            <Film size={26} style={{ color: '#bdb6a9' }}/>
            <div style={{ marginTop: 8, overflowWrap: 'anywhere' }}>{details?.name || 'Loading project details'}</div>
            {details && <small style={{ color: '#ada698' }}>Original clip · {fmt(details.seconds)}</small>}
          </div>
          {details?.draft && <p style={{ color: '#bdb6a9' }}>Saved draft found. Your edits are unchanged.</p>}
        </aside>
        <section style={{ ...panel, display: 'flex', flexDirection: 'column', minWidth: 0 }} aria-label="Preview preparation">
          <b>Player</b>
          <div style={{ flex: 1, minHeight: 72, background: '#08080a', display: 'grid', placeItems: 'center', marginTop: 10, borderRadius: 6, padding: 14, textAlign: 'center', overflow: 'auto' }}>
            <div style={{ maxWidth: 340 }}>
              {error ? null : <LoaderCircle size={25} className="animate-spin" style={{ margin: '0 auto 10px', color: '#d6b074' }}/>}
              <strong role={error ? 'alert' : 'status'}>{error || details?.phase || 'Checking project access'}</strong>
              <p style={{ color: '#bdb6a9', marginTop: 7 }}>{error ? 'Your saved clips and drafts are unchanged.' : 'The video preview is not ready yet. Editing and export will become available when the source is verified.'}</p>
              {details?.canUseOriginal && !error && <button type="button" style={button} onClick={details.useOriginal}>Edit original export instead</button>}
            </div>
          </div>
        </section>
        <aside style={panel} aria-label="Clip details">
          <b>Inspector</b>
          <p style={{ color: '#bdb6a9' }}>{details ? 'Source details' : 'Awaiting verified clip'}</p>
          {details && <dl><dt>Duration</dt><dd style={{ margin: 0 }}>{fmt(details.seconds)}</dd>{details.draft && <><dt style={{ marginTop: 12 }}>Saved tracks</dt><dd style={{ margin: 0 }}>{details.draft.layers} layers</dd></>}</dl>}
        </aside>
      </section>
      <section aria-label="Timeline preparation" style={{ ...panel, overflow: 'auto' }}>
        <b>Timeline</b>
        <span style={{ color: '#bdb6a9', marginLeft: 10 }}>{seconds == null ? 'Awaiting source metadata' : fmt(seconds)}</span>
        {details && <div style={{ display: 'flex', gap: 3, marginTop: 16, minHeight: 45, background: '#08080a', borderRadius: 6 }}>
          {(details.draft?.segments || [details.seconds]).slice(0, 50).map((part, i) => <span key={i} style={{ flexGrow: Number.isFinite(part) && part > 0 ? part : 1, flexBasis: 0, background: '#38534d', border: '1px solid #658878', borderRadius: 4, padding: 5, overflow: 'hidden', whiteSpace: 'nowrap' }}>{details.draft ? 'Saved segment ' + (i + 1) : 'Source clip'}</span>)}
        </div>}
      </section>
    </main>
  );
}
