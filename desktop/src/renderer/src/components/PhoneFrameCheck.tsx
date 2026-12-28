import { useEffect, useId, useRef, useState } from 'react';
import { CaptionStylePreview } from './CaptionStylePreview';
import { CAPTION_PRESET_META, formatClock, type CaptionStyleId } from '../lib/format';
import type { CaptionMode } from '../lib/captionLayer';
import './phone-frame-check.css';

type Props = { file: File; captionStyle: CaptionStyleId; captionMode: CaptionMode };

/** Opening this panel never submits a job or requests a remote URL. */
export function PhoneFrameCheck(props: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return <section className="pfc">
    <button type="button" className="pfc-toggle" aria-expanded={open} aria-controls={panelId}
      onClick={() => setOpen(v => !v)}>
      <span>Phone frame check</span><span>{open ? 'Close preview' : 'Preview in 9:16'}</span>
    </button>
    <div id={panelId} hidden={!open}>{open && <FramePlayer {...props} />}</div>
  </section>;
}

function FramePlayer({ file, captionStyle, captionMode }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [guide, setGuide] = useState(true);
  const [showExample, setShowExample] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [dimensions, setDimensions] = useState('');
  const [playError, setPlayError] = useState(false);
  useEffect(() => {
    setFailed(false);
    setDuration(0); setPosition(0); setPlaying(false); setPlayError(false); setDimensions('');
    let url: string;
    try { url = URL.createObjectURL(file); } catch { setFailed(true); return; }
    setSource({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const preset = CAPTION_PRESET_META.find(p => p.id === captionStyle);
  const current = source?.file === file ? source.url : null;
  const hasExample = captionMode !== 'source' && showExample && !failed && duration > 0;
  async function togglePlay() {
    const v = video.current;
    if (!v) return;
    if (!v.paused) { v.pause(); return; }
    try { setPlayError(false); await v.play(); } catch { if (video.current === v) setPlayError(true); }
  }
  return <div className="pfc-body">
    <div className="pfc-frame" data-true-color>
      {current && !failed && <video ref={video} key={current} src={current} muted playsInline preload="metadata"
        aria-label="Local video, center-cropped to a vertical frame"
        onLoadedMetadata={({ currentTarget: v }) => {
          setDimensions(`${v.videoWidth} × ${v.videoHeight}`);
          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
        }}
        onDurationChange={({ currentTarget: v }) => setDuration(Number.isFinite(v.duration) ? v.duration : 0)}
        onTimeUpdate={({ currentTarget: v }) => setPosition(v.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)} onError={() => { setFailed(true); setPlaying(false); setDuration(0); }}
      />}
      {guide && !failed && <div className="pfc-guide" aria-hidden="true"><span>Safe area</span></div>}
      {hasExample && <div className="pfc-caption" aria-hidden="true"><CaptionStylePreview style={captionStyle}
        accent={preset?.defaultAccent} words={['Your', 'caption', 'here']} activeIndex={1} compact fontSize={14} /></div>}
      {failed && <p role="status" className="pfc-fallback">This file can’t preview here. You can still submit it for clipping.</p>}
    </div>
    <div className="pfc-settings">
      <strong>Check your vertical framing</strong>
      <p>Center-crop preview of your file, not a rendered clip. Automatic framing can differ. Nothing is uploaded by this preview.</p>
      {dimensions && !failed && <p>Source: {dimensions} · Preview: 9:16</p>}
      <label><input type="checkbox" checked={guide} disabled={failed} onChange={e => setGuide(e.target.checked)} /> Show safe-area guide</label>
      <small>Keep faces and text inside the guide. Platform controls vary; the guide isn’t exported.</small>
      {captionMode === 'source' ? <small>Original video text only. No sample caption is added.</small> : <>
        <label><input type="checkbox" checked={showExample} disabled={failed} onChange={e => setShowExample(e.target.checked)} /> Show sample caption</label>
        <small>{preset?.name || 'Selected'} style illustration, not a transcript.{captionMode === 'auto' ? ' Auto may keep existing source text.' : ''}</small>
      </>}
      <div className="pfc-transport">
        <button type="button" onClick={() => void togglePlay()} disabled={failed || !duration}>{playing ? 'Pause' : 'Play muted'}</button>
        <span>{formatClock(position)} / {formatClock(duration)}</span>
      </div>
      <input type="range" min="0" max={duration || 0} step="0.1" value={Math.min(position, duration)}
        aria-label="Preview position" aria-valuetext={formatClock(position)} disabled={failed || !duration}
        onChange={e => { if (video.current && duration) { const t = Math.min(duration, Math.max(0, Number(e.target.value))); video.current.currentTime = t; setPosition(t); } }} />
      {playError && <p role="status">Playback didn’t start. Try Play again or move the preview slider.</p>}
    </div>
  </div>;
}
