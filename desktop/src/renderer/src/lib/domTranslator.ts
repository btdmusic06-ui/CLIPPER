import { DEFAULT_LANGUAGE, isRtlLanguage, isValidLanguageCode } from './languages';

export const LANG_STORAGE_KEY = 'clipex_ui_lang';
const CACHE_PREFIX = 'clipex_i18n_cache_v1:';
const MAX_CACHE_ENTRIES = 2500;
const BATCH_SIZE = 32;
const MAX_BATCH_CHARS = 3500;
const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label'] as const;
const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'TEXTAREA',
  'SVG',
  'MATH',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'IFRAME',
]);

const SKIP_EXACT = /^(?:CLIPEX|CLIPPER|YouTube|TikTok|Instagram|Twitch|Kick|Vimeo|Facebook|Google Drive|Discord|Stripe|FFmpeg|FFprobe|Whisper|Faster-Whisper|FCPXML|CUDA|NVENC|JSON|CSV|MP4|MOV|MKV|WebM|SRT|VTT|PNG|WAV|MP3|GIF|PDF|API|MCP|SDK|URL|OAuth|ID|HD|4K|2K|1080p|720p|1440p|60fps|30fps|24fps|9:16|16:9|1:1|4:5|OK)$/i;
const SKIP_URL = /^https?:\/\/\S+$/i;
const SKIP_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SKIP_PATH = /^(?:[A-Za-z]:[\\/]|\/(?:Users|home|var|tmp|opt|etc)\/)/;
const SKIP_HASH = /^[0-9a-f]{12,}$/i;
const SKIP_VERSION = /^[vV]?\d+(?:\.\d+)+$/;
const HAS_LETTER = /\p{L}/u;

export type TranslateTransport = (texts: string[], target: string) => Promise<string[]>;

export interface TranslatorState {
  language: string;
  translating: boolean;
  error: string | null;
}

export function isTranslatableText(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 900) return false;
  if (!HAS_LETTER.test(trimmed)) return false;
  if (SKIP_EXACT.test(trimmed)) return false;
  if (SKIP_URL.test(trimmed)) return false;
  if (SKIP_EMAIL.test(trimmed)) return false;
  if (SKIP_PATH.test(trimmed)) return false;
  if (SKIP_HASH.test(trimmed)) return false;
  if (SKIP_VERSION.test(trimmed)) return false;
  return true;
}

function splitWhitespace(raw: string): [string, string, string] {
  const lead = raw.match(/^\s*/)?.[0] ?? '';
  const trail = raw.match(/\s*$/)?.[0] ?? '';
  const core = raw.slice(lead.length, raw.length - trail.length);
  return [lead, core, trail];
}

function shouldSkipElement(el: Element | null): boolean {
  let node: Element | null = el;
  while (node) {
    if (SKIP_TAGS.has(node.tagName)) return true;
    const translateAttr = node.getAttribute?.('translate');
    if (translateAttr && translateAttr.toLowerCase() === 'no') return true;
    if (node.hasAttribute?.('data-no-translate')) return true;
    if (node.classList?.contains('notranslate')) return true;
    if ((node as HTMLElement).isContentEditable) return true;
    node = node.parentElement;
  }
  return false;
}

async function defaultTransport(texts: string[], target: string): Promise<string[]> {
  if (typeof window !== 'undefined' && typeof window.clipper?.translate === 'function') {
    return window.clipper.translate(texts, target);
  }
  const resp = await fetch('/i18n-translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts, target }),
  });
  if (!resp.ok) throw new Error(`Translation request failed (${resp.status})`);
  const data = (await resp.json()) as { translations?: unknown };
  if (!Array.isArray(data.translations) || data.translations.length !== texts.length) {
    throw new Error('Invalid translation response');
  }
  return data.translations.map((entry, idx) => (typeof entry === 'string' && entry.length > 0 ? entry : texts[idx]!));
}

function loadCache(lang: string): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof window === 'undefined') return map;
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + lang);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.length > 0) map.set(k, v);
      }
    }
  } catch {
    /* ignore storage errors */
  }
  return map;
}

function saveCache(lang: string, map: Map<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    while (map.size > MAX_CACHE_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
    const obj: Record<string, string> = {};
    for (const [k, v] of map.entries()) obj[k] = v;
    window.localStorage.setItem(CACHE_PREFIX + lang, JSON.stringify(obj));
  } catch {
    /* storage quota or private mode */
  }
}

export function createDomTranslator(options?: { transport?: TranslateTransport; root?: () => Node | null }) {
  const transport = options?.transport ?? defaultTransport;
  const getRoot = options?.root ?? (() => (typeof document !== 'undefined' ? document.body : null));

  const originals = new WeakMap<Text, string>();
  const lastWritten = new WeakMap<Text, string>();
  const attrOriginals = new WeakMap<Element, Map<string, string>>();
  const attrLastWritten = new WeakMap<Element, Map<string, string>>();
  const trackedNodes = new Set<Text>();
  const trackedAttrs = new Set<Element>();
  const caches = new Map<string, Map<string, string>>();
  const inflight = new Map<string, Promise<string>>();
  const listeners = new Set<(state: TranslatorState) => void>();

  let currentLang = DEFAULT_LANGUAGE;
  let translatingCount = 0;
  let lastError: string | null = null;
  let observer: MutationObserver | null = null;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingTexts = new Set<string>();
  let pendingNodes = new Set<Text>();
  let pendingElements = new Set<Element>();
  let started = false;
  let applying = false;
  let generation = 0;

  const getCache = (lang: string): Map<string, string> => {
    let map = caches.get(lang);
    if (!map) {
      map = loadCache(lang);
      caches.set(lang, map);
    }
    return map;
  };

  const emit = () => {
    const snap: TranslatorState = {
      language: currentLang,
      translating: translatingCount > 0,
      error: lastError,
    };
    for (const listener of listeners) listener(snap);
  };

  const scheduleSave = (lang: string) => {
    if (saveTimer !== null) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const cache = caches.get(lang);
      if (cache) saveCache(lang, cache);
    }, 600);
  };

  const setDocumentMeta = (lang: string) => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtlLanguage(lang) ? 'rtl' : 'ltr';
  };

  const restoreAll = () => {
    applying = true;
    try {
      for (const node of Array.from(trackedNodes)) {
        if (!node.isConnected) {
          trackedNodes.delete(node);
          continue;
        }
        const original = originals.get(node);
        if (original !== undefined && node.nodeValue !== original) {
          node.nodeValue = original;
          lastWritten.set(node, original);
        }
      }
      for (const el of Array.from(trackedAttrs)) {
        if (!el.isConnected) {
          trackedAttrs.delete(el);
          continue;
        }
        const map = attrOriginals.get(el);
        const written = attrLastWritten.get(el);
        if (!map) continue;
        for (const [attr, original] of map.entries()) {
          if (el.getAttribute(attr) !== original) {
            el.setAttribute(attr, original);
            written?.set(attr, original);
          }
        }
      }
    } finally {
      applying = false;
    }
  };

  const recordAndApplyNode = (node: Text, lang: string, cache: Map<string, string>) => {
    if (!node.isConnected || shouldSkipElement(node.parentElement)) return;
    const raw = node.nodeValue ?? '';
    const prevWritten = lastWritten.get(node);
    let original: string;
    if (!originals.has(node) || (prevWritten !== undefined && raw !== prevWritten)) {
      original = raw;
      originals.set(node, raw);
      trackedNodes.add(node);
    } else {
      original = originals.get(node)!;
    }
    const [lead, core, trail] = splitWhitespace(original);
    if (!isTranslatableText(core)) return;
    if (lang === DEFAULT_LANGUAGE) {
      if (node.nodeValue !== original) {
        applying = true;
        try {
          node.nodeValue = original;
          lastWritten.set(node, original);
        } finally {
          applying = false;
        }
      }
      return;
    }
    const cached = cache.get(core);
    if (cached !== undefined) {
      const next = `${lead}${cached}${trail}`;
      if (node.nodeValue !== next) {
        applying = true;
        try {
          node.nodeValue = next;
          lastWritten.set(node, next);
        } finally {
          applying = false;
        }
      }
    } else {
      pendingTexts.add(core);
      pendingNodes.add(node);
    }
  };

  const recordAndApplyAttrs = (el: Element, lang: string, cache: Map<string, string>) => {
    if (!el.isConnected || shouldSkipElement(el)) return;
    let map = attrOriginals.get(el);
    let written = attrLastWritten.get(el);
    for (const attr of TRANSLATED_ATTRS) {
      const val = el.getAttribute(attr);
      if (val === null) continue;
      if (!map) {
        map = new Map();
        attrOriginals.set(el, map);
        trackedAttrs.add(el);
      }
      if (!written) {
        written = new Map();
        attrLastWritten.set(el, written);
      }
      const prevWritten = written.get(attr);
      let original: string;
      if (!map.has(attr) || (prevWritten !== undefined && val !== prevWritten)) {
        original = val;
        map.set(attr, val);
      } else {
        original = map.get(attr)!;
      }
      if (!isTranslatableText(original)) continue;
      if (lang === DEFAULT_LANGUAGE) {
        if (val !== original) {
          applying = true;
          try {
            el.setAttribute(attr, original);
            written.set(attr, original);
          } finally {
            applying = false;
          }
        }
        continue;
      }
      const cached = cache.get(original.trim());
      if (cached !== undefined) {
        const [lead, , trail] = splitWhitespace(original);
        const next = `${lead}${cached}${trail}`;
        if (val !== next) {
          applying = true;
          try {
            el.setAttribute(attr, next);
            written.set(attr, next);
          } finally {
            applying = false;
          }
        }
      } else {
        pendingTexts.add(original.trim());
        pendingElements.add(el);
      }
    }
  };

  const scanSubtree = (root: Node, lang: string, cache: Map<string, string>) => {
    if (root.nodeType === 3) {
      recordAndApplyNode(root as Text, lang, cache);
      return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) {
      if (shouldSkipElement(root as Element)) return;
      recordAndApplyAttrs(root as Element, lang, cache);
    }
    const doc = typeof document !== 'undefined' ? document : root.ownerDocument;
    if (!doc) return;
    const walker = doc.createTreeWalker(root, 1 | 4);
    let current = walker.nextNode();
    while (current) {
      if (current.nodeType === 3) {
        recordAndApplyNode(current as Text, lang, cache);
      } else if (current.nodeType === 1) {
        recordAndApplyAttrs(current as Element, lang, cache);
      }
      current = walker.nextNode();
    }
  };

  const flushQueue = async () => {
    flushTimer = null;
    const lang = currentLang;
    if (lang === DEFAULT_LANGUAGE) {
      pendingTexts.clear();
      pendingNodes.clear();
      pendingElements.clear();
      return;
    }
    const cache = getCache(lang);
    const missing = Array.from(pendingTexts).filter((t) => !cache.has(t) && !inflight.has(`${lang}\0${t}`));
    const nodes = Array.from(pendingNodes);
    const elements = Array.from(pendingElements);
    pendingTexts.clear();
    pendingNodes.clear();
    pendingElements.clear();

    if (missing.length === 0) return;

    const myGen = generation;
    const chunks: string[][] = [];
    let chunk: string[] = [];
    let chars = 0;
    for (const item of missing) {
      if (chunk.length >= BATCH_SIZE || (chunk.length > 0 && chars + item.length > MAX_BATCH_CHARS)) {
        chunks.push(chunk);
        chunk = [];
        chars = 0;
      }
      chunk.push(item);
      chars += item.length;
    }
    if (chunk.length > 0) chunks.push(chunk);

    translatingCount += 1;
    lastError = null;
    emit();

    try {
      for (const batch of chunks) {
        if (generation !== myGen) return;
        let resolvers: Array<(value: string) => void> = [];
        batch.forEach((text) => {
          const p = new Promise<string>((resolve) => {
            resolvers.push(resolve);
          });
          inflight.set(`${lang}\0${text}`, p);
        });
        try {
          const translated = await transport(batch, lang);
          batch.forEach((text, idx) => {
            const val = typeof translated[idx] === 'string' && translated[idx]!.length > 0 ? translated[idx]! : text;
            cache.set(text, val);
            resolvers[idx]?.(val);
            inflight.delete(`${lang}\0${text}`);
          });
          scheduleSave(lang);
          if (generation === myGen) {
            for (const node of nodes) recordAndApplyNode(node, lang, cache);
            for (const el of elements) recordAndApplyAttrs(el, lang, cache);
          }
        } catch (err) {
          batch.forEach((text, idx) => {
            resolvers[idx]?.(text);
            inflight.delete(`${lang}\0${text}`);
          });
          if (generation === myGen) {
            lastError = err instanceof Error ? err.message : 'Translation temporarily unavailable';
          }
        }
      }
    } finally {
      translatingCount = Math.max(0, translatingCount - 1);
      emit();
    }
  };

  const scheduleFlush = () => {
    if (flushTimer !== null || pendingTexts.size === 0) return;
    flushTimer = setTimeout(() => {
      void flushQueue();
    }, 60);
  };

  const ensureObserver = () => {
    if (observer || typeof MutationObserver === 'undefined') return;
    const root = getRoot();
    if (!root) return;
    observer = new MutationObserver((mutations) => {
      if (applying || currentLang === DEFAULT_LANGUAGE) return;
      const cache = getCache(currentLang);
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          recordAndApplyNode(mutation.target as Text, currentLang, cache);
        } else if (mutation.type === 'attributes') {
          recordAndApplyAttrs(mutation.target as Element, currentLang, cache);
        } else if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((added) => scanSubtree(added, currentLang, cache));
        }
      }
      scheduleFlush();
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATED_ATTRS],
    });
  };

  const setLanguage = (code: string, persist = true) => {
    const next = isValidLanguageCode(code) ? code : DEFAULT_LANGUAGE;
    generation += 1;
    pendingTexts.clear();
    pendingNodes.clear();
    pendingElements.clear();
    lastError = null;
    currentLang = next;
    if (persist && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
    }
    setDocumentMeta(next);
    if (next === DEFAULT_LANGUAGE) {
      restoreAll();
      emit();
      return;
    }
    ensureObserver();
    const root = getRoot();
    if (root) {
      scanSubtree(root, next, getCache(next));
      scheduleFlush();
    }
    emit();
  };

  const start = () => {
    if (started || typeof window === 'undefined') return;
    started = true;
    let saved = DEFAULT_LANGUAGE;
    try {
      const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (isValidLanguageCode(raw)) saved = raw;
    } catch {
      /* ignore */
    }
    ensureObserver();
    if (saved !== DEFAULT_LANGUAGE) {
      setLanguage(saved, false);
    } else {
      setDocumentMeta(DEFAULT_LANGUAGE);
      emit();
    }
  };

  const rescan = () => {
    if (currentLang === DEFAULT_LANGUAGE) return;
    const root = getRoot();
    if (!root) return;
    scanSubtree(root, currentLang, getCache(currentLang));
    scheduleFlush();
  };

  const getState = (): TranslatorState => ({
    language: currentLang,
    translating: translatingCount > 0,
    error: lastError,
  });

  const subscribe = (listener: (state: TranslatorState) => void) => {
    listeners.add(listener);
    listener(getState());
    return () => {
      listeners.delete(listener);
    };
  };

  const stop = () => {
    observer?.disconnect();
    observer = null;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    started = false;
  };

  return { start, stop, setLanguage, rescan, getState, subscribe };
}

let singleton: ReturnType<typeof createDomTranslator> | null = null;

export function getDomTranslator() {
  if (!singleton) singleton = createDomTranslator();
  return singleton;
}
