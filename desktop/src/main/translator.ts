const SEP = '\n\n[[CLIPEX_SEP]]\n\n';
const SEP_SPLIT = /\s*\[\[\s*CLIPEX_SEP\s*\]\]\s*/i;
const LANG_RE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;
const MAX_ITEMS = 50;
const MAX_ITEM_CHARS = 1000;
const MAX_TOTAL_CHARS = 8000;
const MAX_CACHE_ENTRIES = 5000;

const cache = new Map<string, string>();

function cacheGet(target: string, text: string): string | undefined {
  return cache.get(`${target}\0${text}`);
}

function cacheSet(target: string, text: string, value: string): void {
  const key = `${target}\0${text}`;
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

async function fetchGoogle(text: string, target: string): Promise<string> {
  const params = new URLSearchParams({
    client: 'gtx',
    sl: 'en',
    tl: target,
    dt: 't',
    q: text,
  });
  const resp = await fetch(`https://translate.googleapis.com/translate_a/single?${params.toString()}`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) throw new Error(`google_${resp.status}`);
  const data = (await resp.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error('google_bad_shape');
  return data[0]
    .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
    .join('');
}

async function fetchMyMemory(text: string, target: string): Promise<string> {
  const params = new URLSearchParams({
    q: text,
    langpair: `en|${target}`,
  });
  const resp = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) throw new Error(`mymemory_${resp.status}`);
  const data = (await resp.json()) as { responseData?: { translatedText?: string } };
  const out = data?.responseData?.translatedText;
  if (typeof out !== 'string' || !out.trim()) throw new Error('mymemory_empty');
  return out.trim();
}

async function translateSingle(text: string, target: string): Promise<string> {
  try {
    const out = (await fetchGoogle(text, target)).trim();
    if (out) return out;
  } catch {
    /* fallback below */
  }
  try {
    const out = (await fetchMyMemory(text, target)).trim();
    if (out) return out;
  } catch {
    /* return original */
  }
  return text;
}

export function validateTranslateRequest(texts: unknown, target: unknown): { texts: string[]; target: string } {
  if (typeof target !== 'string' || !LANG_RE.test(target)) {
    throw new Error('Invalid target language');
  }
  if (!Array.isArray(texts) || texts.length === 0 || texts.length > MAX_ITEMS) {
    throw new Error('Invalid text batch');
  }
  const clean: string[] = [];
  let total = 0;
  for (const item of texts) {
    if (typeof item !== 'string' || item.length > MAX_ITEM_CHARS) {
      throw new Error('Invalid text item');
    }
    total += item.length;
    if (total > MAX_TOTAL_CHARS) throw new Error('Translation batch too large');
    clean.push(item);
  }
  return { texts: clean, target };
}

export async function translateTexts(rawTexts: unknown, rawTarget: unknown): Promise<string[]> {
  const { texts, target } = validateTranslateRequest(rawTexts, rawTarget);
  if (target === 'en') return texts;

  const result = [...texts];
  const uncachedIndexes: number[] = [];
  const uncachedTexts: string[] = [];
  texts.forEach((text, idx) => {
    if (!text.trim()) return;
    const hit = cacheGet(target, text);
    if (hit !== undefined) {
      result[idx] = hit;
    } else {
      uncachedIndexes.push(idx);
      uncachedTexts.push(text);
    }
  });

  if (uncachedTexts.length === 0) return result;

  if (uncachedTexts.length === 1) {
    const one = await translateSingle(uncachedTexts[0]!, target);
    cacheSet(target, uncachedTexts[0]!, one);
    result[uncachedIndexes[0]!] = one;
    return result;
  }

  let translated: string[] | null = null;
  try {
    const joined = await fetchGoogle(uncachedTexts.join(SEP), target);
    const parts = joined.split(SEP_SPLIT).map((p) => p.trim());
    if (parts.length === uncachedTexts.length && parts.every((p) => p.length > 0)) {
      translated = parts;
    }
  } catch {
    translated = null;
  }

  if (!translated) {
    translated = new Array<string>(uncachedTexts.length);
    const concurrency = 4;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, uncachedTexts.length) }, async () => {
      while (cursor < uncachedTexts.length) {
        const i = cursor++;
        translated![i] = await translateSingle(uncachedTexts[i]!, target);
      }
    });
    await Promise.all(workers);
  }

  uncachedIndexes.forEach((origIdx, i) => {
    const value = translated![i] || uncachedTexts[i]!;
    cacheSet(target, uncachedTexts[i]!, value);
    result[origIdx] = value;
  });

  return result;
}
