import { useEffect, useRef, useState } from 'react';
import { Captions, Languages, Loader2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { CaptionSegmentItem, Clip, Word } from '../lib/types';
import { activeCaption, captionTime, MAX_CAPTION_CUES, MAX_CAPTION_TEXT, nextCaptionCue, seedCaptionCues } from '../lib/manualCaptions';

interface Props {
  supported: boolean;
  clip: Clip;
  words: Word[];
  cues: CaptionSegmentItem[] | null;
  savedCues: CaptionSegmentItem[] | null;
  validation: string;
  busy: boolean;
  sourceTime: number | null;
  cleanPreview: boolean;
  keepSourceText?: boolean;
  previewBusy: boolean;
  onChange: (cues: CaptionSegmentItem[] | null) => void;
  onHistory: () => void;
  onSeek: (sourceTime: number) => void;
  onCleanPreview: () => void;
  onCancelPreview: () => void;
  /** Present when the engine can translate captions. Resolves to cues with the same timings. */
  onTranslate?: (language: string, cues: CaptionSegmentItem[]) => Promise<CaptionSegmentItem[]>;
}

// Must match clipper/caption_translate.py LANGUAGES.
export const CAPTION_LANGUAGES: Array<[string, string]> = [
  ['ar', 'Arabic'], ['bn', 'Bengali'], ['zh', 'Chinese (Simplified)'], ['nl', 'Dutch'], ['en', 'English'],
  ['fil', 'Filipino'], ['fr', 'French'], ['de', 'German'], ['el', 'Greek'], ['ha', 'Hausa'], ['hi', 'Hindi'],
  ['id', 'Indonesian'], ['it', 'Italian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['ms', 'Malay'], ['pl', 'Polish'],
  ['pt', 'Portuguese'], ['ro', 'Romanian'], ['ru', 'Russian'], ['es', 'Spanish'], ['sw', 'Swahili'], ['sv', 'Swedish'],
  ['th', 'Thai'], ['tr', 'Turkish'], ['tw', 'Twi'], ['uk', 'Ukrainian'], ['ur', 'Urdu'], ['vi', 'Vietnamese'], ['yo', 'Yoruba'],
];

const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40';
const field = 'w-full min-w-0 rounded-lg border border-white/10 bg-black/45 px-2 py-1.5 text-xs text-white outline-none focus:border-orange-400/70';

export function ManualCaptionEditor(p: Props) {
  const { supported, clip, words, cues, savedCues, validation, busy, sourceTime, cleanPreview, previewBusy, onChange, onHistory, onSeek, onCleanPreview, onCancelPreview, onTranslate } = p;
  const [notice, setNotice] = useState('');
  const [translating, setTranslating] = useState('');
  const pendingFocus = useRef<number | null>(null);
  const fields = useRef<(HTMLTextAreaElement | null)[]>([]);
  useEffect(() => {
    if (pendingFocus.current !== null) {
      fields.current[pendingFocus.current]?.focus();
      fields.current[pendingFocus.current]?.scrollIntoView({ block: 'nearest' });
      pendingFocus.current = null;
    }
  }, [cues?.length]);
  const change = (next: CaptionSegmentItem[] | null) => {
    setNotice('');
    onHistory();
    onChange(next);
  };
  const loadAuto = () => {
    const next = seedCaptionCues(words, clip);
    if (next === null) {
      setNotice('These auto captions cannot be grouped safely. Start blank and write your own captions instead.');
      return;
    }
    change(next);
  };
  const translate = async (language: string) => {
    if (!onTranslate || !language) return;
    const source = cues ?? seedCaptionCues(words, clip);
    if (!source || !source.length) {
      setNotice(cues === null ? 'These auto captions cannot be grouped safely, so they cannot be translated. Write your own captions instead.' : 'Add captions before translating them.');
      return;
    }
    const name = CAPTION_LANGUAGES.find(([code]) => code === language)?.[1] || language;
    setTranslating(name);
    setNotice('');
    try {
      const next = await onTranslate(language, source);
      change(next);
      setNotice(`Captions translated to ${name}. Check the wording, then Save & Render. Undo brings back the original.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'The captions could not be translated.');
    } finally {
      setTranslating('');
    }
  };
  const translateMenu = (disabledMenu: boolean) => onTranslate ? (
    <label className={`${button} relative cursor-pointer`}>
      {translating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Languages className="h-3 w-3" />}
      <span>{translating ? `Translating to ${translating}…` : 'Translate'}</span>
      <select
        aria-label="Translate captions"
        value=""
        disabled={disabledMenu || !!translating}
        onChange={(e) => void translate(e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
      >
        <option value="">Translate captions to…</option>
        {CAPTION_LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
  ) : null;
  const onWebsite = typeof window !== 'undefined' && !window.clipper && window.location.protocol !== 'app:';
  const translatingHint = translating ? (
    <p role="status" className="mt-2 text-[11px] text-zinc-400">
      {onWebsite ? 'Translating on the CLIPEX PC with its AI model.' : 'Translating on this computer with your local AI model.'} The first translation can take a few minutes while the model loads.
    </p>
  ) : null;
  if (!supported && cues === null) return (
    <div className="shrink-0 rounded-xl border border-white/10 bg-black/25 p-2.5 text-xs text-zinc-400">
      <span className="font-semibold text-zinc-200">Caption correction</span>
      <p className="mt-1">Double-click a transcript word to correct it. Writing timed captions requires the updated video engine.</p>
    </div>
  );
  if (cues === null) return (
    <div className="shrink-0 rounded-xl border border-orange-400/30 bg-orange-400/[0.07] p-3 text-xs">
      <div className="flex items-center gap-2 font-semibold text-white"><Captions className="h-4 w-4 text-orange-300" /> Edit on-video captions</div>
      <p className="mt-1 leading-relaxed text-zinc-400">Fix whole phrases, add missing subtitles, adjust when they appear, or write your own.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {words.length > 0 && <button type="button" disabled={busy} onClick={loadAuto} className="inline-flex items-center gap-1.5 rounded-lg bg-orange-400 px-2.5 py-1.5 font-semibold text-black disabled:opacity-40"><Pencil className="h-3.5 w-3.5" /> Edit auto captions</button>}
        <button type="button" disabled={busy} onClick={() => change([])} className={button}><Plus className="h-3.5 w-3.5" /> Write my own</button>
        {savedCues !== null && <button type="button" disabled={busy} onClick={() => change(savedCues)} className={button}>Load last saved captions</button>}
        {words.length > 0 && translateMenu(busy)}
      </div>
      {translatingHint}
      {!words.length && <p className="mt-2 text-zinc-400">No speech was detected. You can still add captions manually.</p>}
      {notice && <p role="status" className="mt-2 text-amber-200">{notice}</p>}
    </div>
  );
  const active = sourceTime === null ? undefined : activeCaption(cues, sourceTime);
  const patch = (index: number, patch: Partial<CaptionSegmentItem>) => {
    setNotice('');
    onChange(cues.map((cue, i) => i === index ? { ...cue, ...patch } : cue));
  };
  const add = () => {
    const cue = nextCaptionCue(cues, clip, sourceTime ?? clip.start);
    if (!cue) {
      setNotice('No open time range remains. Shorten or delete an existing caption first.');
      return;
    }
    // Append without reordering while editing. Render requests sort chronologically.
    pendingFocus.current = cues.length;
    change([...cues, cue]);
    onSeek(cue.start);
  };
  const time = (value: string) => {
    if (!value.trim()) return Number.NaN;
    const source = clip.start + Number(value);
    return Math.abs(source - clip.end) < 1e-8 ? clip.end : source;
  };
  const disabled = busy || !supported;
  return (
    <section aria-label="Manual captions" className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="shrink-0 rounded-xl border border-orange-400/30 bg-orange-400/[0.07] p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <h3 className="flex items-center gap-1.5 font-semibold text-white"><Captions className="h-4 w-4 text-orange-300" /> Manual captions</h3>
          <span className="font-mono text-[10px] text-orange-300">{cues.length}/{MAX_CAPTION_CUES}</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">Type the exact words below. Seconds are relative to the original clip; cuts and reordered segments follow your caption timing when rendered.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={disabled || cues.length >= MAX_CAPTION_CUES} onClick={add} className="inline-flex items-center gap-1 rounded-lg bg-orange-400 px-2.5 py-1.5 text-xs font-semibold text-black disabled:opacity-40"><Plus className="h-3.5 w-3.5" /> Add caption{sourceTime !== null ? ' at playhead' : ''}</button>
          <button type="button" disabled={disabled || previewBusy} onClick={onCleanPreview} className={button}>
            {previewBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Captions className="h-3 w-3" />}
            {previewBusy ? 'Preparing preview…' : cleanPreview ? 'Preview source' : 'Preview source video'}
          </button>
          {previewBusy && <button type="button" onClick={onCancelPreview} className={button}>Cancel preview</button>}
          <button type="button" disabled={busy} onClick={() => change(null)} className={button}><RotateCcw className="h-3 w-3" /> Use auto captions</button>
          {!!cues.length && <button type="button" disabled={disabled} onClick={() => change([])} className={button}>Clear all</button>}
          {!!cues.length && translateMenu(disabled || !!validation)}
        </div>
        {translatingHint}
        <p className="mt-2 text-[10px] leading-relaxed text-zinc-400">{p.keepSourceText ? 'Edits update the transcript and subtitle files, not words already visible in the original footage.' : cleanPreview ? 'Live caption preview is approximate. Save & Render shows the final styled subtitles.' : 'Preview source video without earlier CLIPEX overlays. Text already baked into the footage stays visible.'}</p>
      </div>
      {!supported && <p role="alert" className="rounded-lg border border-amber-400/25 p-2 text-xs text-amber-200">The video engine no longer supports manual captions. Export is blocked until it is updated or you return to auto captions.</p>}
      <div className="shrink-0 rounded-lg border border-white/10 bg-black/30 p-2" aria-label="Caption at playhead">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Caption at playhead</p>
        <p className="mt-1 break-words whitespace-pre-wrap text-xs text-white">{active?.text || (sourceTime === null ? 'Select an original caption or open a clean preview.' : 'No manual caption at this time.')}</p>
      </div>
      {(notice || validation) && <p role="status" className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-400/10 p-2 text-xs text-amber-200">{notice || validation}</p>}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {cues.length === 0 && <div className="rounded-xl border border-dashed border-white/15 p-4 text-center text-xs text-zinc-400">No manual subtitles yet. Add a caption, or render without adding subtitles.</div>}
        {cues.map((cue, index) => (
          <div key={index} className={`space-y-2 rounded-xl border p-2.5 ${active === cue ? 'border-orange-400/50 bg-orange-400/10' : 'border-white/10 bg-black/25'}`}>
            <div className="flex items-center justify-between gap-2">
              <button type="button" disabled={busy || !Number.isFinite(cue.start)} onClick={() => onSeek(Math.max(clip.start, Math.min(clip.end, cue.start)))} className="font-mono text-[11px] font-semibold text-orange-300 hover:underline disabled:opacity-40">#{index + 1} · Seek</button>
              <button type="button" aria-label={`Delete caption ${index + 1}`} disabled={disabled} onClick={() => change(cues.filter((_, i) => i !== index))} className="rounded p-1 text-rose-300 hover:bg-rose-400/15 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
            <textarea ref={(el) => { fields.current[index] = el; }} aria-label={`Caption ${index + 1} text`} disabled={disabled} value={cue.text} maxLength={MAX_CAPTION_TEXT} placeholder="Write the words to appear on screen" rows={2} onFocus={onHistory} onChange={(e) => patch(index, { text: e.target.value })} className={`${field} resize-y break-words`} />
            <div className="grid grid-cols-2 gap-2">
              {(['start', 'end'] as const).map((edge) => (
                <label key={edge} className="min-w-0 text-[10px] capitalize text-zinc-400">{edge} (s)
                  <input type="number" step="any" min={0} max={clip.end - clip.start} aria-label={`Caption ${index + 1} ${edge} seconds`} disabled={disabled} value={captionTime(cue[edge], clip.start)} onFocus={onHistory} onChange={(e) => patch(index, { [edge]: time(e.target.value) })} className={`mt-1 ${field}`} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
