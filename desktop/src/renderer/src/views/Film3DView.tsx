import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Copy, Download, FileUp, Film as FilmIcon, ListChecks, Loader2, Mic, Pause, Play, Plus, Redo2, Scissors, Sparkles, Square, Trash2, Undo2, Upload, X } from 'lucide-react';
import * as api from '../lib/api';
import { cloudAiApi, type CloudProviderId, type CloudStatus } from '../lib/cloudAi';
import type { Capabilities, StudioVoice } from '../lib/types';
import { CAST } from '../toon/cast';
import { act, addPerson, addScene, addThen, copyScene, editScene, feel, moveScene, moveTo, propOf, recast, removePerson, removeScene, secondsOf, setProp, speaks } from '../toon/edit';
import { CUP_FILM } from '../toon/cup.film';
import { ENGINE_FILM } from '../toon/engine.film';
import { MOODS, type Mood } from '../toon/face';
import { MAX_SECONDS, voiceOf, wordsOf, type Aspect, type Cut, type Film, type FilmScene, type Look, type Music, type PlaceName, type ShotName } from '../toon/film';
import { planFreestyle } from '../toon/freestyle';
import { LANTERN } from '../toon/lantern.film';
import type { LightName } from '../toon/lights';
import { MOVES, TRAVEL, type MoveName } from '../toon/moves';
import { narrate, ownVoice, unspoken } from '../toon/narrate';
import { loadFont } from '../toon/overlay';
import { newId, planFilm, VOICES, type CameraStyle } from '../toon/plan';
import { Player } from '../toon/player';
import { PROP_NAMES, type PropName } from '../toon/props';
import { readFilm } from '../toon/read';
import { checkFilm, checkStory, fixAll, type Note, type Review } from '../toon/review';
import { renderFilm, type Progress, type RenderResult, type Size } from '../toon/render';
import { deleteFilm, listFilms, saveFilm, sceneStore, type SavedFilm, type SavedVoice } from '../toon/store';

type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;
type Voices = Record<string, SavedVoice>;

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-orange-400';
const FIELD = `w-full rounded-lg border border-white/10 bg-layer-2 px-2.5 py-2 text-xs text-white focus:border-orange-400 ${FOCUS}`;
const BUTTON = `inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-layer-2 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS}`;
const MAIN = `inline-flex items-center justify-center gap-2 rounded-xl bg-orange-400 px-4 py-2.5 text-sm font-semibold text-black hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const ICON = `grid h-8 w-8 place-items-center rounded-lg text-zinc-300 hover:bg-white/[0.07] hover:text-white disabled:opacity-35 ${FOCUS}`;

const PLACE_NAMES: Record<PlaceName, string> = { studio: 'Studio stage', meadow: 'Meadow', city: 'City street', canyon: 'Canyon', engine: 'Engine cutaway' };
const LIGHT_NAMES: Record<LightName, string> = { day: 'Day', golden: 'Golden hour', sunset: 'Sunset', dusk: 'Dusk', night: 'Night', dramatic: 'Dramatic cinema', studio: 'Studio' };
const SHOT_NAMES: Record<ShotName, string> = { wide: 'Wide', medium: 'Medium', close: 'Close-up', low: 'Low angle', side: 'From the side', orbit: 'Circle around', behind: 'From behind', present: 'Beside an object' };
const CUT_NAMES: Record<Cut, string> = { cut: 'Straight cut', dissolve: 'Dissolve', whip: 'Whip pan', flash: 'Flash', fade: 'Fade', zoom: 'Zoom', iris: 'Circle' };
const LOOK_NAMES: Record<Look, string> = { cinema: 'Cinematic 3D', stickman: 'Pro Stickman', cartoon: 'Stylized 3D', retro: 'Retro console' };
const CAMERA_NAMES: Record<CameraStyle, string> = { cinematic: 'Cinematic lens', dynamic: 'Dynamic motion', intimate: 'Intimate portrait' };
const MUSIC_NAMES: Record<Music, string> = { hopeful: 'Hopeful', bright: 'Bright', tense: 'Tense', none: 'No music' };
const CAPTION_NAMES: Record<Film['captions']['style'], string> = { pop: 'Pop', clean: 'Clean', box: 'Box', none: 'No captions' };
const MOVE_NAMES: Partial<Record<MoveName, string>> = { stand: 'Stand', talk: 'Talk', wave: 'Wave', point: 'Point', present: 'Present', shrug: 'Shrug', think: 'Think', proud: 'Proud', cheer: 'Cheer', startle: 'Jump back', scared: 'Scared', sad: 'Sad', lookup: 'Look up', reach: 'Reach', sit: 'Sit', slump: 'Slump' };
const COLORS = ['#ffd23e', '#ff6b3d', '#4cc3ff', '#7be07b', '#ff7fb0', '#ffffff'];
const TITLE_AT: Array<[string, number]> = [['Top', 0.13], ['Middle', 0.45], ['Bottom', 0.86]];
const wide = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

const plain = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const fileName = (film: Film): string => film.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'clipex-film';
/** Recordings made for other words are left out, so nobody hears the old line. */
const current = (film: Film, voices: Voices): Voices => {
  const stale = new Set(unspoken(film, voices).map((i) => film.scenes[i]!.id));
  return Object.fromEntries(Object.entries(voices).filter(([id]) => !stale.has(id)));
};
const isLocalVoice = (voice: StudioVoice): boolean =>
  Boolean(voice.local) || voice.id.startsWith('local:') || voice.id.startsWith('windows:');
function localCastVoices(list: readonly StudioVoice[]): Record<string, Film['voice']> | null {
  const locals = list.filter(isLocalVoice);
  if (!locals.length) return null;
  const byId = new Map(locals.map((v) => [v.id, v]));
  const pickVoice = (preferred: readonly string[], gender: 'male' | 'female', offset: number): string => {
    for (const id of preferred) if (byId.has(id)) return id;
    const same = locals.filter((v) => v.gender === gender);
    return (same[offset % same.length] ?? locals[offset % locals.length] ?? locals[0]!).id;
  };
  return {
    milo: { ...VOICES.milo!, id: pickVoice(['local:kokoro:am_michael', 'local:kokoro:am_adam'], 'male', 0) },
    bea: { ...VOICES.bea!, id: pickVoice(['local:kokoro:af_heart', 'local:kokoro:af_bella'], 'female', 0) },
    otto: { ...VOICES.otto!, id: pickVoice(['local:kokoro:am_adam', 'local:kokoro:bm_george', 'local:kokoro:am_michael'], 'male', 1) },
    juno: { ...VOICES.juno!, id: pickVoice(['local:kokoro:af_bella', 'local:kokoro:bf_emma', 'local:kokoro:af_heart'], 'female', 1) },
  };
}
function applyLocalVoices(film: Film, list: readonly StudioVoice[]): Film {
  const map = localCastVoices(list);
  if (!map) return film;
  const available = new Set(list.map((v) => v.id));
  const byEdgeId: Record<string, Film['voice']> = {
    [VOICES.milo!.id]: map.milo!,
    [VOICES.bea!.id]: map.bea!,
    [VOICES.otto!.id]: map.otto!,
    [VOICES.juno!.id]: map.juno!,
  };
  const resolve = (currentVoice: Film['voice'], castId?: string): Film['voice'] => {
    if (available.has(currentVoice.id) && (currentVoice.id.startsWith('local:') || currentVoice.id.startsWith('windows:'))) {
      return currentVoice;
    }
    const mapped = (castId && map[castId]) || byEdgeId[currentVoice.id] || map.milo!;
    return { ...currentVoice, id: mapped.id };
  };
  return {
    ...film,
    voice: resolve(film.voice, film.cast[0]?.id),
    cast: film.cast.map((c) => (c.voice ? { ...c, voice: resolve(c.voice, c.id) } : c)),
  };
}

function Choice<V extends string>({ label, value, options, onChange, extra }: { label: string; value: V | ''; options: Partial<Record<V, string>>; onChange: (value: V) => void; extra?: string }) {
  return (
    <label className="block min-w-0 text-xs text-zinc-400">
      {label}
      <select className={`${FIELD} mt-1`} value={value} onChange={(event) => onChange(event.target.value as V)}>
        {value === '' ? <option value="">{extra}</option> : null}
        {(Object.entries(options) as Array<[V, string]>).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </label>
  );
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5 border-t border-white/10 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-medium text-white">{title}</h3>
      {children}
    </section>
  );
}

export interface Film3DProps {
  owner: string;
  caps: Capabilities | null;
  offline: boolean;
  nativeCloud?: boolean;
  initialScript?: string;
  initialKind?: 'stickman' | 'freestyle';
  onKindChange?: (kind: 'stickman' | 'freestyle') => void;
  onOpenAiSettings?: () => void;
  onOpenInEditor?: (projectId: string) => void;
  onNotify: Notify;
}

export function Film3DView(props: Film3DProps) {
  const [open, setOpen] = useState<SavedFilm | null>(null);
  // Choosing the other film mode returns to its start page; the open storyboard saves itself.
  useEffect(() => setOpen(null), [props.initialKind]);
  return open
    ? <Storyboard key={open.film.id} {...props} start={open} onClose={() => setOpen(null)} />
    : <Start {...props} onOpen={(film, voices = {}) => setOpen({ film, voices, saved: 0 })} />;
}

function Start({ owner, caps, offline, nativeCloud = false, initialScript = '', initialKind = 'stickman', onKindChange, onOpenAiSettings, onNotify, onOpen }: Film3DProps & { onOpen: (film: Film, voices?: Voices) => void }) {
  const [script, setScript] = useState(initialScript);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'stickman' | 'freestyle'>(initialKind);
  const [host, setHost] = useState('auto');
  const [place, setPlace] = useState<PlaceName | 'auto'>('auto');
  const [light, setLight] = useState<LightName | 'auto'>('auto');
  const [camera, setCamera] = useState<CameraStyle>('cinematic');
  const [aspect, setAspect] = useState<Aspect>('9:16');
  const [look, setLook] = useState<Look>('cinema');
  const [films, setFilms] = useState<SavedFilm[]>([]);
  const [voiceList, setVoiceList] = useState<StudioVoice[]>([]);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus | null>(null);
  const [directorChoice, setDirectorChoice] = useState<'local' | CloudProviderId>('local');
  const [problem, setProblem] = useState('');
  const [writing, setWriting] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    setKind(initialKind);
  }, [initialKind]);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  useEffect(() => {
    if (!nativeCloud || offline) {
      setCloudStatus(null);
      setDirectorChoice('local');
      return undefined;
    }
    let active = true;
    void cloudAiApi.status().then((value) => { if (active) setCloudStatus(value); }).catch(() => undefined);
    return () => { active = false; };
  }, [nativeCloud, offline]);
  const refresh = useCallback(() => {
    listFilms(owner).then((list) => alive.current && setFilms(list)).catch((error: unknown) => alive.current && setProblem(plain(error)));
  }, [owner]);
  useEffect(refresh, [refresh]);
  const canSpeak = Boolean((caps?.features?.voice_studio || caps?.features?.film_studio) && !offline);
  useEffect(() => {
    if (!canSpeak) return undefined;
    let on = true;
    api.listStudioVoices().then((list) => on && setVoiceList(list.voices)).catch(() => undefined);
    return () => void (on = false);
  }, [canSpeak]);
  const hasLocalVoices = useMemo(() => voiceList.some(isLocalVoice), [voiceList]);
  const savedDirectors = useMemo(
    () => (cloudStatus?.providers || []).filter((p) => p.configured),
    [cloudStatus],
  );
  const localWriter = caps?.features?.script_writer === true;
  const showWriters = !offline && (localWriter || savedDirectors.length > 0);
  const canWrite = !offline && (directorChoice === 'local' ? localWriter : savedDirectors.some((p) => p.id === directorChoice));
  const words = wordsOf(script).length;

  const create = (): void => {
    try {
      const localMap = localCastVoices(voiceList);
      const narratorId = host === 'auto' ? 'bea' : host;
      const planned = kind === 'freestyle'
        ? planFreestyle(script, { title, place, light, aspect, look, voice: localMap?.[narratorId] ?? VOICES[narratorId] })
        : applyLocalVoices(planFilm(script, { title, host, place, light, camera, aspect, look }), voiceList);
      onOpen(planned);
    } catch (error) {
      setProblem(plain(error));
    }
  };
  const write = async (): Promise<void> => {
    if (!canWrite) return;
    const cloudProvider = directorChoice === 'local' ? null : savedDirectors.find((p) => p.id === directorChoice) || null;
    if (directorChoice !== 'local' && !cloudProvider) {
      setProblem('Save an AI Director key in AI settings first, or choose the free local writer.');
      return;
    }
    if (cloudProvider && !window.confirm(
      `Send this 3D film idea text to ${cloudProvider.label} (${cloudProvider.host}) using ${cloudProvider.model}?\n\n` +
      `AI Director sends typed text only (no video, images, or audio). Up to ${cloudStatus?.max_output_tokens || 4096} output tokens; ` +
      `your selected provider may charge your own API account. No automatic retry or fallback. Your 3D film still renders locally for free.`,
    )) {
      return;
    }
    setWriting(true);
    setProblem('');
    try {
      let draft = cloudProvider
        ? await cloudAiApi.start(
            cloudProvider,
            script,
            40,
            { style: 'story', tone: 'friendly', language: 'English', mode: 'generate', scene_count: 5 },
            cloudStatus?.owner_scope || '',
          )
        : await api.startScriptDraft(script, 40, { style: 'story', tone: 'friendly', language: 'English', mode: 'generate' });
      while (draft.status === 'working' && alive.current) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        draft = cloudProvider ? await cloudAiApi.get(draft.id) : await api.getScriptDraft(draft.id);
      }
      if (!alive.current) return;
      if (draft.status !== 'done' || !draft.result) throw new Error(draft.error ?? 'The script could not be written. Try again.');
      const { hook, script: body, title: name } = draft.result;
      setScript(body.toLowerCase().startsWith(hook.toLowerCase().slice(0, 20)) ? body : `${hook}\n${body}`);
      if (!title) setTitle(name);
    } catch (error) {
      if (alive.current) setProblem(plain(error));
    } finally {
      if (alive.current) setWriting(false);
    }
  };
  const openFile = async (file: File): Promise<void> => {
    try {
      if (file.size > 2_000_000) throw new Error('That file is too large to be a storyboard.');
      const film = readFilm(JSON.parse(await file.text()));
      onOpen({ ...film, id: newId() });
    } catch (error) {
      setProblem(error instanceof SyntaxError ? 'That file is not a CLIPEX storyboard.' : plain(error));
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">3D films</h2>
          <p className="mt-1 text-sm text-zinc-400">Paste a script and get an animated 3D film with a voice, captions, music and sound effects. Free local Three.js rendering is unlimited and default.</p>
        </div>
        <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-medium text-emerald-200">Free local 3D · Unlimited</span>
      </div>
      {problem ? <p role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{problem}<button type="button" aria-label="Dismiss" onClick={() => setProblem('')} className={`rounded ${FOCUS}`}><X className="h-4 w-4" /></button></p> : null}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Kind of film</legend>
          {([['stickman', 'Stickman', 'Cinematic 3D characters or Pro Stickman act out your script with lip sync and camera direction.'], ['freestyle', 'Freestyle', 'A narrator over 3D objects and cinematic environments. Good for lessons and product videos.']] as const).map(([id, name, about]) => (
            <label key={id} className={`cursor-pointer rounded-xl border p-3 focus-within:ring-2 focus-within:ring-orange-400 ${kind === id ? 'border-orange-400 bg-orange-400/10' : 'border-white/10 hover:border-white/25'}`}>
              <input type="radio" name="film-kind" className="sr-only" checked={kind === id} onChange={() => { setKind(id); onKindChange?.(id); }} />
              <span className="block text-sm font-semibold text-white">{name}</span>
              <span className="mt-0.5 block text-xs text-zinc-400">{about}</span>
            </label>
          ))}
        </fieldset>
        <label className="block text-xs font-medium text-zinc-300">
          Script
          <textarea value={script} rows={8} maxLength={6000} onChange={(event) => setScript(event.target.value)} placeholder={kind === 'freestyle' ? 'Name the things you want to see, like a solar panel, a phone or the city at night.\nEach one appears as the narrator says it.' : 'Every scene is one or two short sentences.\nTo have people talk, start a line with a name: “Bea: Did you hear that?”'} className={`mt-2 w-full resize-y rounded-xl border border-white/10 bg-layer-2 p-3 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-orange-400 ${FOCUS}`} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs text-zinc-400">Title<input className={`${FIELD} mt-1`} value={title} maxLength={60} placeholder="Shown on the first scene" onChange={(event) => setTitle(event.target.value)} /></label>
          <Choice label="Look" value={look} options={LOOK_NAMES} onChange={setLook} />
          <Choice label={kind === 'freestyle' ? 'Narrator voice' : 'Character'} value={host} options={{ auto: kind === 'freestyle' ? 'Director default' : 'Auto (Director)', ...Object.fromEntries(Object.values(CAST).map((c) => [c.id, c.name])) }} onChange={setHost} />
          <Choice label="Shape" value={aspect} options={{ '9:16': 'Vertical 9:16', '16:9': 'Wide 16:9' }} onChange={setAspect} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Choice label="Place" value={place} options={{ auto: 'From the script', ...PLACE_NAMES }} onChange={setPlace} />
          <Choice label="Lighting" value={light} options={{ auto: 'From the script', ...LIGHT_NAMES }} onChange={setLight} />
          {kind === 'stickman'
            ? <Choice label="Camera style" value={camera} options={CAMERA_NAMES} onChange={setCamera} />
            : <div className="flex items-end pb-1 text-xs text-zinc-400">Director matches lens depth, lighting and pacing to each beat.</div>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={MAIN} disabled={!words || writing} onClick={create}><FilmIcon className="h-4 w-4" /> Create storyboard</button>
          {showWriters ? (
            <>
              {nativeCloud && savedDirectors.length ? (
                <select
                  aria-label="Script writer provider"
                  value={directorChoice}
                  disabled={writing}
                  onChange={(event) => setDirectorChoice(event.target.value as 'local' | CloudProviderId)}
                  className={`rounded-xl border border-white/10 bg-layer-2 px-3 py-2 text-xs text-zinc-100 ${FOCUS}`}
                >
                  <option value="local">Local writer ({localWriter ? 'Free default' : 'Unavailable'})</option>
                  {savedDirectors.map((p) => (
                    <option key={p.id} value={p.id}>
                      AI Director: {p.label} ({p.model})
                    </option>
                  ))}
                </select>
              ) : null}
              <button type="button" className={BUTTON} disabled={!canWrite || !words || writing} onClick={() => void write()}>{writing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {writing ? 'Writing…' : directorChoice === 'local' ? 'Write a script from this idea' : 'Plan script with AI Director'}</button>
            </>
          ) : null}
          {nativeCloud && onOpenAiSettings ? <button type="button" className={BUTTON} onClick={onOpenAiSettings}>AI Connections</button> : null}
          <button type="button" className={BUTTON} onClick={() => picker.current?.click()}><FileUp className="h-4 w-4" /> Open a storyboard file</button>
          <input ref={picker} type="file" accept="application/json,.json" className="hidden" aria-label="Storyboard file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void openFile(file); }} />
          {words ? <span className="text-xs text-zinc-400">About {Math.max(3, Math.round(words / 2.5))} seconds</span> : null}
        </div>
      </section>
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-white">Start from a finished film</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {([[LANTERN, 'A story with a falling bridge, a jump and fireflies.'], [CUP_FILM, 'Two friends talk about coffee and savings.'], [ENGINE_FILM, 'An explainer with a cutaway engine that really runs.']] as const).map(([film, about]) => (
            <button type="button" key={film.id} onClick={() => onOpen(applyLocalVoices({ ...structuredClone(film), id: newId() }, voiceList))} className={`rounded-2xl border border-white/[0.08] bg-layer-1 p-4 text-left hover:border-white/25 ${FOCUS}`}>
              <span className="block text-sm font-semibold text-white">{film.title}</span>
              <span className="mt-1 block text-xs text-zinc-400">{about} {film.scenes.length} scenes.</span>
            </button>
          ))}
        </div>
      </section>
      {films.length ? (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Your films</h3>
          <ul className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-layer-1">
            {films.map(({ film, voices, saved }) => (
              <li key={film.id} className="flex items-center gap-3 px-4 py-3">
                <button type="button" onClick={() => onOpen(film, voices)} className={`min-w-0 flex-1 rounded text-left ${FOCUS}`}>
                  <span className="block truncate text-sm font-medium text-white">{film.title}</span>
                  <span className="text-xs text-zinc-400">{film.scenes.length} scenes, {clock(secondsOf(film, voices))}, saved {new Date(saved).toLocaleString()}</span>
                </button>
                <button type="button" aria-label={`Delete ${film.title}`} title="Delete" className={ICON} onClick={() => { if (window.confirm(`Delete “${film.title}” from this device? This cannot be undone.`)) deleteFilm(owner, film.id).then(refresh).catch((error: unknown) => onNotify(plain(error), 'error')); }}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="text-xs text-zinc-500">Films are drawn and saved on this device. {canSpeak ? (hasLocalVoices ? 'Voices are generated locally on this device.' : 'Voices use your configured CLIPEX voice service.') : 'You can record or upload your own voice for each scene.'}</p>
    </div>
  );
}

function Storyboard({ owner, caps, offline, start, onClose, onOpenInEditor, onNotify }: Film3DProps & { start: SavedFilm; onClose: () => void }) {
  const [film, setFilm] = useState(start.film);
  const [voices, setVoices] = useState<Voices>(start.voices);
  const [active, setActive] = useState(start.film.scenes[0]!.id);
  const [tab, setTab] = useState<'scene' | 'film' | 'check'>('scene');
  const [checking, setChecking] = useState<number | null>(null);
  const [checked, setChecked] = useState<{ film: Film; voices: Voices; review: Review } | null>(null);
  const [past, setPast] = useState<Film[]>([]);
  const [future, setFuture] = useState<Film[]>([]);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [loadingSound, setLoadingSound] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, { of: string; image: string }>>({});
  const [problem, setProblem] = useState('');
  const [talking, setTalking] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<{ film: Film; voices: Voices; size: Size; made: RenderResult; url: string } | null>(null);
  const [size, setSize] = useState<Size>('1080p');
  const [opening, setOpening] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [round, setRound] = useState(0);
  const [recording, setRecording] = useState<MediaRecorder | null>(null);
  const [voiceList, setVoiceList] = useState<StudioVoice[]>([]);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null);
  const abort = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const upload = useRef<HTMLInputElement>(null);
  const merge = useRef({ key: '', at: 0 });
  const unsaved = useRef<(() => Promise<unknown>) | null>(null);
  const heard = useMemo(() => current(film, voices), [film, voices]);
  const live = useRef({ film, voices, heard });
  live.current = { film, voices, heard };

  const canSpeak = Boolean((caps?.features?.voice_studio || caps?.features?.film_studio) && !offline);
  const canOpenInEditor = Boolean(onOpenInEditor && caps?.features?.film_studio === true && !offline);
  const missing = useMemo(() => unspoken(film, voices), [film, voices]);
  const index = Math.max(0, film.scenes.findIndex((s) => s.id === active));
  const scene = film.scenes[index]!;
  const total = secondsOf(film, heard);
  const busy = progress !== null || checking !== null;
  const review = checked && checked.film === film && checked.voices === voices ? checked.review : null;
  // The storyboard is checked after every change; the picture only when asked.
  const notes: Note[] = useMemo(() => (tab === 'check' ? (review ?? checkStory(film, heard)).notes : []), [tab, review, film, heard]);

  /** `key` joins quick changes to one control into a single undo step. */
  const change = useCallback((next: Film | ((film: Film) => Film), key = ''): void => {
    const before = live.current.film;
    const after = typeof next === 'function' ? next(before) : next;
    if (after === before) return;
    const now = Date.now();
    const joined = key !== '' && merge.current.key === key && now - merge.current.at < 1200;
    merge.current = { key, at: now };
    if (!joined) setPast((list) => [...list.slice(-60), before]);
    setFuture([]);
    live.current.film = after;
    setFilm(after);
  }, []);
  const edit = (update: Partial<FilmScene> | ((scene: FilmScene) => FilmScene), key = ''): void => change((f) => editScene(f, scene.id, update), key && `${scene.id}:${key}`);
  const step = useCallback((back: boolean): void => {
    const from = back ? past : future;
    const target = from[back ? from.length - 1 : 0];
    if (!target) return;
    merge.current.key = '';
    setPast((list) => (back ? list.slice(0, -1) : [...list, live.current.film]));
    setFuture((list) => (back ? [live.current.film, ...list] : list.slice(1)));
    setFilm(target);
  }, [past, future]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
    };
  }, []);

  // The drawing surface. A lost graphics context gets a new one.
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.className = 'block h-full w-full object-contain';
    let made: Player;
    let open = true;
    try {
      made = new Player(canvas);
    } catch (error) {
      setProblem(plain(error));
      return undefined;
    }
    const surface = made.movie.stage.canvas;
    const lost = (): void => {
      if (open) window.setTimeout(() => open && setRound((n) => n + 1), 400);
    };
    surface.addEventListener('webglcontextlost', lost);
    made.onTime = (at, on) => {
      setTime(at);
      setPlaying(on);
      if (on) setActive(live.current.film.scenes[made.movie.locate(at).index]?.id ?? '');
    };
    frame.current?.append(canvas);
    loadFont().then(() => {
      if (!open) return;
      player.current = made;
      made.load(live.current.film, live.current.heard);
      made.open(0);
    }).catch((error: unknown) => open && setProblem(plain(error)));
    return () => {
      open = false;
      player.current = null;
      surface.removeEventListener('webglcontextlost', lost);
      canvas.remove();
      made.dispose();
    };
  }, [round]);

  // Every change redraws the scene being edited and is saved on this device.
  useEffect(() => {
    if (busy) return undefined;
    const id = window.setTimeout(() => {
      try {
        player.current?.load(film, heard);
        setProblem('');
      } catch (error) {
        setProblem(plain(error));
      }
    }, 60);
    return () => window.clearTimeout(id);
  }, [film, heard, busy]);
  useEffect(() => {
    setSaveState('saving');
    const save = (): Promise<unknown> => saveFilm(owner, film, voices);
    unsaved.current = save;
    const id = window.setTimeout(() => {
      unsaved.current = null;
      save().then(() => alive.current && setSaveState('saved')).catch((error: unknown) => {
        if (!alive.current) return;
        setSaveState('failed');
        onNotify(plain(error), 'error');
      });
    }, 500);
    return () => window.clearTimeout(id);
  }, [film, voices, owner, onNotify]);
  // Leaving within the autosave delay must not drop the last change.
  useEffect(() => () => {
    unsaved.current?.().catch((error: unknown) => onNotify(plain(error), 'error'));
    unsaved.current = null;
  }, [onNotify]);

  // Storyboard pictures are drawn while nothing else needs the graphics card.
  useEffect(() => {
    if (busy || playing) return undefined;
    let id = 0;
    const next = (): void => {
      const p = player.current;
      const todo = film.scenes.findIndex((s) => thumbsRef.current[s.id]?.of !== JSON.stringify([s, film.look, film.cast, film.aspect]));
      if (!p || todo < 0) return;
      const s = film.scenes[todo]!;
      let image = '';
      try {
        image = p.thumbnail(todo);
        p.show();
      } catch {
        // The preview already explains what went wrong.
      }
      const entry = { of: JSON.stringify([s, film.look, film.cast, film.aspect]), image };
      thumbsRef.current = { ...thumbsRef.current, [s.id]: entry };
      setThumbs(thumbsRef.current);
      id = window.setTimeout(next, 30);
    };
    id = window.setTimeout(next, 450);
    return () => window.clearTimeout(id);
  }, [film, heard, busy, playing, round]);
  const thumbsRef = useRef(thumbs);

  useEffect(() => {
    if (!canSpeak) {
      setVoicesLoaded(false);
      return undefined;
    }
    let on = true;
    api.listStudioVoices()
      .then((list) => {
        if (!on) return;
        setVoiceList(list.voices);
        // If this film has no voice recordings yet and local voices exist, bind default voices to local TTS.
        if (!Object.keys(live.current.voices).length && list.voices.some(isLocalVoice)) {
          const next = applyLocalVoices(live.current.film, list.voices);
          if (next.voice.id !== live.current.film.voice.id || next.cast.some((c, i) => c.voice?.id !== live.current.film.cast[i]?.voice?.id)) {
            live.current.film = next;
            setFilm(next);
          }
        }
        setVoicesLoaded(true);
      })
      .catch(() => {
        if (on) setVoicesLoaded(true);
      });
    return () => void (on = false);
  }, [canSpeak]);

  const speakAll = useCallback(async (): Promise<Voices> => {
    const { film: now, voices: have } = live.current;
    if (!canSpeak || !unspoken(now, have).length) return have;
    setTalking(true);
    try {
      const made = await narrate(now, have, api.narrateLines);
      if (alive.current) {
        // Keep recordings that were added while these were being made.
        const merged = { ...made, ...Object.fromEntries(Object.entries(live.current.voices).filter(([id, v]) => v !== have[id])) };
        live.current.voices = merged;
        setVoices(merged);
        return merged;
      }
      return made;
    } finally {
      if (alive.current) setTalking(false);
    }
  }, [canSpeak]);
  // A new film gets its voices straight away once available voices are known.
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current || !canSpeak || !voicesLoaded) return;
    greeted.current = true;
    speakAll().catch((error: unknown) => alive.current && onNotify(`${plain(error)} You can still edit and export without a voice.`, 'error'));
  }, [canSpeak, voicesLoaded, speakAll, onNotify]);

  const goTo = (id: string): void => {
    setActive(id);
    const at = film.scenes.findIndex((s) => s.id === id);
    if (!busy) player.current?.open(at);
  };
  const toggle = useCallback(async (): Promise<void> => {
    const p = player.current;
    if (!p || busy || loadingSound) return;
    if (p.playing) return p.pause();
    setLoadingSound(true);
    try {
      await p.play();
    } catch (error) {
      onNotify(plain(error), 'error');
    } finally {
      setLoadingSound(false);
    }
  }, [busy, loadingSound, onNotify]);
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, button, [contenteditable]') && !((event.ctrlKey || event.metaKey) && target.closest('button, select'))) return;
      if (event.code === 'Space') {
        event.preventDefault();
        void toggle();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !busy) {
        event.preventDefault();
        step(!event.shiftKey);
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [toggle, step, busy]);

  const exportFilm = async (): Promise<{ made: RenderResult; film: Film } | null> => {
    const p = player.current;
    if (!p || busy) return null;
    p.pause();
    const control = new AbortController();
    abort.current = control;
    setProgress({ phase: 'picture', done: 0, scene: 0, scenes: film.scenes.length });
    try {
      let spoken = voices;
      try {
        spoken = await speakAll();
      } catch (error) {
        throw new Error(`${plain(error)} Check your local voice engine and export again, or record your own voice.`);
      }
      const now = live.current.film;
      if (secondsOf(now, current(now, spoken)) > MAX_SECONDS) throw new Error(`Films can be up to ${MAX_SECONDS / 60} minutes long. Remove a few scenes.`);
      const made = await renderFilm(p.movie, now, current(now, spoken), { size, signal: control.signal, store: sceneStore(owner), onProgress: (value) => alive.current && !control.signal.aborted && setProgress(value) });
      if (!alive.current) return null;
      setResult((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { film: now, voices: spoken, size, made, url: URL.createObjectURL(made.blob) };
      });
      return { made, film: now };
    } catch (error) {
      if ((error as Error).name !== 'AbortError' && alive.current) onNotify(plain(error), 'error');
      return null;
    } finally {
      if (alive.current) {
        setProgress(null);
        if (player.current === p) p.restore();
      }
    }
  };
  const check = async (target: Film = film): Promise<void> => {
    const p = player.current;
    if (!p || busy) return;
    p.pause();
    const control = new AbortController();
    abort.current = control;
    setChecking(0);
    try {
      const made = await checkFilm(p.movie, target, current(target, voices), { signal: control.signal, onProgress: (done) => alive.current && setChecking(done) });
      if (alive.current) setChecked({ film: target, voices, review: made });
    } catch (error) {
      if ((error as Error).name !== 'AbortError' && alive.current) onNotify(plain(error), 'error');
    } finally {
      if (alive.current) {
        setChecking(null);
        if (player.current === p) p.restore();
      }
    }
  };
  const repair = (list: readonly Note[]): void => {
    const next = fixAll(film, list);
    change(next);
    // Measured before, so measure the repaired film too.
    if (review) void check(next);
  };
  const ready = result && result.film === film && result.voices === voices && result.size === size ? result : null;
  const resultUrl = useRef<string | null>(null);
  resultUrl.current = result?.url ?? null;
  useEffect(() => () => void (resultUrl.current && URL.revokeObjectURL(resultUrl.current)), []);

  const toEditor = async (): Promise<void> => {
    if (!ready || !onOpenInEditor) return;
    setOpening(true);
    try {
      const { id } = await api.openFilmInEditor(ready.made.blob, film.title);
      for (let wait = 0; alive.current; wait += 1) {
        const project = await api.getProject(id);
        if (project.status === 'complete') return onOpenInEditor(id);
        if (project.status === 'error' || project.status === 'failed' || project.status === 'canceled' || project.status === 'needs_source') {
          throw new Error(project.error || 'The editor could not open this film.');
        }
        if (wait > 240) throw new Error('The editor is taking too long. Look for the film in your projects.');
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
    } catch (error) {
      if (alive.current) onNotify(plain(error), 'error');
    } finally {
      if (alive.current) setOpening(false);
    }
  };

  const setOwnVoice = async (blob: Blob, id: string): Promise<void> => {
    try {
      const line = live.current.film.scenes.find((s) => s.id === id)?.line ?? '';
      const made = await ownVoice(line, blob);
      setVoices((list) => ({ ...list, [id]: made }));
    } catch (error) {
      onNotify(plain(error), 'error');
    }
  };
  const record = async (): Promise<void> => {
    if (recording) return recording.stop();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return onNotify('CLIPEX could not use your microphone. Allow it, or upload a recording.', 'error');
    }
    const parts: Blob[] = [];
    const id = scene.id;
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event) => parts.push(event.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (!alive.current) return;
      setRecording(null);
      void setOwnVoice(new Blob(parts, { type: recorder.mimeType }), id);
    };
    player.current?.pause();
    recorder.start();
    setRecording(recorder);
  };
  useEffect(() => () => void (recording && recording.state !== 'inactive' && recording.stop()), [recording]);

  const words = wordsOf(scene.line);
  const prop = propOf(scene);
  const speaking = voiceOf(film, scene);
  const speaker = film.cast.find((c) => c.id === scene.cast.find((r) => r.speaks)?.id);
  const languages = useMemo(() => {
    const selected = voiceList.find((v) => v.id === speaking.id);
    const code = selected?.language_code ?? (/^[a-z]{2,3}-/i.test(speaking.id) ? speaking.id.split('-')[0]!.toLowerCase() : 'en');
    const matched = voiceList.filter((v) => isLocalVoice(v) || v.language_code === code || v.id === speaking.id);
    return matched.length ? matched : voiceList;
  }, [voiceList, speaking.id]);
  const changeVoice = (id: string): void => change((f) => (speaker?.voice ? { ...f, cast: f.cast.map((c) => (c.id === speaker.id ? { ...c, voice: { ...c.voice!, id } } : c)) } : { ...f, voice: { ...f.voice, id } }));
  const others = Object.values(CAST).filter((c) => !scene.cast.some((r) => r.id === c.id));
  const tall = film.aspect === '9:16';

  return (
    <div className={`mx-auto flex max-w-[1700px] flex-col gap-4 ${offline ? 'lg:h-[calc(100vh-11.25rem)] lg:min-h-[30rem]' : 'lg:h-[calc(100vh-6.75rem)] lg:min-h-[34rem]'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={ICON} aria-label="Back to films" title="Back to films" disabled={busy} onClick={onClose}><ArrowLeft className="h-4 w-4" /></button>
        <input aria-label="Film name" value={film.title} maxLength={80} disabled={busy} onChange={(event) => change((f) => ({ ...f, title: event.target.value }), 'title')} className={`min-w-[11rem] flex-1 rounded-lg bg-transparent px-2 py-1 text-lg font-semibold text-white hover:bg-white/[0.04] sm:max-w-sm ${FOCUS}`} />
        <span role="status" className={`text-xs ${saveState === 'failed' ? 'text-rose-300' : 'text-zinc-500'}`}>{saveState === 'failed' ? 'Not saved' : saveState === 'saving' ? 'Saving…' : 'Saved on this device'}</span>
        <span className="hidden sm:block sm:flex-1" />
        <button type="button" className={ICON} aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length || busy} onClick={() => step(true)}><Undo2 className="h-4 w-4" /></button>
        <button type="button" className={ICON} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.length || busy} onClick={() => step(false)}><Redo2 className="h-4 w-4" /></button>
        <button type="button" className={BUTTON} onClick={() => api.downloadBlob(new Blob([JSON.stringify(film, null, 1)], { type: 'application/json' }), `${fileName(film)}.clipex-film.json`)}><Download className="h-3.5 w-3.5" /> Storyboard file</button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <ol aria-label="Scenes" className="flex shrink-0 gap-2 overflow-x-auto pb-1 lg:w-60 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:pr-1">
          {film.scenes.map((s, i) => (
            <li key={s.id} className="w-44 shrink-0 lg:w-auto">
              <button type="button" aria-current={s.id === scene.id ? 'true' : undefined} onClick={() => { setTab('scene'); goTo(s.id); }} className={`flex w-full gap-2.5 rounded-xl border p-2 text-left ${FOCUS} ${s.id === scene.id ? 'border-orange-400 bg-layer-2' : 'border-white/[0.08] bg-layer-1 hover:border-white/20'}`}>
                <span data-true-color className={`block shrink-0 overflow-hidden rounded-md bg-black ${tall ? 'h-[72px] w-[41px]' : 'h-[45px] w-[80px]'}`}>{thumbs[s.id]?.image ? <img src={thumbs[s.id]!.image} alt="" className="h-full w-full object-cover" /> : null}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">{i + 1}{missing.includes(i) ? <span title="No voice yet" className="h-1.5 w-1.5 rounded-full bg-amber-400"><span className="sr-only">No voice yet</span></span> : null}</span>
                  <span className="line-clamp-3 break-words text-xs text-zinc-200">{s.line || s.title?.text || 'No words'}</span>
                </span>
              </button>
            </li>
          ))}
          <li className="shrink-0"><button type="button" disabled={busy || film.scenes.length >= 40} onClick={() => { const made = addScene(film, scene.id, 'Write what happens next.'); change(made.film); setActive(made.id); setTab('scene'); }} className={`${BUTTON} h-full w-full`}><Plus className="h-3.5 w-3.5" /> Add scene</button></li>
        </ol>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5">
          <div className="relative h-[62vh] overflow-hidden rounded-2xl bg-black lg:h-auto lg:min-h-0 lg:flex-1" data-true-color>
            <div ref={frame} role="img" aria-label="Preview of the film" className="absolute inset-0" />
            {problem ? <p role="alert" className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center text-sm text-white">{problem}</p> : null}
          </div>
          <div className="flex items-center gap-3">
            <button type="button" aria-label={playing ? 'Pause' : 'Play'} title="Space" disabled={busy || Boolean(problem)} onClick={() => void toggle()} className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-black hover:brightness-90 disabled:opacity-40 ${FOCUS}`}>{loadingSound ? <Loader2 className="h-4 w-4 animate-spin" /> : playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
            <input type="range" aria-label="Position" min={0} max={Math.max(0.1, total)} step={1 / 30} value={Math.min(time, total)} disabled={busy} onChange={(event) => { const at = Number(event.target.value); player.current?.seek(at); const p = player.current; if (p) setActive(film.scenes[p.movie.locate(at).index]?.id ?? active); }} className="min-w-0 flex-1" />
            <span className="shrink-0 text-xs tabular-nums text-zinc-300">{clock(time)} / {clock(total)}</span>
          </div>
        </div>

        <aside aria-label="Settings" className="flex w-full shrink-0 flex-col rounded-2xl bg-layer-1 ring-1 ring-inset ring-white/10 lg:mb-14 lg:w-[350px]">
          <div role="tablist" className="flex gap-1 border-b border-white/10 p-2">
            {(['scene', 'film', 'check'] as const).map((name) => <button key={name} role="tab" type="button" aria-selected={tab === name} onClick={() => setTab(name)} className={`flex-1 rounded-lg px-3 py-2 text-xs font-medium ${FOCUS} ${tab === name ? 'bg-layer-3 text-white' : 'text-zinc-400 hover:text-white'}`}>{name === 'scene' ? `Scene ${index + 1}` : name === 'film' ? 'Whole film' : 'Check'}</button>)}
          </div>
          <fieldset disabled={busy} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {tab === 'scene' ? (
              <>
                <Group title="Words">
                  <textarea aria-label="Words" rows={3} maxLength={600} value={scene.line} onChange={(event) => edit({ line: event.target.value }, 'line')} className={`${FIELD} resize-y text-[13px] leading-relaxed`} />
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" className={BUTTON} onClick={() => void record()}>{recording ? <Square className="h-3.5 w-3.5 text-rose-400" /> : <Mic className="h-3.5 w-3.5" />} {recording ? 'Stop recording' : 'Record'}</button>
                    <button type="button" className={BUTTON} onClick={() => upload.current?.click()}><Upload className="h-3.5 w-3.5" /> Upload voice</button>
                    {voices[scene.id]?.own ? <button type="button" className={BUTTON} onClick={() => setVoices(({ [scene.id]: _gone, ...rest }) => rest)}>Remove my voice</button> : null}
                    <input ref={upload} type="file" accept="audio/*" className="hidden" aria-label="Voice recording" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void setOwnVoice(file, scene.id); }} />
                  </div>
                </Group>
                <Group title="Title on screen">
                  <textarea aria-label="Title on screen" rows={2} maxLength={60} value={scene.title?.text ?? ''} placeholder="No title" onChange={(event) => edit((s) => ({ ...s, title: event.target.value ? { y: 0.13, color: COLORS[0], ...s.title, text: event.target.value } : null }), 'title')} className={`${FIELD} resize-none`} />
                  {scene.title ? (
                    <div className="flex items-center gap-3">
                      <div role="group" aria-label="Title color" className="flex gap-1.5">{COLORS.map((color) => <button key={color} type="button" data-true-color aria-label={color} aria-pressed={scene.title?.color === color} onClick={() => edit((s) => ({ ...s, title: { ...s.title!, color } }))} style={{ background: color }} className={`h-6 w-6 rounded-full border-2 ${FOCUS} ${scene.title?.color === color ? 'border-orange-400' : 'border-black/40'}`} />)}</div>
                      <select aria-label="Title position" className={FIELD} value={TITLE_AT.reduce((best, [, y]) => (Math.abs(y - (scene.title?.y ?? 0.13)) < Math.abs(best - (scene.title?.y ?? 0.13)) ? y : best), 0.13)} onChange={(event) => edit((s) => ({ ...s, title: { ...s.title!, y: Number(event.target.value) } }))}>{TITLE_AT.map(([name, y]) => <option key={name} value={y}>{name}</option>)}</select>
                    </div>
                  ) : null}
                </Group>
                <Group title="Setting">
                  <div className="grid grid-cols-2 gap-2">
                    <Choice label="Place" value={scene.place} options={PLACE_NAMES} onChange={(place) => edit((s) => moveScene(s, place))} />
                    <Choice label="Light" value={scene.light} options={LIGHT_NAMES} onChange={(light) => edit({ light })} />
                    <Choice label="Camera" value={typeof scene.shot === 'string' ? scene.shot : ''} extra="Custom" options={SHOT_NAMES} onChange={(shot) => shot && edit({ shot })} />
                    <Choice label="Camera then" value={scene.then ? (typeof scene.then.shot === 'string' ? scene.then.shot : '') : 'stay'} extra="Custom" options={{ stay: 'Stays there', ...SHOT_NAMES }} onChange={(shot) => shot && edit(({ then, ...s }) => (shot === 'stay' ? s : { ...addThen(s, 0), then: { at: then?.at ?? `w${Math.floor(words.length / 2)}`, shot } }))} />
                    <Choice label="Look" value={scene.look ?? film.look} options={LOOK_NAMES} onChange={(look) => edit(({ look: _look, ...s }) => (look === film.look ? s : { ...s, look }))} />
                    <Choice label="Cut into this scene" value={scene.cut ?? 'cut'} options={CUT_NAMES} onChange={(cut) => edit({ cut })} />
                    <label className="block text-xs text-zinc-400"><span className="flex justify-between">Pause after <span className="tabular-nums text-white">{(scene.pause ?? 0.42).toFixed(1)} s</span></span><input type="range" min={0} max={3} step={0.1} value={scene.pause ?? 0.42} onChange={(event) => edit({ pause: Number(event.target.value) }, 'pause')} className="mt-3 w-full" /></label>
                  </div>
                </Group>
                <Group title="Characters">
                  {scene.cast.map((role) => (
                    <div key={role.id} className="space-y-2 rounded-xl bg-layer-2/60 p-2.5">
                      <div className="flex items-center gap-2">
                        <select aria-label="Character" className={FIELD} value={role.id} onChange={(event) => change((f) => recast(f, scene.id, role.id, event.target.value))}>{[...new Map([...film.cast, ...Object.values(CAST)].map((c) => [c.id, c.name]))].filter(([id]) => id === role.id || !scene.cast.some((r) => r.id === id)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
                        <label className="flex shrink-0 items-center gap-1.5 text-xs text-zinc-300"><input type="radio" name="speaker" checked={Boolean(role.speaks)} onChange={() => edit((s) => speaks(s, role.id))} className="accent-orange-400" /> Speaks</label>
                        <button type="button" className={ICON} aria-label={`Remove ${film.cast.find((c) => c.id === role.id)?.name}`} title="Remove" onClick={() => change((f) => removePerson(f, scene.id, role.id))}><X className="h-3.5 w-3.5" /></button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Choice label="Action" value={role.cues?.some((c) => c.move || c.to) || TRAVEL.has(role.move) ? '' : role.move} extra="Acted out" options={role.move in MOVE_NAMES ? MOVE_NAMES : { ...MOVE_NAMES, [role.move]: wide(role.move) }} onChange={(move) => move && move in MOVES && edit((s) => act(s, role.id, move))} />
                        <Choice label="Feeling" value={role.mood} options={Object.fromEntries(Object.keys(MOODS).map((m) => [m, wide(m)])) as Record<Mood, string>} onChange={(mood) => edit((s) => feel(s, role.id, mood))} />
                      </div>
                    </div>
                  ))}
                  {scene.cast.length < 2 && others.length ? <button type="button" className={BUTTON} onClick={() => change((f) => addPerson(f, scene.id, others[0]!.id))}><Plus className="h-3.5 w-3.5" /> Add a character</button> : null}
                </Group>
                <Group title="Object">
                  <div className="grid grid-cols-2 gap-2">
                    <Choice label="Shows" value={prop?.name ?? 'none'} options={{ none: 'Nothing', ...Object.fromEntries(PROP_NAMES.map((n) => [n, wide(n)])) } as Record<PropName | 'none', string>} onChange={(name) => edit((s) => setProp(s, name === 'none' ? null : name, prop?.word ?? Math.min(2, words.length - 1)))} />
                    {prop ? <Choice label="On the word" value={String(prop.word)} options={Object.fromEntries(words.map((w, i) => [String(i), `${i + 1}. ${w}`]))} onChange={(word) => edit((s) => setProp(s, prop.name, Number(word)))} /> : null}
                  </div>
                </Group>
                <div className="flex gap-1 border-t border-white/10 pt-3">
                  <button type="button" className={ICON} aria-label="Move scene earlier" title="Move earlier" disabled={index === 0} onClick={() => change((f) => moveTo(f, scene.id, -1))}><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" className={ICON} aria-label="Move scene later" title="Move later" disabled={index === film.scenes.length - 1} onClick={() => change((f) => moveTo(f, scene.id, 1))}><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" className={ICON} aria-label="Copy scene" title="Copy" disabled={film.scenes.length >= 40} onClick={() => { const made = copyScene(film, scene.id); if (voices[scene.id]) setVoices((v) => ({ ...v, [made.id]: v[scene.id]! })); change(made.film); setActive(made.id); }}><Copy className="h-4 w-4" /></button>
                  <span className="flex-1" />
                  <button type="button" className={ICON} aria-label="Delete scene" title="Delete" disabled={film.scenes.length < 2} onClick={() => { const next = film.scenes[index + 1] ?? film.scenes[index - 1]; change((f) => removeScene(f, scene.id)); if (next) setActive(next.id); }}><Trash2 className="h-4 w-4" /></button>
                </div>
              </>
            ) : tab === 'check' ? (
              <Group title={review ? (notes.length ? `${notes.length} ${notes.length === 1 ? 'thing' : 'things'} to look at` : 'This film passes every check') : 'Film check'}>
                {review ? (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                    {([['Camera moving', `${Math.round((review.moving ?? 0) * 100)}%`], ['Average shot', `${review.averageShot.toFixed(1)} s`], ['Straight cuts', `${Math.round(review.hardCuts * 100)}%`], ['Longest wait', `${review.longestWait.toFixed(1)} s`]] as const).map(([name, value]) => <div key={name} className="flex justify-between gap-2"><dt className="text-zinc-400">{name}</dt><dd className="tabular-nums text-white">{value}</dd></div>)}
                  </dl>
                ) : <p className="text-xs leading-relaxed text-zinc-400">Plays every frame and looks for quiet stretches, pictures that repeat, faces that leave the frame, a camera that moves too fast and characters that freeze.</p>}
                {notes.length ? (
                  <ul className="space-y-1.5">
                    {notes.map((note) => (
                      <li key={`${note.scene}${note.kind}`} className="flex items-start gap-2 rounded-xl bg-layer-2/60 p-2.5">
                        <button type="button" className={`min-w-0 flex-1 rounded text-left text-xs text-zinc-200 hover:text-white ${FOCUS}`} onClick={() => { if (note.scene) setActive(note.scene); player.current?.seek(note.at); }}><span className="block text-[11px] text-zinc-400">{note.scene ? `Scene ${film.scenes.findIndex((s) => s.id === note.scene) + 1}` : 'Whole film'}</span>{note.text}</button>
                        {note.fix ? <button type="button" className={`${BUTTON} !px-2.5 !py-1`} aria-label={`Fix: ${note.text}`} onClick={() => repair([note])}>Fix</button> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="flex gap-2">
                  <button type="button" className={`${BUTTON} flex-1`} disabled={Boolean(problem)} onClick={() => void check()}><ListChecks className="h-3.5 w-3.5" /> {review ? 'Check again' : 'Check the film'}</button>
                  {notes.filter((n) => n.fix).length > 1 ? <button type="button" className={`${BUTTON} flex-1`} onClick={() => repair(notes)}>Fix all</button> : null}
                </div>
              </Group>
            ) : (
              <>
                <Group title="Picture">
                  <div className="grid grid-cols-2 gap-2">
                    <Choice label="Shape" value={film.aspect} options={{ '9:16': 'Vertical 9:16', '16:9': 'Wide 16:9' }} onChange={(aspect) => change((f) => ({ ...f, aspect }))} />
                    <Choice label="Look" value={film.look} options={LOOK_NAMES} onChange={(look) => change((f) => ({ ...f, look }))} />
                  </div>
                </Group>
                <Group title="Captions">
                  <Choice label="Style" value={film.captions.style} options={CAPTION_NAMES} onChange={(style) => change((f) => ({ ...f, captions: { ...f.captions, style } }))} />
                  <div role="group" aria-label="Caption highlight" className="flex gap-1.5">{COLORS.map((color) => <button key={color} type="button" data-true-color aria-label={color} aria-pressed={film.captions.color === color} onClick={() => change((f) => ({ ...f, captions: { ...f.captions, color } }))} style={{ background: color }} className={`h-6 w-6 rounded-full border-2 ${FOCUS} ${film.captions.color === color ? 'border-orange-400' : 'border-black/40'}`} />)}</div>
                </Group>
                <Group title="Sound">
                  <Choice label="Music" value={film.music} options={MUSIC_NAMES} onChange={(music) => change((f) => ({ ...f, music }))} />
                  {canSpeak ? (
                    <>
                      <label className="block text-xs text-zinc-400">{speaker?.voice ? `${speaker.name}’s voice` : 'Voice'}
                        <select className={`${FIELD} mt-1`} value={speaking.id} onChange={(event) => changeVoice(event.target.value)}>
                          {languages.some((v) => v.id === speaking.id) ? null : <option value={speaking.id}>{Object.keys(VOICES).find((k) => VOICES[k]!.id === speaking.id) ?? speaking.id}</option>}
                          {languages.map((v) => <option key={v.id} value={v.id}>{v.name}, {v.language}</option>)}
                        </select>
                      </label>
                      <label className="block text-xs text-zinc-400"><span className="flex justify-between">Speed <span className="tabular-nums text-white">{speaking.rate > 0 ? '+' : ''}{speaking.rate}%</span></span><input type="range" min={-30} max={50} step={2} value={speaking.rate} onChange={(event) => { const rate = Number(event.target.value); change((f) => (speaker?.voice ? { ...f, cast: f.cast.map((c) => (c.id === speaker.id ? { ...c, voice: { ...c.voice!, rate } } : c)) } : { ...f, voice: { ...f.voice, rate } }), 'rate'); }} className="mt-1.5 w-full" /></label>
                    </>
                  ) : <p className="text-xs text-zinc-400">Automatic voices need the CLIPEX video engine. You can record or upload a voice for each scene.</p>}
                </Group>
              </>
            )}
          </fieldset>
          <div className="space-y-2.5 border-t border-white/10 p-4">
            {checking !== null ? (
              <>
                <div role="progressbar" aria-label="Checking" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(checking * 100)} className="h-2 overflow-hidden rounded-full bg-layer-3"><div className="h-full bg-orange-400" style={{ width: `${checking * 100}%` }} /></div>
                <p className="text-xs text-zinc-400">Checking the film</p>
                <button type="button" onClick={() => abort.current?.abort()} className={`${BUTTON} w-full`}><X className="h-4 w-4" /> Stop</button>
              </>
            ) : progress ? (
              <>
                <div role="progressbar" aria-label="Exporting" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.done * 100)} className="h-2 overflow-hidden rounded-full bg-layer-3"><div className="h-full bg-orange-400" style={{ width: `${progress.done * 100}%` }} /></div>
                <p className="text-xs text-zinc-400">{talking ? 'Making voices…' : progress.phase === 'picture' ? `Drawing scene ${progress.scene} of ${progress.scenes}` : progress.phase === 'sound' ? 'Mixing sound' : 'Saving'}</p>
                <button type="button" onClick={() => abort.current?.abort()} className={`${BUTTON} w-full`}><X className="h-4 w-4" /> Stop</button>
              </>
            ) : (
              <>
                {missing.length && canSpeak ? <button type="button" disabled={talking} onClick={() => speakAll().catch((error: unknown) => onNotify(plain(error), 'error'))} className={`${BUTTON} w-full`}>{talking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />} {talking ? 'Making voices…' : `Make ${missing.length === 1 ? '1 voice' : `${missing.length} voices`}`}</button> : null}
                {ready ? (
                  <>
                    <p role="status" className="flex items-start gap-1.5 text-xs text-zinc-300"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" /> <span>Ready, {(ready.made.blob.size / 1e6).toFixed(0)} MB. {ready.made.reused.length ? `${ready.made.drawn.length} of ${film.scenes.length} scenes were redrawn.` : ''}</span></p>
                    <button type="button" className={`${MAIN} w-full`} onClick={() => api.downloadBlob(ready.made.blob, `${fileName(film)}.mp4`)}><Download className="h-4 w-4" /> Save video</button>
                    {canOpenInEditor ? <button type="button" className={`${BUTTON} w-full`} disabled={opening} onClick={() => void toEditor()}>{opening ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />} {opening ? 'Opening…' : 'Open in the editor'}</button> : null}
                  </>
                ) : (
                  <div className="flex gap-2">
                    <select aria-label="Quality" className={`${FIELD} !w-24 shrink-0`} value={size} onChange={(event) => setSize(event.target.value as Size)}><option>1080p</option><option>720p</option></select>
                    <button type="button" disabled={Boolean(problem) || talking} onClick={() => void exportFilm()} className={`${MAIN} flex-1`}>Export video</button>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
