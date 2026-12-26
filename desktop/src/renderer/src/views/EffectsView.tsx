import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { EFFECTS, KINDS, searchEffects } from '../effects/catalog';
import { useRenderer } from '../effects/drawing';
import { EffectCard } from '../effects/EffectCard';
import { EffectStage, type Footage } from '../effects/EffectStage';
import { ExportStrip } from '../effects/ExportStrip';
import { FootagePanel, nearestAspect, openFootage } from '../effects/FootagePanel';
import { plainError } from '../effects/exporter';
import { loadLibrary, savedEffects, storeLibrary, type Library } from '../effects/library';
import { ParamControls } from '../effects/ParamControls';
import type { Aspect, Effect, EffectKind, OutputSpec, Params, ParamValue } from '../effects/types';
import type { ProjectSummary } from '../lib/types';

type Shelf = EffectKind | 'favorites' | 'saved';
type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void;

const ASPECTS: Aspect[] = ['9:16', '16:9', '1:1', '4:5'];
const FIELD = 'rounded-lg border border-white/10 bg-layer-2 px-2.5 py-2 text-xs text-white outline-none focus:border-orange-400';

export function EffectsView({ projects, onNotify }: { projects: ProjectSummary[]; onNotify: Notify }) {
  const { renderer } = useRenderer();
  const [shelf, setShelf] = useState<Shelf>('transitions');
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState<Library>(loadLibrary);
  const [effect, setEffect] = useState<Effect>(EFFECTS[0]!);
  const [params, setParams] = useState<Params>(EFFECTS[0]!.defaults);
  const [output, setOutput] = useState<OutputSpec>({ aspect: '9:16', quality: '1080p', fps: 30 });
  const [footage, setFootage] = useState<Footage | null>(null);
  const [start, setStart] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  // In braces: newer browsers return a promise from scrollTo, which React would call as a cleanup.
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [shelf, query]);

  const mine = useMemo(() => savedEffects(library), [library]);
  const shown = useMemo(() => {
    const everything = [...mine, ...EFFECTS];
    // A search looks everywhere, so nobody has to guess which tab something is on.
    if (query.trim()) return searchEffects(everything, query);
    if (shelf === 'saved') return mine;
    if (shelf === 'favorites') return everything.filter((item) => library.favorites.includes(item.id));
    return EFFECTS.filter((item) => item.kind === shelf);
  }, [shelf, query, mine, library.favorites]);

  const change = useCallback(
    (next: Library): boolean => {
      setLibrary(next);
      const kept = storeLibrary(next);
      if (!kept) onNotify('This could not be saved on this PC.', 'error');
      return kept;
    },
    [onNotify],
  );
  const select = useCallback((next: Effect) => {
    setEffect(next);
    setParams(next.defaults);
  }, []);
  const favorite = useCallback(
    (id: string) => change({ ...library, favorites: library.favorites.includes(id) ? library.favorites.filter((item) => item !== id) : [...library.favorites, id] }),
    [change, library],
  );
  const remove = useCallback(
    (id: string) => change({ favorites: library.favorites.filter((item) => item !== id), saved: library.saved.filter((item) => item.id !== id) }),
    [change, library],
  );
  const setParam = useCallback((key: string, value: ParamValue) => setParams((current) => ({ ...current, [key]: value })), []);

  const takeFootage = useCallback((next: Footage | null) => {
    setFootage(next);
    setStart(next ? Math.floor(Math.min(1, next.duration / 3) * 10) / 10 : 0);
    if (next) setOutput((current) => ({ ...current, aspect: nearestAspect(next) }));
  }, []);
  useEffect(() => () => { if (footage) URL.revokeObjectURL(footage.url); }, [footage]);

  const edited = effect.params.some(({ key }) => params[key] !== effect.defaults[key]);
  const save = (): void => {
    const own = library.saved.find((item) => item.id === effect.id);
    const base = own?.base ?? effect.id;
    const root = EFFECTS.find((item) => item.id === base)!;
    const count = library.saved.filter((item) => item.base === base).length + 1;
    const item = { id: `saved/${crypto.randomUUID()}`, name: `${root.name} ${count + 1}`, base, params };
    const next = { ...library, saved: [item, ...library.saved] };
    if (!change(next)) return;
    select(savedEffects(next)[0]!);
    onNotify(`Saved as ${item.name}, under My versions.`, 'success');
  };

  const shelves: Array<{ id: Shelf; label: string; count: number }> = [
    ...KINDS.map(({ id, label }) => ({ id, label, count: EFFECTS.filter((item) => item.kind === id).length })),
    { id: 'favorites', label: 'Favorites', count: library.favorites.length },
    { id: 'saved', label: 'My versions', count: mine.length },
  ];
  const rendered = effect.kind !== 'looks' && effect.kind !== 'sounds';

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col lg:h-[calc(100vh-6.75rem)] lg:min-h-[30rem]">
      <div className="mb-4 flex shrink-0 flex-wrap items-center gap-x-5 gap-y-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search all effects"
            aria-label="Search all effects"
            className="w-full rounded-xl border border-white/10 bg-layer-1 py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-orange-400"
          />
        </div>
        <div className="flex min-w-0 flex-wrap gap-1" role="group" aria-label="Kind of effect">
          {shelves.map((item) => {
            const active = shelf === item.id && !query.trim();
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setShelf(item.id);
                  setQuery('');
                }}
                className={`rounded-lg px-3 py-2 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${active ? 'bg-layer-3 text-white' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'}`}
              >
                {item.label} <span className="tabular-nums text-zinc-500">{item.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-5 lg:min-h-0 lg:flex-1 lg:flex-row">
        <div ref={list} className="min-w-0 flex-1 lg:-ml-1 lg:overflow-y-auto lg:pb-4 lg:pl-1 lg:pr-3 lg:pt-1">
          {shown.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-3">
              {shown.map((item) => (
                <EffectCard
                  key={item.id}
                  effect={item}
                  renderer={renderer}
                  selected={item.id === effect.id}
                  favorite={library.favorites.includes(item.id)}
                  onSelect={select}
                  onFavorite={favorite}
                  onDelete={item.id.startsWith('saved/') ? remove : undefined}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-layer-1 px-5 py-10 text-center text-sm text-zinc-400">
              {query.trim()
                ? `Nothing matches “${query.trim()}”. Try a mood or material, like film, neon, or paper.`
                : shelf === 'saved'
                  ? 'Change any effect, then choose Save version. It will appear here.'
                  : 'Select the heart on any effect to keep it here.'}
            </p>
          )}
        </div>

        <aside
          aria-label={effect.name}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            setDropping(true);
          }}
          onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDropping(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDropping(false);
            const file = event.dataTransfer.files[0];
            if (file && !busy) openFootage(file).then(takeFootage, (error: unknown) => onNotify(plainError(error), 'error'));
          }}
          className={`w-full shrink-0 rounded-2xl bg-layer-1 ring-1 ring-inset lg:w-[380px] lg:overflow-y-auto ${dropping ? 'ring-2 ring-orange-400' : 'ring-white/10'}`}
        >
          <div className="space-y-4 p-4 pb-20">
            <EffectStage effect={effect} params={params} output={output} footage={footage} start={start} />
            <div className="flex items-center gap-1">
              <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-white">{effect.name}</h2>
              {edited ? (
                <>
                  <button type="button" aria-label="Undo all changes" title="Undo all changes" onClick={() => setParams(effect.defaults)} className="grid h-8 w-8 place-items-center rounded-lg text-zinc-400 outline-none hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-orange-400">
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={save} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-orange-300 outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-orange-400">
                    Save version
                  </button>
                </>
              ) : null}
            </div>
            <div className="space-y-3 border-b border-white/10 pb-5">
              {rendered ? (
                <div className="grid grid-cols-3 gap-2">
                  <select aria-label="Shape" className={FIELD} value={output.aspect} onChange={(event) => setOutput({ ...output, aspect: event.target.value as Aspect })}>
                    {ASPECTS.map((aspect) => <option key={aspect}>{aspect}</option>)}
                  </select>
                  <select aria-label="Quality" className={FIELD} value={output.quality} onChange={(event) => setOutput({ ...output, quality: event.target.value as OutputSpec['quality'] })}>
                    <option>1080p</option>
                    <option>4K</option>
                  </select>
                  <select aria-label="Frame rate" className={FIELD} value={output.fps} onChange={(event) => setOutput({ ...output, fps: Number(event.target.value) })}>
                    {[24, 25, 30, 60].map((fps) => <option key={fps} value={fps}>{fps} fps</option>)}
                  </select>
                </div>
              ) : null}
              <ExportStrip effect={effect} params={params} output={output} busy={busy} onNotify={onNotify} />
            </div>
            <ParamControls effect={effect} params={params} onChange={setParam} />
            <div className="space-y-3 border-t border-white/10 pt-4">
              <h3 className="text-sm font-medium text-white">Try it on your video</h3>
              <FootagePanel effect={effect} params={params} output={output} footage={footage} start={start} projects={projects} onFootage={takeFootage} onStart={setStart} onBusy={setBusy} onNotify={onNotify} />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
