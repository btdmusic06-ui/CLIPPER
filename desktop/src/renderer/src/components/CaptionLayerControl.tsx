import * as React from 'react';
import { readCaptionMode, type CaptionMode } from '../lib/captionLayer';

interface Props {
  mode: CaptionMode;
  onChange: (mode: CaptionMode) => void;
  sourceHasCaptions?: boolean;
  disabled?: boolean;
}

export function CaptionLayerControl({ mode, onChange, sourceHasCaptions, disabled }: Props) {
  const id = React.useId();
  const note = mode === 'source' || (mode === 'auto' && sourceHasCaptions === true)
    ? "No extra subtitles will be added to the video. You can still edit and export the transcript. Text baked into the original footage can't be changed."
    : mode === 'generate'
      ? "Adds CLIPEX subtitles, even if the video already has text. This can show two sets."
      : "Auto checks the original on render. It keeps detected source subtitles; otherwise it adds CLIPEX captions. If you see two sets, choose Keep original video text.";
  return (
    <div className="min-w-0 shrink-0 rounded-xl border border-white/10 bg-black/20 p-2.5">
      <label htmlFor={id} className="block text-xs font-semibold text-zinc-100">Subtitles on video</label>
      <select id={id} aria-describedby={id + '-note'} value={mode} disabled={disabled}
        onChange={(event) => onChange(readCaptionMode(event.target.value))}
        className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-white/15 bg-layer-2 px-2 py-2 text-xs text-white disabled:opacity-50">
        <option value="auto">Auto (avoid duplicates)</option>
        <option value="source">Keep original video text</option>
        <option value="generate">Add CLIPEX subtitles</option>
      </select>
      <p id={id + '-note'} aria-live="polite" className="mt-1 text-[11px] leading-relaxed text-zinc-400">
        {sourceHasCaptions === true && <strong className="text-zinc-200">Source subtitles detected. </strong>}{note}
      </p>
    </div>
  );
}
