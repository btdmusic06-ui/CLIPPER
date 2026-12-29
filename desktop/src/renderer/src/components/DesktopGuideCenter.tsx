import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, LifeBuoy, Search, X } from 'lucide-react';
import { CENTER_NAMES, findGuides, type Center } from '../lib/studioGuides';

export function DesktopGuideCenter({ initial, onClose, returnFocus }: {
  initial: Center; onClose: () => void; returnFocus: HTMLElement | null;
}) {
  const [center, setCenter] = useState(initial);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const guides = findGuides(center, query);
  const other: Center = center === 'learning' ? 'help' : 'learning';
  const Icon = center === 'learning' ? BookOpen : LifeBuoy;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
      if (returnFocus?.isConnected && returnFocus.getClientRects().length) returnFocus.focus();
    };
  }, [returnFocus]);
  useEffect(() => { heading.current?.focus(); }, [center]);

  return <dialog ref={dialog} aria-labelledby="desktop-guide-heading" aria-describedby="desktop-guide-intro"
    onCancel={e => { e.preventDefault(); onClose(); }}
    className="studio-ui fixed inset-0 m-auto max-h-[88dvh] w-[min(94vw,44rem)] overflow-y-auto rounded-3xl border border-white/10 bg-layer-1 p-0 text-white shadow-2xl backdrop:bg-black/65">
    <div className="space-y-5 p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div><p className="flex items-center gap-2 text-xs font-medium text-zinc-400"><Icon size={16} aria-hidden="true"/> Desktop Studio · Offline guides</p>
          <h2 id="desktop-guide-heading" ref={heading} tabIndex={-1} className="mt-2 text-2xl font-semibold outline-none">{CENTER_NAMES[center]}</h2></div>
        <button type="button" onClick={onClose} aria-label="Close guides" className="rounded-lg p-2 text-zinc-300 hover:bg-layer-3"><X size={20}/></button>
      </div>
      <p id="desktop-guide-intro" className="text-sm text-zinc-300">{center === 'learning' ? 'Choose what you want to make. Your work stays open behind this guide.' : 'Find a symptom and try the steps below. These answers are stored on your PC.'}</p>
      <label className="flex items-center gap-2 rounded-xl border border-white/15 bg-layer-2 px-3 py-2 focus-within:ring-2 focus-within:ring-sky-400">
        <Search size={16} aria-hidden="true"/><span className="sr-only">Search {CENTER_NAMES[center]}</span>
        <input ref={search} type="search" value={query} onChange={e => { setQuery(e.target.value); setExpanded(null); }}
          placeholder={center === 'learning' ? 'Search guides, e.g. soundtrack' : 'Search symptoms, e.g. Ollama'}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"/>
      </label>
      <div aria-live="polite" className="sr-only">{guides.length} {guides.length === 1 ? 'guide' : 'guides'} found.</div>
      {!guides.length && <div className="rounded-xl border border-white/10 p-4 text-sm"><p>No matching guides. Try a shorter search.</p>
        <button type="button" className="mt-2 underline" onClick={() => {setQuery(''); search.current?.focus();}}>Clear search</button></div>}
      <div className="space-y-2">{guides.map(g => <article key={g.id} className="rounded-xl border border-white/10 bg-layer-2">
        <h3><button type="button" aria-expanded={expanded === g.id} aria-controls={'guide-body-' + g.id}
          onClick={() => setExpanded(expanded === g.id ? null : g.id)} className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left hover:bg-layer-3">
          <span><span className="block text-xs text-zinc-400">{g.section}</span><span className="text-sm font-semibold">{g.title}</span></span>
          <ChevronDown size={16} aria-hidden="true" className={expanded === g.id ? 'shrink-0 rotate-180' : 'shrink-0'}/>
        </button></h3>
        <div hidden={expanded !== g.id} id={'guide-body-' + g.id} className="px-4 pb-4 text-sm text-zinc-200">
          <ol className="list-decimal space-y-2 pl-5">{g.steps.map(step => <li key={step}>{step}</li>)}</ol>
          <p className="mt-3 border-l-2 border-sky-400/50 pl-3 text-zinc-300">{g.tip}</p>
        </div></article>)}</div>
      <footer className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-4 text-sm">
        <button type="button" onClick={onClose} className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-layer-3"><ArrowLeft size={15}/> Back to Studio</button>
        <button type="button" onClick={() => { setQuery(''); setExpanded(null); setCenter(other); dialog.current?.scrollTo(0,0); }}
          className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-layer-3">{CENTER_NAMES[other]} <ArrowRight size={15}/></button>
      </footer>
    </div>
  </dialog>;
}
