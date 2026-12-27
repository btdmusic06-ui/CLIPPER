import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, Loader2, Search, X } from 'lucide-react';
import { getDomTranslator, type TranslatorState } from '../lib/domTranslator';
import { DEFAULT_LANGUAGE, findLanguage, shortLanguageCode, UI_LANGUAGES } from '../lib/languages';

interface LanguageSwitcherProps {
  compact?: boolean;
  className?: string;
}

export function LanguageSwitcher({ compact = false, className = '' }: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<TranslatorState>(() => getDomTranslator().getState());
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const translator = getDomTranslator();
    translator.start();
    return translator.subscribe(setState);
  }, []);

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => inputRef.current?.focus(), 0);
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const active = findLanguage(state.language);
  const q = query.trim().toLowerCase();

  const { popular, others } = useMemo(() => {
    const matches = UI_LANGUAGES.filter((lang) => {
      if (!q) return true;
      return (
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
      );
    });
    if (q) return { popular: matches, others: [] };
    return {
      popular: matches.filter((l) => l.popular),
      others: matches.filter((l) => !l.popular),
    };
  }, [q]);

  const select = (code: string) => {
    getDomTranslator().setLanguage(code);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} translate="no" data-no-translate className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language: ${active.name}`}
        title={`Language: ${active.nativeName} (${active.name})`}
        className={
          compact
            ? 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.09] hover:text-white cursor-pointer'
            : 'inline-flex h-9 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.05] px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.1] hover:text-white cursor-pointer'
        }
      >
        {state.translating ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />
        ) : (
          <Globe className="h-3.5 w-3.5 text-zinc-300" />
        )}
        <span className="font-mono text-[11px]">{shortLanguageCode(active.code)}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose language"
          className="absolute right-0 mt-2 z-[70] w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/[0.14] bg-[#0B0B10]/98 p-2.5 text-white shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
        >
          <div className="flex items-center justify-between gap-2 px-1 pb-2">
            <span className="text-xs font-semibold text-white">Language ({UI_LANGUAGES.length})</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close language menu"
              className="rounded-md p-1 text-zinc-400 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search language…"
              aria-label="Search language"
              className="w-full rounded-xl border border-white/[0.1] bg-white/[0.05] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-sky-400/50"
            />
          </div>

          {state.error ? (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-100">
              <span className="truncate">Offline or busy.</span>
              <button
                type="button"
                onClick={() => getDomTranslator().rescan()}
                className="shrink-0 font-semibold underline"
              >
                Retry
              </button>
            </div>
          ) : null}

          <div role="listbox" aria-label="Available languages" className="max-h-72 overflow-y-auto space-y-0.5 pr-1">
            {popular.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-zinc-400">No matching language.</p>
            ) : (
              <>
                {!q ? (
                  <p className="px-2 pt-1 pb-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    Popular
                  </p>
                ) : null}
                {popular.map((lang) => {
                  const selected = lang.code === active.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => select(lang.code)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        selected ? 'bg-sky-500/20 text-white' : 'text-zinc-200 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{lang.nativeName}</span>
                        {lang.nativeName !== lang.name ? (
                          <span className="ml-1.5 text-[11px] text-zinc-400">{lang.name}</span>
                        ) : null}
                      </span>
                      {selected ? <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" /> : null}
                    </button>
                  );
                })}
                {others.length > 0 ? (
                  <>
                    <p className="px-2 pt-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                      All languages
                    </p>
                    {others.map((lang) => {
                      const selected = lang.code === active.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => select(lang.code)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                            selected ? 'bg-sky-500/20 text-white' : 'text-zinc-200 hover:bg-white/[0.07]'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-medium">{lang.nativeName}</span>
                            {lang.nativeName !== lang.name ? (
                              <span className="ml-1.5 text-[11px] text-zinc-400">{lang.name}</span>
                            ) : null}
                          </span>
                          {selected ? <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" /> : null}
                        </button>
                      );
                    })}
                  </>
                ) : null}
              </>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.08] px-1 pt-2 text-[10px] text-zinc-400">
            <span>Auto-translates interface text.</span>
            {active.code !== DEFAULT_LANGUAGE ? (
              <button
                type="button"
                onClick={() => select(DEFAULT_LANGUAGE)}
                className="shrink-0 font-semibold text-sky-300 hover:text-sky-200"
              >
                English
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
